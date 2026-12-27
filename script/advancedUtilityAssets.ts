import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";

interface RuntimeAsset {
    path: string;
    bytes: number;
    sha256: string;
}

const ocrNotice = "public/licenses/tesseract-6.0.1/NOTICE.md";
export const ocrManifestPath = "public/vendor/npm/tesseract.js@6.0.1/manifest.json";

const ocrAsset = [
    { path: "public/vendor/npm/tesseract.js@6.0.1/dist/worker.min.js", bytes: 111162, sha256: "38645599043239c0eb6db08a6504a92dcdc292200535f3e9339cd77c4443b842", upstream: "tesseract.js@6.0.1" },
    { path: "public/vendor/npm/tesseract.js-core@6.1.2/tesseract-core-simd-lstm.wasm.js", bytes: 3954569, sha256: "9d7c43fb206dc9f48475228b46bf35f888fa9e6259da2e67d5a75c77049f2dc7", upstream: "tesseract.js-core@6.1.2" },
    { path: "public/vendor/assets/tessdata_fast/4.1.0/eng.traineddata", bytes: 4113088, sha256: "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2", upstream: "tessdata_fast@4.1.0" },
] as const;

const restrictedAsset = [
    { path: "public/vendor/assets/u2netp/rembg-v0.0.0/u2netp.onnx", bytes: 4574861, sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8" },
    { path: "public/vendor/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs", bytes: 53725, sha256: "c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234" },
    { path: "public/vendor/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.mjs", bytes: 24738, sha256: "30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3" },
    { path: "public/vendor/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm", bytes: 14848852, sha256: "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d" },
    { path: "public/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/ffmpeg-core.js", bytes: 80262, sha256: "96d84279c31375bcc5fcce1270c19a644755ef80283a612679715d580dd65a1b" },
    { path: "public/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/ffmpeg-core.wasm", bytes: 1334764, sha256: "4f88e6199feabd70b4e96f4f06b1f8db56568d326cfed3b355ad560c7585c8b6" },
] as const;

export const advancedUtilityRuntimeAsset: readonly RuntimeAsset[] = [...ocrAsset, ...restrictedAsset];
export const advancedUtilityNotice = ["public/licenses/exifr-7.1.3-LICENSE.txt", ocrNotice] as const;

async function requireContainedFile(root: string, relativePath: string): Promise<string> {
    const filename = path.join(root, relativePath);
    const actual = await realpath(filename).catch(() => {
        throw new Error(`Missing runtime asset or notice: ${relativePath}`);
    });
    const relative = path.relative(root, actual);
    if (path.isAbsolute(relative) || relative.split(path.sep)[0] === ".." || !(await stat(actual)).isFile()) {
        throw new Error(`Runtime asset or notice is outside its file contract: ${relativePath}`);
    }
    return actual;
}

export function assertRuntimeAssetBytes(asset: RuntimeAsset, data: Uint8Array): void {
    if (asset.bytes !== data.byteLength || asset.sha256 !== createHash("sha256").update(data).digest("hex")) {
        throw new Error(`Runtime asset identity mismatch: ${asset.path}`);
    }
}

export async function verifyRuntimeAsset(root: string, asset: RuntimeAsset): Promise<void> {
    const filename = await requireContainedFile(root, asset.path);
    if ((await stat(filename)).size !== asset.bytes) throw new Error(`Runtime asset length mismatch: ${asset.path}`);
    assertRuntimeAssetBytes(asset, await readFile(filename));
}

export async function verifyOcrAssets(projectRoot: string): Promise<void> {
    const root = await realpath(projectRoot);
    const manifestFile = await requireContainedFile(root, ocrManifestPath);
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    if (manifest?.version !== "6.0.1" || !Array.isArray(manifest.asset) || manifest.asset.length !== ocrAsset.length) {
        throw new Error("OCR runtime asset manifest does not match the admitted inventory.");
    }
    for (const [index, expected] of ocrAsset.entries()) {
        const entry = manifest.asset[index];
        if (entry?.path !== expected.path || entry.bytes !== expected.bytes || entry.sha256 !== expected.sha256 ||
            entry.upstream !== expected.upstream || entry.notice !== ocrNotice) {
            throw new Error(`OCR runtime asset manifest does not match ${expected.path}.`);
        }
        await verifyRuntimeAsset(root, expected);
    }
    await requireContainedFile(root, ocrNotice);
}

export async function verifyAdvancedUtilityAssets(projectRoot: string): Promise<void> {
    const root = await realpath(projectRoot);
    await verifyOcrAssets(root);
    await requireContainedFile(root, advancedUtilityNotice[0]);
    for (const asset of restrictedAsset) await verifyRuntimeAsset(root, asset);
}

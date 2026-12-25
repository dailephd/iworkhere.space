import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { advancedUtilityRuntimeAsset, assertRuntimeAssetBytes, verifyOcrAssets } from "./advancedUtilityAssets";

const ocr = [
    ["public/vendor/npm/tesseract.js@6.0.1/dist/worker.min.js", 111162, "38645599043239c0eb6db08a6504a92dcdc292200535f3e9339cd77c4443b842"],
    ["public/vendor/npm/tesseract.js-core@6.1.2/tesseract-core-simd-lstm.wasm.js", 3954569, "9d7c43fb206dc9f48475228b46bf35f888fa9e6259da2e67d5a75c77049f2dc7"],
    ["public/vendor/assets/tessdata_fast/4.1.0/eng.traineddata", 4113088, "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2"],
] as const;
const notice = "public/licenses/tesseract-6.0.1/NOTICE.md";

describe("advanced utility asset contracts", () => {
    it("verifies the three staged OCR assets and their fixed manifest and runtime routes", async () => {
        const worker = readFileSync("src/module/tool/image/imageOcr.client.ts", "utf8");
        const workerPath = readFileSync("src/module/tool/image/imageOcr.workerType.ts", "utf8");
        await expect(verifyOcrAssets(process.cwd())).resolves.toBeUndefined();
        for (const [filename, size, hash] of ocr) {
            const bytes = readFileSync(filename);
            expect(bytes.length).toBe(size);
            expect(createHash("sha256").update(bytes).digest("hex")).toBe(hash);
            if (filename.endsWith("eng.traineddata")) {
                expect(worker).toContain('langPath: "/vendor/assets/tessdata_fast/4.1.0"');
                expect(workerPath).toContain('langs: "eng"');
                expect(workerPath).toContain("gzip: false");
            } else {
                expect(worker).toContain(filename.slice(6));
            }
        }
    });

    it("rejects missing material, a same-length substituted worker and an oversized worker", async () => {
        await expect(verifyOcrAssets(path.resolve("test/fixtures"))).rejects.toThrow(/Missing runtime asset/);
        const [file, bytes, sha256] = ocr[0];
        const data = readFileSync(file);
        data[0] ^= 1;
        expect(() => assertRuntimeAssetBytes({ path: file, bytes, sha256 }, data)).toThrow(/identity mismatch/);
        expect(() => assertRuntimeAssetBytes({ path: file, bytes, sha256 }, Buffer.alloc(bytes + 1))).toThrow(/identity mismatch/);
    });

    it("pins exact Background Remover and MP4 to MP3 runtime assets", () => {
        expect(advancedUtilityRuntimeAsset.slice(3).map(asset => [asset.path.slice(6), asset.bytes, asset.sha256])).toEqual([
            ["/vendor/assets/u2netp/rembg-v0.0.0/u2netp.onnx", 4574861, "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"],
            ["/vendor/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs", 53725, "c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234"],
            ["/vendor/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.mjs", 24738, "30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3"],
            ["/vendor/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm", 14848852, "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d"],
            ["/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/ffmpeg-core.js", 80262, "96d84279c31375bcc5fcce1270c19a644755ef80283a612679715d580dd65a1b"],
            ["/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/ffmpeg-core.wasm", 1334764, "4f88e6199feabd70b4e96f4f06b1f8db56568d326cfed3b355ad560c7585c8b6"],
        ]);
    });

    it("serves the pinned exifr license and retains every linked OCR notice including the IJG acknowledgement", () => {
        const license = readFileSync("public/licenses/exifr-7.1.3-LICENSE.txt");
        expect(createHash("sha256").update(license).digest("hex")).toBe("e32a745bc4816c774d8e26bb9f04acde451b54669079e8b728d22fe9805c1225");
        const text = readFileSync(notice, "utf8");
        expect(text).toContain("This software is based in part on the work of the Independent JPEG Group.");
        const link = Array.from(text.matchAll(/\]\((upstream\/[^)]+)\)/g), match => match[1]);
        expect(new Set(link).size).toBe(23);
        for (const target of link) {
            const file = path.join(path.dirname(notice), target);
            expect(existsSync(file), target).toBe(true);
            expect(readFileSync(file, "utf8").trim(), target).not.toBe("");
        }
        const root = readFileSync("THIRD_PARTY_NOTICES.md", "utf8");
        expect(root).toContain("public/licenses/tesseract-6.0.1/NOTICE.md");
        expect(root).toContain("European Central Bank (ECB) euro foreign exchange reference rates");
        expect(root).toContain("heic-to 1.5.2");
    });
});

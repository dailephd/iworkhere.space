import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { advancedUtilityNotice, advancedUtilityRuntimeAsset, ocrManifestPath, verifyAdvancedUtilityAssets, verifyRuntimeAsset } from "./advancedUtilityAssets";
import retainedMaterials from "./distributionMaterials.json";
import candidateMaterials from "./candidateDistributionMaterials.json";

export const historicalCandidateRelease = "v0.11.0";
export const candidateInventoryFile = "candidate-distribution.json";
const decoderVersion = "1.5.2-rebuild.2";
const avifVersion = "2.1.1";
const imageCodecContract = {
    id: "avif-2.1.1-heic-rebuild.2",
    decoderVersion,
    decoderPin: `file:vendor/heic-to/heic-to-${decoderVersion}.tgz`,
    decoderIntegrity: "sha512-4zbLAlrK+WVYMp0HCyL4h5YbpsRh9fP68IyZgOAWuecH2JDbpWEkV6Dc5U4icMsr7CoXc8Ec/i6mXUuxlHDhKw==",
    avifVersion,
    avifResolved: `https://registry.npmjs.org/@jsquash/avif/-/avif-${avifVersion}.tgz`,
    avifIntegrity: "sha512-LMRxd0fMgfCLtobDh0/sFYJMMiRJTNYSEEWvRDKXlAeZ08t3gI5V+1thIT0XjXJ+SVG7Zug9B0XPyx0Ti5VRNA==",
    material: [...retainedMaterials, ...candidateMaterials],
};

const releaseContract = {
    [historicalCandidateRelease]: imageCodecContract,
    "v0.11.1": imageCodecContract,
} as const;

export type CandidateRelease = keyof typeof releaseContract;

const avifWasm = "node_modules/@jsquash/avif/codec/enc/avif_enc.wasm";
export const applicationArchive = `public/licenses/heic-to-${decoderVersion}/production-application.tar.gz`;
const decoderMarker = `heic-to:${decoderVersion}:top-level-item`;

export const buildFingerprintInput = [
    "package.json", "package-lock.json", "THIRD_PARTY_NOTICES.md",
    "script/distributionMaterials.json", "script/candidateDistributionMaterials.json", applicationArchive,
] as const;

export const applicationIntegrationSource = candidateMaterials
    .filter(entry => entry.path.startsWith("src/"))
    .map(entry => entry.path);

export const trackedDistributionInput = [...new Set([
    ...imageCodecContract.material.map(entry => entry.path)
        .filter(filename => !filename.startsWith("node_modules/")),
    ...advancedUtilityRuntimeAsset.map(entry => entry.path),
    ...advancedUtilityNotice, ocrManifestPath, ...buildFingerprintInput,
])];

export async function resolveDistributionRelease(root: string): Promise<CandidateRelease> {
    const { version }: PackagePins = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
    const release = `v${version}`;
    if (!Object.hasOwn(releaseContract, release)) {
        throw new Error(`Unsupported application distribution release: ${release}.`);
    }
    return release as CandidateRelease;
}

interface PackagePins {
    name?: string;
    version?: string;
    private?: boolean;
    dependencies?: Record<string, string>;
    resolved?: string;
    integrity?: string;
}

interface FileIdentity {
    path: string;
    bytes: number;
    sha256: string;
}

async function plainEntry(root: string, relative: string) {
    const filename = path.join(root, relative);
    const info = await lstat(filename);
    const resolved = path.relative(root, await realpath(filename)).split(path.sep).join("/");
    if (resolved !== relative || info.isSymbolicLink()) {
        throw new Error(`Candidate artifact is not a plain workspace entry: ${relative}`);
    }
    return info;
}

export async function resolveCandidateWorkspace(repository: string, candidate: string): Promise<string> {
    const root = await realpath(repository);
    const actual = await realpath(path.resolve(root, candidate));
    const relative = path.relative(root, actual).split(path.sep).join("/");
    if (!/^\.my-dev-kit-workflow\/tmp\/v0110\/implementation\/[a-z0-9-]+\/candidate$/u.test(relative) ||
        !(await plainEntry(root, relative)).isDirectory()) {
        throw new Error("Use an isolated v0.11.0 private candidate workspace.");
    }
    return actual;
}

async function identifyFile(root: string, relative: string): Promise<FileIdentity> {
    if (!(await plainEntry(root, relative)).isFile()) {
        throw new Error(`Missing candidate artifact file: ${relative}`);
    }
    const hash = createHash("sha256");
    let bytes = 0;
    for await (const block of createReadStream(path.join(root, relative))) {
        hash.update(block);
        bytes += block.length;
    }
    return { path: relative, bytes, sha256: hash.digest("hex") };
}

async function listFiles(root: string, relative: string): Promise<string[]> {
    if (!(await plainEntry(root, relative)).isDirectory()) {
        throw new Error(`Missing candidate artifact directory: ${relative}`);
    }
    const files: string[] = [];
    for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
        const name = `${relative}/${entry.name}`;
        if (entry.isDirectory()) {
            files.push(...await listFiles(root, name));
        } else if (entry.isFile()) {
            files.push(name);
        } else {
            throw new Error(`Unexpected candidate artifact entry: ${name}`);
        }
    }
    return files;
}

export async function verifyCandidateInputs(root: string, historicalCorrespondence = false): Promise<CandidateRelease> {
    const release = await resolveDistributionRelease(root);
    const packageVersion = release.slice(1);
    const { decoderPin, decoderVersion, decoderIntegrity, avifVersion, avifResolved, avifIntegrity, material } = releaseContract[release];
    const packageJson: PackagePins = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
    const lock: { version?: string; packages?: Record<string, PackagePins> } =
        JSON.parse(await readFile(path.join(root, "package-lock.json"), "utf8"));
    const decoder = lock.packages?.["node_modules/heic-to"];
    const lockedApp = lock.packages?.[""];
    const avif = lock.packages?.["node_modules/@jsquash/avif"];
    if (packageJson.name !== "iworkhere.space" || packageJson.version !== packageVersion || packageJson.private !== true ||
        lock.version !== packageVersion || lockedApp?.version !== packageVersion ||
        packageJson.dependencies?.["heic-to"] !== decoderPin || lockedApp.dependencies?.["heic-to"] !== decoderPin ||
        decoder?.version !== decoderVersion || decoder.resolved !== decoderPin || decoder.integrity !== decoderIntegrity ||
        packageJson.dependencies?.["@jsquash/avif"] !== avifVersion || lockedApp.dependencies?.["@jsquash/avif"] !== avifVersion ||
        avif?.version !== avifVersion || avif.resolved !== avifResolved || avif.integrity !== avifIntegrity) {
        throw new Error("Private candidate codec or application pin mismatch.");
    }

    for (const entry of material) {
        // Source fingerprints record the historical integration, while private qualification compiles current source.
        if (!applicationIntegrationSource.includes(entry.path) || historicalCorrespondence) await verifyRuntimeAsset(root, entry);
    }
    await verifyAdvancedUtilityAssets(root);
    if (historicalCorrespondence && (await identifyFile(root, applicationArchive)).bytes === 0) {
        throw new Error("Missing production application correspondence archive.");
    }
    return release;
}

export async function collectCandidateInventory(root: string, historicalCorrespondence = false) {
    const release = await verifyCandidateInputs(root, historicalCorrespondence);
    const files = new Set([
        "package.json", "package-lock.json", "THIRD_PARTY_NOTICES.md", ".next/BUILD_ID",
        ...releaseContract[release].material.map(({ path }) => path),
        ...await listFiles(root, ".next/standalone"), ...await listFiles(root, ".next/static"),
        ...await listFiles(root, "public"),
    ]);
    const artifacts: FileIdentity[] = [];
    for (const filename of [...files].sort()) {
        artifacts.push(await identifyFile(root, filename));
    }
    const emittedAvif = artifacts.filter(({ path }) => /^\.next\/static\/media\/avif_enc\.[^/]+\.wasm$/u.test(path));
    const installedAvif = artifacts.find(({ path }) => path === avifWasm);
    if (emittedAvif.length !== 1 || emittedAvif[0].sha256 !== installedAvif?.sha256 ||
        artifacts.some(({ path }) => /^\.next\/static\/media\/avif_(dec|enc_mt)\./u.test(path))) {
        throw new Error("Candidate must emit only the pinned single-thread AVIF encoder.");
    }
    const heicChunks: string[] = [];
    for (const artifact of artifacts) {
        if (artifact.path.startsWith(".next/static/chunks/") && artifact.path.endsWith(".js") &&
            (await readFile(path.join(root, artifact.path))).includes(decoderMarker)) {
            heicChunks.push(artifact.path);
        }
    }
    if (heicChunks.length === 0 || !files.has(".next/standalone/server.js")) {
        throw new Error("Candidate output is missing the selected-item decoder or the standalone server.");
    }
    const buildId = (await readFile(path.join(root, ".next/BUILD_ID"), "utf8")).trim();
    if (!buildId || buildId !== (await readFile(path.join(root, ".next/standalone/.next/BUILD_ID"), "utf8")).trim()) {
        throw new Error("Candidate standalone and application build identities differ.");
    }
    return {
        schema: 1,
        project: "iworkhere.space",
        release,
        ...(release !== historicalCandidateRelease && { contract: releaseContract[release].id }),
        buildId,
        heicChunks,
        avifWasm: emittedAvif[0].path,
        artifacts,
    };
}

export async function candidateInventoryBytes(root: string, historicalCorrespondence = false): Promise<Buffer> {
    return Buffer.from(`${JSON.stringify(await collectCandidateInventory(root, historicalCorrespondence), null, 2)}\n`);
}

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, readFile, readlink, realpath } from "node:fs/promises";
import path from "node:path";
import { advancedUtilityNotice, advancedUtilityRuntimeAsset, ocrManifestPath, verifyAdvancedUtilityAssets, verifyRuntimeAsset } from "./advancedUtilityAssets";
import retainedMaterials from "./distributionMaterials.json";
import candidateMaterials from "./candidateDistributionMaterials.json";
import animationMaterials from "./candidateDistributionMaterials-v0.12.0.json";

export const historicalCandidateRelease = "v0.11.0";
export const animationCandidateRelease = "v0.12.0";
export const candidateInventoryFile = "candidate-distribution.json";
export const vercelInventoryFile = ".vercel/distribution-inventory.json";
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

const animationMaterialManifest = "script/candidateDistributionMaterials-v0.12.0.json";
const animationDependency = [
    {
        name: "omggif", version: "1.0.10",
        integrity: "sha512-LMJTtvgc/nugXj0Vcrrs68Mn2D1r0zf630VNtqtpI1FEO7e+O9FP4gqs9AcnBaSEeoHIPm28u6qgPR0oyEpGSw==",
    },
    {
        name: "gifenc", version: "1.0.3",
        integrity: "sha512-xdr6AdrfGBcfzncONUOlXMBuc5wJDtOueE3c5rdG0oNgtINLD+f2iFZltrBRZYzACRbKr+mSVU/x98zv2u3jmw==",
    },
    {
        name: "mp4box", version: "2.6.0",
        integrity: "sha512-qsq+0GXcZfbrDpG6CrSsooha4R9+lMBnYGaaIjKgD/7dSddyERe9Q2FaGceXFvGfRLuAJkFrbI6MOZZInAVpGQ==",
    },
] as const;

const releaseContract = {
    [historicalCandidateRelease]: imageCodecContract,
    "v0.11.1": imageCodecContract,
    [animationCandidateRelease]: {
        ...imageCodecContract,
        id: "avif-2.1.1-heic-rebuild.2-animation-multipage",
        material: [...imageCodecContract.material, ...animationMaterials],
    },
} as const;

export type CandidateRelease = keyof typeof releaseContract;

const avifWasm = "node_modules/@jsquash/avif/codec/enc/avif_enc.wasm";
export const applicationArchive = `public/licenses/heic-to-${decoderVersion}/production-application.tar.gz`;
const decoderMarker = `heic-to:${decoderVersion}:top-level-item`;

const sharedBuildFingerprintInput = [
    "package.json", "package-lock.json", "THIRD_PARTY_NOTICES.md",
    "script/distributionMaterials.json", "script/candidateDistributionMaterials.json",
] as const;

export function applicationArchiveForRelease(release: CandidateRelease): string {
    return release === historicalCandidateRelease ? applicationArchive :
        `public/licenses/heic-to-${decoderVersion}/production-application-${release}.tar.gz`;
}

export function buildFingerprintInput(release: CandidateRelease): readonly string[] {
    if (release === animationCandidateRelease) {
        return [...sharedBuildFingerprintInput, animationMaterialManifest, applicationArchiveForRelease(release)];
    }
    return [...sharedBuildFingerprintInput, applicationArchiveForRelease(release)];
}

export const applicationIntegrationSource = candidateMaterials
    .filter(entry => entry.path.startsWith("src/"))
    .map(entry => entry.path);

export const trackedDistributionInput = [...new Set([
    ...imageCodecContract.material.map(entry => entry.path)
        .filter(filename => !filename.startsWith("node_modules/")),
    ...advancedUtilityRuntimeAsset.map(entry => entry.path),
    ...advancedUtilityNotice, ocrManifestPath, ...buildFingerprintInput(historicalCandidateRelease),
])];

export function animationReleaseSource(): readonly string[] {
    return [
        animationMaterialManifest,
        ...animationMaterials.map(entry => entry.path).filter(filename => !filename.startsWith("node_modules/")),
    ];
}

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

interface CandidateInventory {
    schema: number;
    project: string;
    release: CandidateRelease;
    contract?: string;
    buildId: string;
    heicChunks: string[];
    avifWasm: string;
    artifacts: FileIdentity[];
}

interface VercelFileIdentity extends FileIdentity {
    executable: boolean;
}

interface VercelFunctionConfiguration {
    handler?: string;
    runtime?: string;
    architecture?: string;
    filePathMap?: Record<string, string>;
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

    if (release === animationCandidateRelease) {
        for (const { name, version, integrity } of animationDependency) {
            const installed = lock.packages?.[`node_modules/${name}`];
            if (packageJson.dependencies?.[name] !== version || lockedApp.dependencies?.[name] !== version ||
                installed?.version !== version || installed.integrity !== integrity ||
                installed.resolved !== `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`) {
                throw new Error(`Private candidate dependency pin mismatch: ${name}.`);
            }
        }
        const manifest: unknown = JSON.parse(await readFile(path.join(root, animationMaterialManifest), "utf8"));
        if (JSON.stringify(manifest) !== JSON.stringify(animationMaterials)) {
            throw new Error("Private candidate animation material manifest differs from the selected contract.");
        }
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

export async function collectCandidateInventory(root: string, historicalCorrespondence = false): Promise<CandidateInventory> {
    const release = await verifyCandidateInputs(root, historicalCorrespondence);
    const files = new Set([
        "package.json", "package-lock.json", "THIRD_PARTY_NOTICES.md", ".next/BUILD_ID",
        ...releaseContract[release].material.map(({ path }) => path),
        ...await listFiles(root, ".next/standalone"), ...await listFiles(root, ".next/static"),
        ...await listFiles(root, "public"),
    ]);
    if (release === animationCandidateRelease) files.add(animationMaterialManifest);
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

const vercelOutput = ".vercel/output";
const transformedFunctionFiles = new Set([
    ".next/routes-manifest.json",
    ".next/server/app-paths-manifest.json",
    ".next/server/pages-manifest.json",
]);

async function inventoryVercelDirectory(root: string) {
    const files: VercelFileIdentity[] = [];
    const aliases: { path: string; target: string }[] = [];
    async function visit(relative: string): Promise<void> {
        if (!(await plainEntry(root, relative)).isDirectory()) {
            throw new Error(`Missing Vercel output directory: ${relative}`);
        }
        const entries = await readdir(path.join(root, relative), { withFileTypes: true });
        for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
            const filename = `${relative}/${entry.name}`;
            if (entry.isDirectory()) {
                await visit(filename);
            } else if (entry.isFile()) {
                const identity = await identifyFile(root, filename);
                const mode = (await lstat(path.join(root, filename))).mode;
                files.push({ ...identity, executable: Boolean(mode & 0o111) });
            } else if (entry.isSymbolicLink() && filename.startsWith(`${vercelOutput}/functions/`) && filename.endsWith(".func")) {
                const target = await readlink(path.join(root, filename));
                const normalized = path.posix.normalize(`${path.posix.dirname(filename)}/${target}`);
                if (path.isAbsolute(target) || target.includes("\\") ||
                    !normalized.startsWith(`${vercelOutput}/functions/`) || !normalized.endsWith(".func") ||
                    !(await plainEntry(root, normalized)).isDirectory()) {
                    throw new Error(`Invalid Vercel function alias: ${filename}`);
                }
                aliases.push({ path: filename, target });
            } else {
                throw new Error(`Unexpected Vercel output entry: ${filename}`);
            }
        }
    }
    await visit(vercelOutput);
    return { files, aliases };
}

export async function vercelInventoryBytes(root: string): Promise<Buffer> {
    const build = await collectCandidateInventory(root);
    if (build.release === historicalCandidateRelease) {
        throw new Error("Retain the historical v0.11.0 inventory and deployment contract.");
    }
    const nextInventory = Buffer.from(`${JSON.stringify(build, null, 2)}\n`);
    if (!nextInventory.equals(await readFile(path.join(root, ".next", candidateInventoryFile)))) {
        throw new Error("Vercel output must correspond to the recorded Next.js inventory.");
    }
    const { files, aliases } = await inventoryVercelDirectory(root);
    const byPath = new Map(files.map(file => [file.path, file]));
    const correspondencePath = applicationArchiveForRelease(build.release);
    if (!build.artifacts.some(file => file.path === correspondencePath && file.bytes > 0)) {
        throw new Error("Vercel output requires successor production correspondence in the Next.js inventory.");
    }

    const unchanged: { source: string; output: string }[] = [];
    for (const source of build.artifacts) {
        let mapped: string;
        if (source.path.startsWith("public/")) mapped = source.path.slice("public/".length);
        else if (source.path.startsWith(".next/static/")) mapped = `_next/${source.path.slice(".next/".length)}`;
        else continue;
        const deployed = byPath.get(`${vercelOutput}/static/${mapped}`);
        if (!deployed || source.sha256 !== deployed.sha256 || source.bytes !== deployed.bytes) {
            throw new Error(`Vercel static file differs from the Next.js inventory: ${mapped}`);
        }
        unchanged.push({ source: source.path, output: deployed.path });
    }
    const checkedStatic = new Set(unchanged.map(file => file.output));
    if (files.some(file => /^\.vercel\/output\/static\/(?:licenses\/|vendor\/|_next\/static\/(?:media|chunks)\/)/u.test(file.path) &&
        !checkedStatic.has(file.path))) {
        throw new Error("Vercel output includes unverified licensed or browser runtime files.");
    }

    const configPath = `${vercelOutput}/config.json`;
    if (!byPath.has(configPath)) throw new Error("Vercel routing configuration is missing.");
    const config = JSON.parse(await readFile(path.join(root, configPath), "utf8"));
    if (config.version !== 3 || !Array.isArray(config.routes) || config.routes.length === 0) {
        throw new Error("Vercel output requires a version 3 routing table.");
    }
    const functionConfigs = files.filter(file => file.path.startsWith(`${vercelOutput}/functions/`) &&
        file.path.endsWith(".func/.vc-config.json"));
    if (functionConfigs.length === 0) throw new Error("Vercel output contains no functions.");
    const functionDirectories = new Set(functionConfigs.map(file => path.posix.dirname(file.path)));
    for (const alias of aliases) {
        if (!functionDirectories.has(path.posix.join(path.posix.dirname(alias.path), alias.target))) {
            throw new Error(`Vercel function alias has no runtime configuration: ${alias.path}`);
        }
    }

    const nextByPath = new Map(build.artifacts.map(file => [file.path, file]));
    const platformTransforms: { source: string; output: string; sourceSha256: string }[] = [];
    for (const file of functionConfigs) {
        const handler: VercelFunctionConfiguration = JSON.parse(await readFile(path.join(root, file.path), "utf8"));
        const directory = path.posix.dirname(file.path);
        if (handler.runtime !== "nodejs24.x" || handler.architecture !== "x86_64" ||
            typeof handler.handler !== "string" || !byPath.has(`${directory}/${handler.handler}`) ||
            Object.keys(handler.filePathMap ?? {}).length > 0) {
            throw new Error(`Expected a self-contained Linux x64 Node.js 24 Vercel function: ${directory}`);
        }
        for (const deployed of files) {
            if (!deployed.path.startsWith(`${directory}/`)) continue;
            const relative = deployed.path.slice(directory.length + 1);
            if (relative === ".vc-config.json" || relative === handler.handler) continue;
            const source = nextByPath.get(`.next/standalone/${relative}`) ?? await identifyFile(root, relative);
            if (source.sha256 === deployed.sha256 && source.bytes === deployed.bytes) {
                unchanged.push({ source: source.path, output: deployed.path });
            } else if (transformedFunctionFiles.has(relative)) {
                platformTransforms.push({ source: source.path, output: deployed.path, sourceSha256: source.sha256 });
            } else {
                throw new Error(`Vercel function runtime differs from its build input: ${deployed.path}`);
            }
        }
    }

    const routeManifest = ".next/standalone/.next/app-path-routes-manifest.json";
    const entryManifest = ".next/standalone/.next/server/app-paths-manifest.json";
    const routeByEntry: Record<string, string> = JSON.parse(await readFile(path.join(root, routeManifest), "utf8"));
    const entrypoints: Record<string, string> = JSON.parse(await readFile(path.join(root, entryManifest), "utf8"));
    const aliasByPath = new Map(aliases.map(alias => [alias.path, path.posix.join(path.posix.dirname(alias.path), alias.target)]));
    const traces: FileIdentity[] = [];
    async function verifyTrace(directory: string, filename: string, route: string): Promise<void> {
        const tracePath = `${filename}.nft.json`;
        traces.push(await identifyFile(root, tracePath));
        const trace: { files: string[] } = JSON.parse(await readFile(path.join(root, tracePath), "utf8"));
        const required = [filename, ...trace.files.map(dependency => path.posix.join(path.posix.dirname(tracePath), dependency))];
        if (!functionDirectories.has(directory) || required.some(dependency => !byPath.has(`${directory}/${dependency}`))) {
            throw new Error(`Vercel function is missing traced runtime files for ${route}.`);
        }
    }
    const routeFunction = [];
    for (const [entry, filename] of Object.entries(entrypoints).sort()) {
        const route = routeByEntry[entry];
        if (!route?.startsWith("/")) throw new Error(`Next.js route is missing for ${entry}.`);
        const deploymentPath = `${vercelOutput}/functions${route === "/" ? "/index" : route}.func`;
        const directory = aliasByPath.get(deploymentPath) ?? deploymentPath;
        await verifyTrace(directory, `.next/server/${filename}`, route);
        if (!byPath.has(`${directory}/.next/BUILD_ID`)) {
            throw new Error(`Vercel function is missing its Next.js build identity for ${route}.`);
        }
        routeFunction.push({ route, directory });
    }
    if (routeFunction.length === 0) throw new Error("Next.js output contains no application routes.");
    if (nextByPath.has(".next/standalone/.next/server/middleware.js")) {
        if (!config.routes.some((route: { middlewarePath?: string }) => route.middlewarePath === "/_middleware")) {
            throw new Error("Vercel routing configuration is missing the Next.js proxy.");
        }
        await verifyTrace(`${vercelOutput}/functions/_middleware.func`, ".next/server/middleware.js", "/_middleware");
    }

    const matched = new Set(unchanged.map(file => file.output));
    return Buffer.from(`${JSON.stringify({
        schema: 1,
        project: build.project,
        release: build.release,
        buildId: build.buildId,
        nextInventorySha256: createHash("sha256").update(nextInventory).digest("hex"),
        correspondenceSha256: nextByPath.get(correspondencePath)?.sha256,
        traces,
        routeFunction,
        unchanged,
        platformTransforms,
        platformOutput: files.filter(file => !matched.has(file.path)).map(file => file.path),
        aliases,
        files,
    }, null, 2)}\n`);
}

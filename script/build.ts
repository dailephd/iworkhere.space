import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { realpath } from "node:fs/promises";
import { OFFLINE_GENERATION_VARIABLE } from "../src/app/sw.js/workerSource";
import { candidateInventoryBytes, candidateInventoryFile, resolveCandidateWorkspace, verifyCandidateInputs } from "./candidateDistribution";
import { prepareBackgroundRemovalWorker } from "./prepareBackgroundRemovalWorker";
import { assertDistributionCheckoutAttributes, verifyCandidateSource } from "./releaseSource";
import { assertPublicDistributionAdmitted } from "./verifyAdvancedUtilityDistribution";

/*
 * Canonical production build entrypoint (v0.6.1 M4, DEF-04): `npm run build`.
 *
 * Every build gets a new offline generation (16 cryptographically random bytes, lowercase hex) and runs
 * `next build` with it; next.config.ts compiles it into the artifact. A value inherited from the environment
 * is always replaced, so two builds never share a generation, whether their source or configuration is the
 * same or not. Nothing is generated when a server starts. Arguments are forwarded to `next build`.
 */

export function createOfflineGeneration(): string {
    return randomBytes(16).toString("hex");
}

export function buildEnvironment<Environment extends Record<string, string | undefined>>(base: Environment, generation: string): Environment {
    return { ...base, [OFFLINE_GENERATION_VARIABLE]: generation };
}

export async function runBuild(projectRoot = process.cwd(), args = process.argv.slice(2)): Promise<void> {
    await assertPublicDistributionAdmitted(projectRoot);
    await compileProductionBuild(projectRoot, args);
    await recordCandidateInventory(projectRoot);
}

async function compileProductionBuild(projectRoot: string, args: string[], environment = process.env): Promise<void> {
    const worker = await prepareBackgroundRemovalWorker(projectRoot);
    const workerBytes = readFileSync(path.join(projectRoot, worker.output.path));
    if (workerBytes.byteLength !== worker.output.bytes ||
        createHash("sha256").update(workerBytes).digest("hex") !== worker.output.sha256) {
        throw new Error("Prepared background removal worker identity mismatch.");
    }
    process.stdout.write(`Background removal worker: ${JSON.stringify(worker)}\n`);
    const generation = createOfflineGeneration();
    const nextBinary = path.join(projectRoot, "node_modules", "next", "dist", "bin", "next");
    process.stdout.write(`Offline generation: ${generation}\n`);
    const result = spawnSync(process.execPath, [nextBinary, "build", ...args], {
        stdio: "inherit",
        cwd: projectRoot,
        env: buildEnvironment(environment, generation),
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Next.js build failed (${result.status ?? result.signal}).`);
    const buildId = readFileSync(path.join(projectRoot, ".next", "BUILD_ID"), "utf8").trim();
    process.stdout.write(`Offline generation ${generation} is embedded in Next.js build ${buildId}.\n`);
}

async function runPrivateCandidateBuild(repository: string, directory: string, browserLane = false): Promise<void> {
    const primary = directory === ".";
    const root = primary ? await realpath(repository) : await resolveCandidateWorkspace(repository, directory);
    const inventoryPath = primary ? undefined : path.join(root, candidateInventoryFile);
    if (inventoryPath && (existsSync(inventoryPath) || existsSync(path.join(root, ".next")))) {
        throw new Error("Use a fresh private candidate workspace for each build.");
    }
    assertDistributionCheckoutAttributes(repository);
    await verifyCandidateSource(repository, root);
    await verifyCandidateInputs(root);
    await compileProductionBuild(root, [], {
        ...process.env,
        NEXT_TELEMETRY_DISABLED: "1",
        NEXT_PUBLIC_ADSENSE_ENABLED: browserLane && process.env.NEXT_PUBLIC_ADSENSE_ENABLED === "true" ? "true" : "false",
        NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED: "false",
        NEXT_PUBLIC_OBSERVABILITY_ENABLED: browserLane && process.env.NEXT_PUBLIC_OBSERVABILITY_ENABLED === "true" ? "true" : "false",
        OBSERVABILITY_PERSISTENCE_ENABLED: "false",
        NEXT_PUBLIC_SUPPORT_ENABLED: browserLane && process.env.NEXT_PUBLIC_SUPPORT_ENABLED === "true" ? "true" : "false",
    });
    await recordCandidateInventory(root, inventoryPath);
}

async function recordCandidateInventory(root: string, destination?: string): Promise<void> {
    const inventory = await candidateInventoryBytes(root);
    if (destination) writeFileSync(destination, inventory, { flag: "wx" });
    else writeFileSync(path.join(root, ".next", candidateInventoryFile), inventory);
    process.stdout.write(`Candidate inventory SHA256 ${createHash("sha256").update(inventory).digest("hex")}\n`);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("script/build.ts")) {
    const args = process.argv.slice(2);
    const build = args[0] === "--qualify-private-candidate" && (args.length === 2 ||
        (args.length === 3 && args[1] === "." && args[2] === "--browser-lane")) ?
        runPrivateCandidateBuild(process.cwd(), args[1], args[2] === "--browser-lane") : runBuild();
    void build.catch((error: Error) => {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
    });
}

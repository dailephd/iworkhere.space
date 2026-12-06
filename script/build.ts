import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { OFFLINE_GENERATION_VARIABLE } from "../src/app/sw.js/workerSource";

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

function runBuild(): void {
    const generation = createOfflineGeneration();
    const nextBinary = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
    process.stdout.write(`Offline generation: ${generation}\n`);
    const result = spawnSync(process.execPath, [nextBinary, "build", ...process.argv.slice(2)], {
        stdio: "inherit",
        env: buildEnvironment(process.env, generation),
    });
    if (result.error) process.stderr.write(`next build could not start: ${result.error.message}\n`);
    if (result.status !== 0) process.exit(result.status ?? 1);
    const buildId = readFileSync(path.join(process.cwd(), ".next", "BUILD_ID"), "utf8").trim();
    process.stdout.write(`Offline generation ${generation} is embedded in Next.js build ${buildId}.\n`);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("script/build.ts")) {
    runBuild();
}

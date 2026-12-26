import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { laneEnvironment } from "./e2eLane";

/*
 * v0.6.1 M6 (DEF-04 coverage, DEF-16): `npm run test:e2e:transition` builds the four retained artifacts the
 * deployment-transition specification needs and runs it. Before M6 the recipe existed only in local scripts,
 * so no hosted run could reach scenarios A-K.
 *   generation-a, generation-c  two builds of the current source (each gets its own offline generation)
 *   generation-b                the current source with a temporary Calculator resource witness
 *   legacy                      the published v0.6.0 build, which carries the pre-generation service worker
 * The witness is written for one build only and the source is restored byte-identically.
 */

export const LEGACY_COMMIT = "2d97b30160fb8307944bcff4ad53221e65ab166f";
export const WITNESS_FILE = "src/module/tool/math/CalculatorTool.tsx";
const WITNESS_FROM = '<div className="space-y-4">';
const WITNESS_TO = '<div className="space-y-4" data-transition-witness="generation-b">';
/** The artifacts are production deployments: indexing and worker behavior match what users receive. */
const BUILD_VARIABLE = { VERCEL_ENV: "production" };

/** The witnessed source; fails unless the anchor occurs exactly once. */
export function withWitness(source: string): string {
    if (source.split(WITNESS_FROM).length !== 2) throw new Error(`The transition witness anchor must occur exactly once in ${WITNESS_FILE}.`);
    return source.replace(WITNESS_FROM, WITNESS_TO);
}

/** Runs `work` with the witness in place and restores the original bytes whatever happens. */
export function witnessed<Result>(file: string, work: () => Result): Result {
    const original = readFileSync(file);
    const digest = createHash("sha256").update(original).digest("hex");
    const changed = withWitness(original.toString("utf8"));
    try {
        writeFileSync(file, changed);
        return work();
    } finally {
        writeFileSync(file, original);
        if (createHash("sha256").update(readFileSync(file)).digest("hex") !== digest) throw new Error(`${file} was not restored byte-identically.`);
    }
}

export function windowsTransitionNpm(nodeExecutable: string, args: string[]): { executable: string; args: string[] } {
    const executable = realpathSync(nodeExecutable);
    const npmCli = path.join(path.dirname(executable), "node_modules", "npm", "bin", "npm-cli.js");
    // Use the npm bundled with this Node installation, just as its npm.cmd does.
    // An absent or redirected installation fails closed.
    if (!existsSync(npmCli) || realpathSync(npmCli) !== npmCli || !statSync(npmCli).isFile()) {
        throw new Error("The Node installation must contain its bundled npm CLI");
    }
    return { executable, args: [npmCli, ...args] };
}

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): void {
    const launch = process.platform === "win32" && command === "npm"
        ? windowsTransitionNpm(process.execPath, args)
        : { executable: command, args };
    const result = spawnSync(launch.executable, launch.args, { cwd, env, stdio: "inherit", shell: false, windowsHide: true });
    if (result.error) throw new Error(`${command} ${args.join(" ")} could not run: ${result.error.message}`);
    if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed (exit ${result.status}).`);
}

function retain(project: string, target: string): void {
    cpSync(path.join(project, ".next", "standalone"), target, { recursive: true });
    cpSync(path.join(project, ".next", "static"), path.join(target, ".next", "static"), { recursive: true });
    cpSync(path.join(project, "public"), path.join(target, "public"), { recursive: true });
}

function main(): void {
    const project = process.cwd();
    const runId = process.env.E2E_RUN_ID ?? `lane-transition-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
    // A dot directory: lint, type checking, Git and the container context all ignore retained artifacts.
    const root = path.resolve(process.env.TRANSITION_ARTIFACT_ROOT ?? path.join(".my-dev-kit-workflow", "transition-artifact", runId));
    if (existsSync(path.join(root, "generation-a"))) throw new Error(`Transition artifacts already exist in ${root}.`);
    mkdirSync(root, { recursive: true });
    process.stdout.write(`E2E transition lane; E2E_RUN_ID: ${runId}\nArtifacts: ${root}\n`);
    const environment = laneEnvironment(process.env, BUILD_VARIABLE);

    const legacySource = path.join(root, "legacy-source");
    const archive = path.join(root, "legacy-source.tar");
    mkdirSync(legacySource, { recursive: true });
    // Needs the release commit in local history (CI checks out with fetch-depth 0).
    const repository = execFileSync("git", ["rev-parse", "--show-toplevel"], {
        cwd: project, env: environment, encoding: "utf8", windowsHide: true,
    }).trim();
    run("git", ["archive", "--format=tar", `--output=${archive}`, LEGACY_COMMIT], repository, environment);
    run("tar", ["-xf", path.relative(legacySource, archive)], legacySource, environment);
    for (const manifest of ["package.json", "package-lock.json"]) {
        if (!statSync(path.join(legacySource, manifest), { throwIfNoEntry: false })?.isFile()) {
            throw new Error(`Legacy archive is missing ${manifest}; the isolated install cannot start.`);
        }
    }
    run("npm", ["ci", "--no-audit", "--no-fund"], legacySource, environment);
    run("npm", ["run", "build"], legacySource, environment);
    retain(legacySource, path.join(root, "legacy"));
    rmSync(legacySource, { recursive: true, force: true });
    rmSync(archive, { force: true });

    const build = (name: string) => {
        run("npm", ["run", "build:private-candidate", "--", "."], project, environment);
        retain(project, path.join(root, name));
    };
    witnessed(path.join(project, WITNESS_FILE), () => build("generation-b"));
    build("generation-c");
    build("generation-a");

    try {
        run("npm", ["run", "test:e2e", "--", "service-worker-transition.spec.ts", "--project=desktop-chromium"], project,
            laneEnvironment(process.env, { ...BUILD_VARIABLE, E2E_TRANSITION_ROOT: root, E2E_RUN_ID: runId }));
    } finally {
        // Keep the router and artifact server logs with the run report, also when the lane fails.
        const routerLog = path.join(root, "router-log");
        if (existsSync(routerLog)) cpSync(routerLog, path.join(project, "test-report", "e2e", runId, "router-log"), { recursive: true });
    }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("script/e2eTransition.ts")) {
    try {
        main();
    } catch (error) {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
        process.exitCode = 1;
    }
}

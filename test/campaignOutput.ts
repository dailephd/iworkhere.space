import { lstatSync } from "node:fs";
import path from "node:path";

function safeRunId(runId: string | undefined): string {
    if (!runId || /[^a-z0-9._-]/iu.test(runId) || !/^[a-z0-9]/iu.test(runId) ||
        runId.endsWith(".") || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/iu.test(runId)) {
        throw new Error("VITEST_RUN_ID must be a safe single path component.");
    }
    return runId;
}

function assertLocalDirectory(root: string, directory: string): void {
    const relative = path.relative(root, directory);
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        throw new Error("Test output directory must stay inside its authorized root.");
    }
    let current = root;
    for (const segment of relative.split(path.sep).filter(Boolean)) {
        current = path.join(current, segment);
        const entry = lstatSync(current, { throwIfNoEntry: false });
        if (entry && (entry.isSymbolicLink() || !entry.isDirectory())) {
            throw new Error(`Test output directory cannot use a redirected or non-directory path: ${current}`);
        }
    }
}

export function campaignReportDirectory(root: string, runId: string | undefined, subdirectory = ""): string {
    const runDirectory = path.join(root, "test-report", safeRunId(runId));
    const directory = path.resolve(runDirectory, subdirectory);
    assertLocalDirectory(runDirectory, directory);
    assertLocalDirectory(root, directory);
    return directory;
}

export function campaignScratchDirectory(root: string, runId: string | undefined, kind: string, scratchRoot?: string): string {
    const authorized = path.join(root, ".my-dev-kit-workflow", "tmp");
    const id = safeRunId(runId);
    const base = scratchRoot === undefined ? path.join(authorized, "test-runs") : path.resolve(root, scratchRoot);
    assertLocalDirectory(authorized, base);
    const directory = scratchRoot === undefined ? path.join(base, id, kind) : path.join(base, kind, id);
    assertLocalDirectory(base, directory);
    assertLocalDirectory(root, directory);
    return directory;
}

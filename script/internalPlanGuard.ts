import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Folders that must never appear in a tracked tree or in any commit. */
const INTERNAL_PLAN_PATH = [
    "docs/plans",
    "doc/plans",
    ".my-dev-kit-workflow/internal",
    // Private recovery backup of the history that was removed.
    ".my-dev-kit-workflow/history-sanitization",
] as const;

export interface InternalPlanReport {
    trackedPath: string[];
    historyCommit: string | null;
    shallow: boolean;
}

function git(root: string, argument: string[]): string {
    return execFileSync("git", argument, { cwd: root, encoding: "utf8" }).trim();
}

/** Checks the index and every commit reachable from HEAD. A shallow clone limits the history check. */
export function inspectInternalPlan(root: string): InternalPlanReport {
    const tracked = git(root, ["ls-files", "--", ...INTERNAL_PLAN_PATH]);
    const commit = git(root, ["rev-list", "--full-history", "--max-count=1", "HEAD", "--", ...INTERNAL_PLAN_PATH]);
    return {
        trackedPath: tracked ? tracked.split("\n") : [],
        historyCommit: commit || null,
        shallow: git(root, ["rev-parse", "--is-shallow-repository"]) === "true",
    };
}

export function internalPlanViolation(report: InternalPlanReport, requireHistory: boolean): string[] {
    const violation: string[] = [];
    for (const file of report.trackedPath) violation.push(`internal planning document is tracked: ${file}`);
    if (report.historyCommit) violation.push(`history contains an internal planning document: ${report.historyCommit}`);
    if (requireHistory && report.shallow) violation.push("full history is required, but this clone is shallow");
    return violation;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const violation = internalPlanViolation(inspectInternalPlan(process.cwd()), process.argv.includes("--require-history"));
    if (violation.length > 0) {
        process.stderr.write(`${violation.join("\n")}\n`);
        process.exit(1);
    }
}

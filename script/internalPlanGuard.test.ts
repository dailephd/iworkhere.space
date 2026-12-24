import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { inspectInternalPlan, internalPlanViolation } from "./internalPlanGuard";

const created: string[] = [];

function git(root: string, ...argument: string[]): void {
    execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...argument], { cwd: root });
}

function repository(): string {
    const root = mkdtempSync(path.join(os.tmpdir(), "plan-guard-"));
    created.push(root);
    git(root, "init", "--quiet");
    commit(root, "README.md", "add readme");
    return root;
}

function commit(root: string, file: string, message: string): void {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), `${message}\n`);
    git(root, "add", "--force", file);
    git(root, "commit", "--quiet", "-m", message);
}

afterEach(() => {
    for (const root of created.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("internal plan guard", () => {
    it("finds no internal planning document in this repository", () => {
        expect(internalPlanViolation(inspectInternalPlan(process.cwd()), false)).toEqual([]);
    });

    it("rejects a tracked planning document", () => {
        const root = repository();
        commit(root, "docs/plans/next.md", "add plan");

        const violation = internalPlanViolation(inspectInternalPlan(root), true);

        expect(violation).toContain("internal planning document is tracked: docs/plans/next.md");
    });

    it.each([
        ".my-dev-kit-workflow/internal/plans/next.md",
        ".my-dev-kit-workflow/internal/note.md",
        ".my-dev-kit-workflow/history-sanitization/run-1/backup/all-refs.bundle",
    ])("rejects the force-added private file %s", file => {
        const root = repository();
        commit(root, file, "add private file");

        const violation = internalPlanViolation(inspectInternalPlan(root), true);

        expect(violation).toContain(`internal planning document is tracked: ${file}`);
        expect(violation).toHaveLength(2);
    });

    it("allows other files under the workflow folder", () => {
        const root = repository();
        commit(root, ".my-dev-kit-workflow/notes.md", "add note");

        expect(internalPlanViolation(inspectInternalPlan(root), true)).toEqual([]);
    });

    it("rejects a planning document that was committed and later deleted", () => {
        const root = repository();
        commit(root, "doc/plans/old.md", "add plan");
        git(root, "rm", "--quiet", "doc/plans/old.md");
        git(root, "commit", "--quiet", "-m", "remove plan");

        const report = inspectInternalPlan(root);

        expect(report.trackedPath).toEqual([]);
        expect(report.historyCommit).not.toBeNull();
        expect(internalPlanViolation(report, true)).toHaveLength(1);
    });

    it("rejects a shallow clone only when full history is required", () => {
        const report = { trackedPath: [], historyCommit: null, shallow: true };

        expect(internalPlanViolation(report, false)).toEqual([]);
        expect(internalPlanViolation(report, true)).toEqual(["full history is required, but this clone is shallow"]);
    });
});

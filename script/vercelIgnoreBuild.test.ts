import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const selector = path.resolve("script/vercelIgnoreBuild.mjs");
let fixture: string;
let previous: string;

function git(...args: string[]) {
    const result = spawnSync("git", args, { cwd: fixture, encoding: "utf8", windowsHide: true });
    if (result.status !== 0) throw new Error(result.stderr || String(result.error));
    return result.stdout.trim();
}

function write(relative: string, content = "change") {
    const file = path.join(fixture, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
}

function commit() {
    git("add", "--all");
    git("commit", "-m", "fixture change");
    return git("rev-parse", "HEAD");
}

function run(application: string, override: Record<string, string> = {}, cwd = fixture) {
    const result = spawnSync(process.execPath, [selector, application], {
        cwd, encoding: "utf8", windowsHide: true,
        env: {
            ...process.env,
            VERCEL_ENV: "preview",
            VERCEL_GIT_COMMIT_REF: "feature/change",
            VERCEL_GIT_COMMIT_SHA: git("rev-parse", "HEAD"),
            VERCEL_GIT_PREVIOUS_SHA: previous,
            IWORKHERE_VERCEL_PREVIEW_INTENT: "automatic-git-push",
            ...override,
        },
    });
    expect(result.error).toBeUndefined();
    return result.status;
}

beforeEach(() => {
    const root = process.env.M7_FIXTURE_ROOT ?? os.tmpdir();
    fixture = mkdtempSync(path.join(root, "m7-selection-"));
    git("init", "--initial-branch=fixture");
    git("config", "user.name", "M7 fixture");
    git("config", "user.email", "m7@example.invalid");
    git("config", "commit.gpgsign", "false");
    write("src/component/existing [1].tsx", "original");
    previous = commit();
});

afterEach(() => rmSync(fixture, { recursive: true, force: true }));

describe("Vercel preview selection", () => {
    it.each([
        ["src/component/Changed [1].tsx", [1, 0, 0]],
        ["dashboard/src/app/screen.tsx", [0, 1, 0]],
        ["dashboard/src/lib/reportingModel.ts", [1, 1, 1]],
        ["reporting/src/lib/api.ts", [0, 0, 1]],
        ["dashboard/src/lib/reportingIdentity.json", [1, 1, 1]],
        ["src/module/tool/metadata.ts", [1, 1, 1]],
        ["package.json", [1, 1, 1]],
        ["database/observability/change.sql", [1, 1, 1]],
        ["unknown.data", [1, 1, 1]],
        ["Dashboard/src/app/screen.tsx", [1, 1, 1]],
        ["script/vercelIgnoreBuild.mjs", [1, 1, 1]],
        ["reporting/vercel.json", [1, 1, 1]],
    ])("classifies %s", (relative, expected) => {
        write(relative);
        commit();
        expect(["public", "dashboard", "reporting"].map(application => run(application))).toEqual(expected);
    });

    it("includes a relevant change from an earlier commit even if HEAD changes only Reporting", () => {
        write("src/component/earlier.tsx");
        commit();
        write("reporting/src/latest.ts");
        commit();
        expect(run("public")).toBe(1);
        expect(run("dashboard")).toBe(0);
    });

    it("classifies relevant deletions and both sides of a cross-root rename", () => {
        const source = path.join(fixture, "src/component/existing [1].tsx");
        rmSync(source);
        commit();
        expect(run("public")).toBe(1);
        expect(run("reporting")).toBe(0);
        git("switch", "-c", "rename-case", previous);
        const target = path.join(fixture, "dashboard/src/app/renamed [1].tsx");
        mkdirSync(path.dirname(target), { recursive: true });
        renameSync(source, target);
        commit();
        expect(run("public")).toBe(1);
        expect(run("dashboard")).toBe(1);
        expect(run("reporting")).toBe(0);
    });

    it("uses both ancestry and endpoint trees for a merge", () => {
        git("switch", "-c", "topic");
        write("src/component/topic.tsx");
        commit();
        git("switch", "fixture");
        write("reporting/src/independent.ts");
        commit();
        git("merge", "--no-ff", "topic", "-m", "merge fixture");
        expect(run("public")).toBe(1);
        expect(run("dashboard")).toBe(0);
    });

    it("builds when a shallow boundary hides ancestry or history was replaced", () => {
        write("reporting/src/latest.ts");
        const report = commit();
        write(".git/shallow", report + "\n");
        expect(run("public")).toBe(1);
        rmSync(path.join(fixture, ".git/shallow"));
        git("switch", "-c", "replacement", previous);
        write("reporting/src/replacement.ts");
        commit();
        expect(run("public", { VERCEL_GIT_PREVIOUS_SHA: report })).toBe(1);
    });

    it.each([
        { VERCEL_GIT_PREVIOUS_SHA: "" },
        { VERCEL_GIT_PREVIOUS_SHA: "0".repeat(40) },
        { VERCEL_GIT_COMMIT_SHA: "" },
        { VERCEL_GIT_COMMIT_SHA: "0".repeat(40) },
        { VERCEL_GIT_COMMIT_REF: "preview/full/team/check" },
        { VERCEL_GIT_COMMIT_REF: "master" },
        { VERCEL_GIT_COMMIT_REF: "invalid\nbranch" },
        { VERCEL_GIT_COMMIT_REF: "feature//invalid" },
        { VERCEL_ENV: "production" },
        { VERCEL_ENV: "custom" },
        { VERCEL_TARGET_ENV: "custom" },
        { IWORKHERE_VERCEL_PREVIEW_INTENT: "" },
        { IWORKHERE_VERCEL_PREVIEW_INTENT: "manual-redeploy" },
    ])("builds for unsafe or unqualified input %j", override => {
        write("reporting/src/otherwise-irrelevant.ts");
        commit();
        expect(run("public", override)).toBe(1);
    });

    it("builds for a failed Git invocation, unknown app, or same-commit redeploy", () => {
        write("reporting/src/otherwise-irrelevant.ts");
        const head = commit();
        expect(run("public", { PATH: "" })).toBe(1);
        expect(run("unknown")).toBe(1);
        expect(run("public", { VERCEL_GIT_PREVIOUS_SHA: head })).toBe(1);
    });

    it("runs the common selector from the nested project cwd", () => {
        write("dashboard/src/app/page.tsx");
        write("reporting/src/unmodified.ts", "baseline");
        previous = commit();
        git("config", "diff.relative", "true");
        write("src/component/public.tsx");
        commit();
        expect(run("dashboard", {}, path.join(fixture, "dashboard"))).toBe(0);
        expect(run("reporting", {}, path.join(fixture, "reporting"))).toBe(0);
    });
});

it("preserves cron and uses branch and common selector rules in all three project roots", () => {
    for (const [root, application] of [[".", "public"], ["dashboard", "dashboard"], ["reporting", "reporting"]]) {
        const config = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8"));
        expect(config.git.deploymentEnabled).toEqual({ "validation/**": false, master: true, "preview/full/**": true });
        expect(config.ignoreCommand).toBe("node " + (root === "." ? "" : "../") + "script/vercelIgnoreBuild.mjs " + application);
        expect(config.github).toBeUndefined();
        if (root === ".") expect(config.crons).toEqual([{ path: "/api/observability/maintenance", schedule: "15 2 * * *" }]);
    }
});

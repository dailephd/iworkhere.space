import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runStep as dashboardStep } from "../dashboard/script/verify";
import { runStep as reportingStep } from "../reporting/script/verify";
import { runCommand } from "./verify";

// v0.6.1 M6 (DEF-16): a verification runner must never lose a failure, its cause or a verbose child's output.
const LARGE = 3 * 1024 * 1024;
let directory = "";
const script = (name: string, source: string) => {
    const file = path.join(directory, name);
    writeFileSync(file, source, "utf-8");
    return file;
};

beforeAll(() => { directory = mkdtempSync(path.join(tmpdir(), "runner-")); });
afterAll(() => { rmSync(directory, { recursive: true, force: true }); });

describe("root verification runner", () => {
    it("passes a successful command whose output exceeds Node's default capture limit", () => {
        const result = runCommand("node", [script("big.cjs", `process.stdout.write("x".repeat(${LARGE}));`)], { cwd: process.cwd() });
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toHaveLength(LARGE);
    });

    it("keeps a failing exit code with both streams", () => {
        const result = runCommand("node", [script("fail.cjs", `process.stdout.write("out"); process.stderr.write("err"); process.exitCode = 3;`)], { cwd: process.cwd() });
        expect(result).toEqual({ exitCode: 3, stdout: "out", stderr: "err" });
    });

    it("fails and says why when the command cannot start", () => {
        const result = runCommand("definitely-missing-command", [], { cwd: process.cwd() });
        expect(result.exitCode).not.toBe(0);
        expect(result.stderr).toContain("Command error:");
    });

    it("never reports a signal-terminated child as success", () => {
        const result = runCommand("node", [script("signal.cjs", `process.kill(process.pid, "SIGKILL");`)], { cwd: process.cwd() });
        expect(result.exitCode).not.toBe(0);
    });
});

describe.each([["dashboard", dashboardStep], ["reporting", reportingStep]])("%s verification runner", (_name, runStep) => {
    it("passes verbose success, fails a non-zero exit and records a startup error", () => {
        const big = runStep(process.execPath, [script("big.cjs", `process.stdout.write("x".repeat(${LARGE}));`)], process.env);
        expect(big.passed).toBe(true);
        expect(big.log.length).toBeGreaterThanOrEqual(LARGE);
        expect(runStep(process.execPath, [script("fail.cjs", "process.exitCode = 3;")], process.env).passed).toBe(false);
        const missing = runStep("definitely-missing-command", [], process.env);
        expect(missing.passed).toBe(false);
        expect(missing.log).toContain("Command error:");
        expect(missing.log).not.toContain("undefined");
    });
});

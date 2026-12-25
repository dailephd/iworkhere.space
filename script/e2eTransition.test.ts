import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { windowsTransitionNpm } from "./e2eTransition";

describe("transition npm launch", () => {
    it("refuses a Node executable that cannot be authenticated against the installed filesystem", () => {
        expect(() => windowsTransitionNpm(path.join(process.execPath, "missing.exe"), ["--version"])).toThrow();
    });

    it.runIf(process.platform === "win32")("uses installed Node and bundled npm with the original argument vector", () => {
        vi.stubEnv("ComSpec", "untrusted-shell.exe");
        vi.stubEnv("npm_execpath", "untrusted-entrypoint.js");
        try {
            const literalArgument = "fixture path with spaces & parentheses ()";
            const plan = windowsTransitionNpm(process.execPath, ["run", "build", "--", literalArgument]);
            expect(plan.executable).toBe(realpathSync(process.execPath));
            expect(plan.args.slice(1)).toEqual(["run", "build", "--", literalArgument]);
            const version = windowsTransitionNpm(process.execPath, ["--version"]);
            const child = spawnSync(version.executable, version.args, { shell: false, windowsHide: true, encoding: "utf8" });
            expect(child.error).toBeUndefined();
            expect(child.status).toBe(0);
            expect(child.stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
        } finally {
            vi.unstubAllEnvs();
        }
    });
});

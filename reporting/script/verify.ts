import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Runs one step and returns its status and complete log, including why a child never produced a status. */
export function runStep(executable: string, args: string[], env: NodeJS.ProcessEnv): { passed: boolean; log: string } {
    // The default capture limit (1 MiB) would kill a verbose step.
    const result = spawnSync(executable, args, { shell: false, windowsHide: true, encoding: "utf8", env, maxBuffer: 256 * 1024 * 1024 });
    const cause = [result.error ? `Command error: ${result.error.message}` : "", result.signal ? `Terminated by signal: ${result.signal}` : ""].filter(Boolean);
    return { passed: result.status === 0 && !result.error, log: [result.stdout ?? "", result.stderr ?? "", ...cause].join("\n") };
}

function runVerification(): void {
    const runId = `reporting-verify-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
    const report = path.resolve("test-report", runId);
    mkdirSync(report, { recursive: true });
    process.stdout.write(`REPORTING_VERIFY_RUN_ID: ${runId}\nReport: ${report}\n`);
    for (const step of ["typecheck", "lint", "test", "build"]) {
        const executable = process.platform === "win32" ? process.env.ComSpec ?? "cmd.exe" : "npm";
        const args = process.platform === "win32" ? ["/d", "/s", "/c", `npm run ${step}`] : ["run", step];
        const env: NodeJS.ProcessEnv = { ...process.env, VITEST_RUN_ID: runId, NEXT_TELEMETRY_DISABLED: "1" };
        for (const key of Object.keys(env)) if (/^(REPORTING_|OBSERVABILITY_|SUPPORT_)/.test(key)) delete env[key];
        const { passed, log } = runStep(executable, args, env);
        writeFileSync(path.join(report, `${step}.log`), log);
        process.stdout.write(`${step}: ${passed ? "PASS" : "FAIL"}\n`);
        if (!passed) { process.exitCode = 1; break; }
    }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("script/verify.ts")) {
    runVerification();
}

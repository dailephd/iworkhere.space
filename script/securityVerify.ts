import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const suites = {
    ".": [
        "src/app/api/metric/route.test.ts",
        "src/module/observability/metric.test.ts",
        "src/module/observability/persistence.server.test.ts",
        "src/module/observability/production.client.test.ts",
        "src/module/ad/ad.test.tsx",
    ],
    dashboard: [
        "src/lib/vercelAnalytics.server.test.ts",
        "src/lib/reportingDatabase.server.test.ts",
    ],
    reporting: [
        "src/lib/auth.server.test.ts",
        "src/lib/liveProviderValidation.server.test.ts",
        "src/lib/mcp.server.test.ts",
        "src/lib/response.test.ts",
        "src/lib/observability.server.test.ts",
    ],
};

const runId = `security-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
for (const [directory, files] of Object.entries(suites)) {
    const cwd = path.resolve(directory);
    const entrypoint = path.join(cwd, "node_modules", "vitest", "vitest.mjs");
    for (const required of [entrypoint, ...files.map(file => path.join(cwd, file))]) {
        if (!existsSync(required)) {
            process.stderr.write(`Required security verification input is missing: ${required}\n`);
            process.exit(1);
        }
    }
    process.stdout.write(`Security suite ${directory}: ${path.join(cwd, "test-report", runId)}\n`);
    const result = spawnSync(process.execPath, [entrypoint, "run", "--maxWorkers=2", ...files], {
        cwd,
        env: { ...process.env, VITEST_RUN_ID: runId, CI: "true" },
        stdio: "inherit",
        windowsHide: true,
    });
    if (result.error || result.status !== 0) {
        if (result.error) process.stderr.write(`${result.error.message}\n`);
        process.exit(result.status ?? 1);
    }
}

import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";

test("root ignore policy works with an empty repository-local exclude file", () => {
    const report = resolve("test-report");
    mkdirSync(report, { recursive: true });
    const root = mkdtempSync(join(report, "safeguard-fixture-"));
    try {
        execFileSync("git", ["init", "--quiet", "--template="], { cwd: root });
        copyFileSync(".gitignore", join(root, ".gitignore"));
        const protectedPath = [
            "node_modules/example/index.js", ".next/cache/index", "test-report/run/results.xml",
            "playwright-report/index.html", ".my-dev-kit-context/indexes/current/manifest.json",
            ".my-dev-kit-workflow/internal/plans/plan.md", ".switchyard-dev/run/state.json",
            ".env.local", "dashboard/.env.production.local", "reporting/.next/server/index.js",
            ".idea/workspace.xml", ".vercel/project.json", "private/signing.key",
        ];
        const publicPath = [
            ".env.example", "dashboard/.env.example", "reporting/.env.example",
            "vendor/heic-to/heic-to-1.5.2-rebuild.2.tgz",
            "public/vendor/background-removal-worker/0.11.0/worker.mjs", "test/fixtures/pdf/sample.pdf",
        ];
        const result = spawnSync("git", [
            "-c", "core.excludesFile=", "check-ignore", "--stdin", "--verbose", "--non-matching",
        ], { cwd: root, input: [...protectedPath, ...publicPath].join("\n") + "\n", encoding: "utf8" });
        expect(result.status).toBe(0);
        const rows = result.stdout.trimEnd().split(/\r?\n/);
        expect(rows).toHaveLength(protectedPath.length + publicPath.length);
        for (const row of rows.slice(0, protectedPath.length)) expect(row).toMatch(/^\.gitignore:/);
        for (const row of rows.slice(protectedPath.length)) {
            expect(row).toMatch(/^(?:::|\.gitignore:\d+:!\.env\.example)\t/);
        }
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test("the public environment template defaults external integrations off", () => {
    const env = readFileSync(".env.example", "utf8").split(/\r?\n/).filter(line => line && !line.startsWith("#"));
    expect(env).toContain("NEXT_PUBLIC_ADSENSE_ENABLED=false");
    expect(env).toContain("NEXT_PUBLIC_SUPPORT_ENABLED=false");
    expect(env).toContain("OBSERVABILITY_PERSISTENCE_ENABLED=false");
    for (const line of env) expect(line).toMatch(/^[A-Z_]+=(false)?$/);
});

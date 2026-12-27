import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

it.each([".", "dashboard", "reporting"])("uses branch-only automatic deployment policy in %s", root => {
    const config = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8"));
    expect(config.git).toEqual({
        deploymentEnabled: { master: false, "validation/**": false, "release/**": false, "preview/full/**": true },
    });
    expect(config).not.toHaveProperty("ignoreCommand");
    expect(config).not.toHaveProperty("github");
    if (root === ".") {
        expect(config.crons).toEqual([{ path: "/api/observability/maintenance", schedule: "15 2 * * *" }]);
    }
});

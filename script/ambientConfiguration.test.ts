import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AMBIENT_NAME, AMBIENT_PREFIX, isAmbientConfiguration, removeAmbientConfiguration } from "../test/setup/ambientConfiguration";

const sourceRoot = path.resolve("src");

function productionSource(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) return productionSource(full);
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
    });
}

/** Names read as process.env.X, or as env.X / environment.X on an injected environment. */
function variableRead(text: string): string[] {
    return [...text.matchAll(/(?:process\.env|\benv|\benvironment)(?:\.|\[")([A-Z][A-Z0-9_]+)/g)].map(match => match[1]);
}

const readByProduction = [...new Set(productionSource(sourceRoot).flatMap(file => variableRead(readFileSync(file, "utf8"))))].sort();

describe("unit environment hermeticity (DEF-27)", () => {
    it("covers every variable production source reads", () => {
        expect(readByProduction).toContain("VERCEL_ENV");
        expect(readByProduction).toContain("RESEND_API_KEY");
        expect(readByProduction.filter(name => name !== "NODE_ENV" && !isAmbientConfiguration(name))).toEqual([]);
    });

    it("would report a variable no rule covers (negative control)", () => {
        const added = variableRead(`const value = process.env.NEW_PROVIDER_KEY;`);
        expect(added.filter(name => !isAmbientConfiguration(name))).toEqual(["NEW_PROVIDER_KEY"]);
    });

    it("removes inherited application configuration and nothing else", () => {
        const environment: Record<string, string | undefined> = {
            PATH: "p", TEMP: "t", VITEST_RUN_ID: "r", NODE_ENV: "test", npm_config_cache: "c",
            IWORKHERE_TEST_SCRATCH_ROOT: "scratch",
            VERCEL: "1", VERCEL_ENV: "preview", CONTACT_TO_EMAIL: "a", RESEND_API_KEY: "k", CRON_SECRET: "s",
            NEXT_PUBLIC_ADSENSE_ENABLED: "true",
        };
        removeAmbientConfiguration(environment);
        expect(Object.keys(environment).sort()).toEqual(["IWORKHERE_TEST_SCRATCH_ROOT", "NODE_ENV", "PATH", "TEMP", "VITEST_RUN_ID", "npm_config_cache"]);
    });

    it("has already applied in this test process", () => {
        expect(Object.keys(process.env).filter(isAmbientConfiguration)).toEqual([]);
        expect(process.env.NODE_ENV).toBe("test");
        expect([...AMBIENT_PREFIX, ...AMBIENT_NAME].length).toBeGreaterThan(0);
    });
});

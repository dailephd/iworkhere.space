import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveProviderLane } from "../test/e2e/support/providerLane";
import { E2E_LANE, findLane, laneEnvironment, type E2eLane } from "./e2eLane";
import { WITNESS_FILE, withWitness, witnessed } from "./e2eTransition";

// Synthetic leftovers of another lane and of a hosting platform.
const parent = {
    PATH: "p", NODE_ENV: "development", VERCEL_ENV: "preview", VERCEL: "1", TINYADZ_MODE: "demo", E2E_TINYADZ_MODE: "coexist",
    E2E_ADS_ENABLED: "true", NEXT_PUBLIC_SUPPORT_ENABLED: "true", V050_ADS_BASE_URL: "https://elsewhere.invalid",
    OBSERVABILITY_DATABASE_URL: "postgres://synthetic", E2E_RUN_ID: "chosen-run",
};
const runtime = (lane: E2eLane) => laneEnvironment({}, { ...lane.build, ...lane.test });

describe("configured browser lanes", () => {
    it("replaces inherited configuration, keeps the caller's run identity and leaves the parent untouched", () => {
        const before = { ...parent };
        const environment = laneEnvironment(parent, findLane("support-only").build);
        expect(parent).toEqual(before);
        expect(environment.PATH).toBe("p");
        expect(environment.E2E_RUN_ID).toBe("chosen-run");
        for (const name of ["NODE_ENV", "VERCEL_ENV", "VERCEL", "TINYADZ_MODE", "E2E_TINYADZ_MODE", "E2E_ADS_ENABLED", "V050_ADS_BASE_URL", "OBSERVABILITY_DATABASE_URL"]) {
            expect(environment[name], name).toBeUndefined();
        }
        expect(environment).toMatchObject({ NEXT_PUBLIC_SUPPORT_ENABLED: "true", NEXT_PUBLIC_ADSENSE_ENABLED: "false", OBSERVABILITY_PERSISTENCE_ENABLED: "false" });
    });

    it.each(E2E_LANE.map(lane => [lane.name, lane] as const))("%s resolves to the provider lane it declares", (_name, lane) => {
        expect(resolveProviderLane(runtime(lane)).id).toBe(lane.providerLane);
        expect(runtime(lane).NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED).toBe("false");
        expect(runtime(lane).OBSERVABILITY_PERSISTENCE_ENABLED).toBe("false");
        expect(new Set(lane.spec).size).toBe(lane.spec.length);
    });

    it("covers every provider lane the test side defines except the default build", () => {
        expect([...new Set(E2E_LANE.map(lane => lane.providerLane))].sort()).toEqual(["adsense", "coexist", "preview", "support", "support-only", "tinyadz-demo"]);
    });

    it("detects a misconfigured provider lane (negative control)", () => {
        const coexist = findLane("coexist");
        expect(resolveProviderLane(laneEnvironment({}, coexist.build)).id).not.toBe(coexist.providerLane);
        expect(() => resolveProviderLane(laneEnvironment({}, { ...findLane("preview").build, E2E_ADS_ENABLED: "true" }))).toThrow("Inconsistent provider lane");
        expect(() => findLane("advertising")).toThrow("Unknown E2E lane");
    });
});

describe("transition witness", () => {
    it("has exactly one anchor in the current Calculator source", () => {
        expect(withWitness(readFileSync(WITNESS_FILE, "utf8"))).toContain('data-transition-witness="generation-b"');
        expect(() => withWitness("<div></div>")).toThrow("exactly once");
    });

    it("restores the source byte-identically even when the build fails", () => {
        const directory = mkdtempSync(path.join(tmpdir(), "witness-"));
        const file = path.join(directory, "component.tsx");
        try {
            writeFileSync(file, '<div className="space-y-4">\r\n</div>\r\n');
            const digest = () => createHash("sha256").update(readFileSync(file)).digest("hex");
            const original = digest();
            expect(() => witnessed(file, () => {
                expect(readFileSync(file, "utf8")).toContain("data-transition-witness");
                throw new Error("build failed");
            })).toThrow("build failed");
            expect(digest()).toBe(original);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });
});

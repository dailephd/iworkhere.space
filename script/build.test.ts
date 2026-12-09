import { describe, expect, it } from "vitest";
import { buildEnvironment, createOfflineGeneration } from "./build";

// v0.6.1 M4 (DEF-04): the canonical build entrypoint gives every build its own offline generation.
describe("offline generation creation", () => {
    it("creates 128-bit lowercase hexadecimal generations that never repeat", () => {
        const generationList = Array.from({ length: 200 }, () => createOfflineGeneration());
        for (const generation of generationList) expect(generation).toMatch(/^[0-9a-f]{32}$/);
        expect(new Set(generationList).size).toBe(generationList.length);
    });

    it("always replaces an inherited generation and keeps every other variable", () => {
        const base = { IWORKHERE_OFFLINE_GENERATION: "0123456789abcdef0123456789abcdef", NEXT_PUBLIC_ADSENSE_ENABLED: "false", PATH: "/bin" };
        const environment = buildEnvironment(base, "fedcba9876543210fedcba9876543210");
        expect(environment).toEqual({ IWORKHERE_OFFLINE_GENERATION: "fedcba9876543210fedcba9876543210", NEXT_PUBLIC_ADSENSE_ENABLED: "false", PATH: "/bin" });
        expect(base.IWORKHERE_OFFLINE_GENERATION).toBe("0123456789abcdef0123456789abcdef");
    });
});

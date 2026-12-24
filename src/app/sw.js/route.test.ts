import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, dynamic } from "./route";
import { buildWorkerSource } from "./workerSource";

// v0.6.1 M4 (DEF-04): /sw.js is the generation-specific worker of the running artifact.
const GENERATION = "0123456789abcdef0123456789abcdef";

afterEach(() => { vi.unstubAllEnvs(); });

describe("/sw.js route", () => {
    it("is rendered per request, never prerendered", () => {
        expect(dynamic).toBe("force-dynamic");
    });

    it("delivers the same JavaScript worker bytes for every request of one artifact, revalidated by every cache", async () => {
        vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", GENERATION);
        const response = [GET(), GET()];
        for (const item of response) {
            expect(item.status).toBe(200);
            expect(item.headers.get("content-type")).toBe("application/javascript; charset=utf-8");
            expect(item.headers.get("cache-control")).toBe("no-cache");
        }
        const body = await Promise.all(response.map(item => item.text()));
        expect(body[0]).toBe(body[1]);
        expect(body[0]).toBe(buildWorkerSource(GENERATION));
        expect(body[0]).toContain(`var GENERATION = "${GENERATION}";`);
    });

    it("delivers different bytes for a different artifact", async () => {
        vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", GENERATION);
        const first = await GET().text();
        vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", "fedcba9876543210fedcba9876543210");
        expect(await GET().text()).not.toBe(first);
    });

    it.each([["missing", undefined], ["malformed", "development"], ["uppercase", GENERATION.toUpperCase()]])("serves no worker for a %s generation", async (_label, value) => {
        if (value === undefined) vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", undefined as unknown as string);
        else vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", value);
        const response = GET();
        expect(response.status).toBe(404);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(await response.text()).not.toContain("GENERATION");
    });
});

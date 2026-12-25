import { afterEach, describe, expect, it, vi } from "vitest";
import {
    UUID_DEFAULT_COUNT,
    UUID_MAX_COUNT,
    generateUuids,
    type UuidResult,
} from "./uuidGenerator";

// Independent of the module's own pattern: lowercase hyphenated v4 with an 8, 9, a or b variant.
const CANONICAL_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function deterministicUuid(index: number): string {
    const tail = index.toString(16).padStart(12, "0");
    return `00000000-0000-4000-8000-${tail}`;
}

function sequenceProvider() {
    let next = 0;
    return () => deterministicUuid(next++);
}

function expectInvalidCount(result: UuidResult) {
    expect(result).toEqual({ ok: false, code: "invalid-count" });
    expect(Object.keys(result)).toEqual(["ok", "code"]);
}

function expectUnavailable(result: UuidResult) {
    expect(result).toEqual({ ok: false, code: "secure-random-unavailable" });
    expect(Object.keys(result)).toEqual(["ok", "code"]);
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("constants", () => {
    it("exposes the frozen limits", () => {
        expect(UUID_DEFAULT_COUNT).toBe(1);
        expect(UUID_MAX_COUNT).toBe(100);
    });
});

describe("injected provider", () => {
    it("returns exactly one identifier for count 1", () => {
        expect(generateUuids(1, sequenceProvider())).toEqual({ ok: true, value: [deterministicUuid(0)] });
    });

    it("returns exactly one hundred identifiers for count 100 in generation order", () => {
        const result = generateUuids(100, sequenceProvider());
        if (!result.ok) throw new Error("expected success");
        expect(result.value).toHaveLength(100);
        expect(result.value).toEqual(Array.from({ length: 100 }, (_, index) => deterministicUuid(index)));
        expect(new Set(result.value).size).toBe(100);
    });

    it("calls the provider exactly count times", () => {
        const provider = vi.fn(sequenceProvider());
        generateUuids(7, provider);
        expect(provider).toHaveBeenCalledTimes(7);
    });

    it.each([
        ["zero", 0],
        ["negative", -1],
        ["fractional", 1.5],
        ["NaN", Number.NaN],
        ["Infinity", Number.POSITIVE_INFINITY],
        ["negative Infinity", Number.NEGATIVE_INFINITY],
        ["over the limit", 101],
        ["far over the limit", 1_000_000],
        ["a numeric string", "5" as unknown as number],
        ["undefined", undefined as unknown as number],
    ])("rejects a %s count before generating anything", (_name, count) => {
        const provider = vi.fn(sequenceProvider());
        expectInvalidCount(generateUuids(count, provider));
        expect(provider).not.toHaveBeenCalled();
    });

    it("fails closed with no partial batch when the provider throws midway", () => {
        let calls = 0;
        const result = generateUuids(5, () => {
            calls += 1;
            if (calls === 3) throw new Error("provider secret detail");
            return deterministicUuid(calls);
        });
        expectUnavailable(result);
        expect(JSON.stringify(result)).not.toContain("provider secret detail");
    });

    it.each([
        ["an empty string", ""],
        ["uppercase hexadecimal", "00000000-0000-4000-8000-00000000000A"],
        ["a version 1 identifier", "00000000-0000-1000-8000-000000000000"],
        ["an invalid variant", "00000000-0000-4000-c000-000000000000"],
        ["missing hyphens", "00000000000040008000000000000000"],
        ["braces", "{00000000-0000-4000-8000-000000000000}"],
        ["trailing whitespace", "00000000-0000-4000-8000-000000000000 "],
        ["a non-string", 42 as unknown as string],
    ])("rejects %s from the provider without returning a partial batch", (_name, bad) => {
        let calls = 0;
        const result = generateUuids(3, () => {
            calls += 1;
            return calls === 2 ? bad : deterministicUuid(calls);
        });
        expectUnavailable(result);
    });
});

describe("real Web Crypto", () => {
    it("produces canonical lowercase v4 identifiers with the correct version and variant nibbles", () => {
        const result = generateUuids(UUID_MAX_COUNT);
        if (!result.ok) throw new Error("expected success");
        expect(result.value).toHaveLength(100);
        for (const identifier of result.value) {
            expect(identifier).toMatch(CANONICAL_V4);
            expect(identifier).toBe(identifier.toLowerCase());
            expect(identifier[14]).toBe("4");
            expect("89ab").toContain(identifier[19]);
        }
    });

    it("uses crypto.randomUUID and never Math.random", () => {
        const randomUuid = vi.spyOn(globalThis.crypto, "randomUUID");
        const random = vi.spyOn(Math, "random");
        expect(generateUuids(3).ok).toBe(true);
        expect(randomUuid).toHaveBeenCalledTimes(3);
        expect(random).not.toHaveBeenCalled();
    });
});

describe("fail-closed behavior", () => {
    it("fails when Web Crypto is missing", () => {
        const random = vi.spyOn(Math, "random");
        vi.stubGlobal("crypto", undefined);
        expectUnavailable(generateUuids(1));
        expect(random).not.toHaveBeenCalled();
    });

    it("fails when randomUUID is not a function", () => {
        vi.stubGlobal("crypto", {});
        expectUnavailable(generateUuids(2));
    });

    it("fails in an explicitly insecure context", () => {
        const randomUUID = vi.fn(() => deterministicUuid(0));
        vi.stubGlobal("crypto", { randomUUID });
        vi.stubGlobal("isSecureContext", false);
        expectUnavailable(generateUuids(1));
        expect(randomUUID).not.toHaveBeenCalled();
    });

    it("fails when the native function throws", () => {
        vi.stubGlobal("crypto", { randomUUID: () => { throw new Error("native failure"); } });
        expectUnavailable(generateUuids(1));
    });

    it("does not touch Web Crypto when the count is invalid", () => {
        const randomUUID = vi.fn();
        vi.stubGlobal("crypto", { randomUUID });
        expectInvalidCount(generateUuids(0));
        expect(randomUUID).not.toHaveBeenCalled();
    });
});

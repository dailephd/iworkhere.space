import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    HASH_MAX_INPUT_BYTES,
    hashText,
    type HashAlgorithm,
    type HashErrorCode,
    type HashResult,
} from "./hashText";

// Published FIPS 180 test vectors, written out literally rather than derived from the code under test.
const ABC: Record<HashAlgorithm, string> = {
    "SHA-256": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    "SHA-384": "cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7",
    "SHA-512": "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f",
};
const EMPTY: Record<HashAlgorithm, string> = {
    "SHA-256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "SHA-384": "38b060a751ac96384cd9327eb1b1e36a21fdb71114be07434c0cc7bf63f6e1da274edebfe76f65fbd51ad2f14898b95b",
    "SHA-512": "cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e",
};
const HEX_LENGTH: Record<HashAlgorithm, number> = { "SHA-256": 64, "SHA-384": 96, "SHA-512": 128 };
const ALGORITHMS: HashAlgorithm[] = ["SHA-256", "SHA-384", "SHA-512"];
const NODE_NAME: Record<HashAlgorithm, string> = { "SHA-256": "sha256", "SHA-384": "sha384", "SHA-512": "sha512" };

/** Independent reference: Node's own hash over explicit bytes. */
function referenceDigest(algorithm: HashAlgorithm, bytes: Uint8Array): string {
    return createHash(NODE_NAME[algorithm]).update(bytes).digest("hex");
}

function expectFailure(result: HashResult, code: HashErrorCode) {
    expect(result).toEqual({ ok: false, code });
    expect(Object.keys(result)).toEqual(["ok", "code"]);
}

function expectDigest(result: HashResult): string {
    if (!result.ok) throw new Error(`expected success, got ${result.code}`);
    return result.value;
}

function bufferOf(length: number, fill = 0xab): ArrayBuffer {
    return new Uint8Array(length).fill(fill).buffer;
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("constants", () => {
    it("exposes the frozen input limit", () => {
        expect(HASH_MAX_INPUT_BYTES).toBe(1_048_576);
    });
});

describe("known-answer digests", () => {
    it.each(ALGORITHMS)("hashes abc with %s", async algorithm => {
        expectDigest(await hashText("abc", algorithm));
        expect(await hashText("abc", algorithm)).toEqual({ ok: true, value: ABC[algorithm] });
    });

    it.each(ALGORITHMS)("hashes the empty string with %s as the empty byte string", async algorithm => {
        expect(await hashText("", algorithm)).toEqual({ ok: true, value: EMPTY[algorithm] });
    });

    it.each(ALGORITHMS)("matches an independent implementation for Unicode text with %s", async algorithm => {
        const text = "héllo wörld 😀 日本語";
        expect(expectDigest(await hashText(text, algorithm))).toBe(referenceDigest(algorithm, Buffer.from(text, "utf8")));
    });

    it("hashes an emoji as its four UTF-8 bytes", async () => {
        expect(expectDigest(await hashText("😀", "SHA-256")))
            .toBe(referenceDigest("SHA-256", Uint8Array.from([0xf0, 0x9f, 0x98, 0x80])));
    });

    it("keeps a leading byte-order mark as the three bytes EF BB BF", async () => {
        const withMark = expectDigest(await hashText("﻿abc", "SHA-256"));
        expect(withMark).toBe(referenceDigest("SHA-256", Uint8Array.from([0xef, 0xbb, 0xbf, 0x61, 0x62, 0x63])));
        expect(withMark).not.toBe(ABC["SHA-256"]);
    });

    it("distinguishes different text and is deterministic for equal text", async () => {
        const first = expectDigest(await hashText("alpha", "SHA-256"));
        expect(expectDigest(await hashText("alpha", "SHA-256"))).toBe(first);
        expect(expectDigest(await hashText("alpha ", "SHA-256"))).not.toBe(first);
    });

    it("produces different digests for different algorithms", async () => {
        const digests = await Promise.all(ALGORITHMS.map(async algorithm => expectDigest(await hashText("abc", algorithm))));
        expect(new Set(digests).size).toBe(3);
    });

    it.each(ALGORITHMS)("returns fixed-length lowercase hexadecimal for %s", async algorithm => {
        for (const text of ["", "a", "\u0000", "emoji 😀"]) {
            const digest = expectDigest(await hashText(text, algorithm));
            expect(digest).toHaveLength(HEX_LENGTH[algorithm]);
            expect(digest).toMatch(/^[0-9a-f]+$/);
        }
    });
});

describe("input validation", () => {
    it("accepts exactly 1 MiB of UTF-8 bytes", async () => {
        const text = "a".repeat(HASH_MAX_INPUT_BYTES);
        expect(expectDigest(await hashText(text, "SHA-256"))).toBe(referenceDigest("SHA-256", Buffer.from(text, "utf8")));
    });

    it("accepts exactly 1 MiB when it is made of multi-byte characters", async () => {
        const text = "é".repeat(HASH_MAX_INPUT_BYTES / 2);
        expect(Buffer.byteLength(text, "utf8")).toBe(HASH_MAX_INPUT_BYTES);
        expect(expectDigest(await hashText(text, "SHA-256"))).toBe(referenceDigest("SHA-256", Buffer.from(text, "utf8")));
    });

    it("rejects one byte over the limit without truncating", async () => {
        const digest = vi.fn();
        expectFailure(await hashText("a".repeat(HASH_MAX_INPUT_BYTES + 1), "SHA-256", digest), "input-too-large");
        expect(digest).not.toHaveBeenCalled();
    });

    it("rejects multi-byte input that is under the code-unit count but over the byte limit", async () => {
        const text = "é".repeat(HASH_MAX_INPUT_BYTES / 2 + 1);
        expect(text.length).toBeLessThan(HASH_MAX_INPUT_BYTES);
        expectFailure(await hashText(text, "SHA-256", vi.fn()), "input-too-large");
    });

    it.each([
        ["an isolated high surrogate", "a\uD83Db"],
        ["an isolated low surrogate", "a\uDE00b"],
        ["a trailing high surrogate", "abc\uD83D"],
        ["a reversed pair", "\uDE00\uD83D"],
        ["only a low surrogate", "\uDC00"],
    ])("rejects %s instead of replacing it", async (_name, text) => {
        const digest = vi.fn();
        expectFailure(await hashText(text, "SHA-256", digest), "invalid-unicode");
        expect(digest).not.toHaveBeenCalled();
    });

    it("accepts a valid surrogate pair", async () => {
        expect(expectDigest(await hashText("😀", "SHA-256"))).toBe(referenceDigest("SHA-256", Buffer.from("😀", "utf8")));
    });
});

describe("injected digest function", () => {
    it("receives the algorithm and the UTF-8 bytes", async () => {
        const digest = vi.fn(async () => bufferOf(32));
        await hashText("é", "SHA-256", digest);
        expect(digest).toHaveBeenCalledTimes(1);
        const [algorithm, bytes] = digest.mock.calls[0] as unknown as [HashAlgorithm, Uint8Array];
        expect(algorithm).toBe("SHA-256");
        expect([...bytes]).toEqual([0xc3, 0xa9]);
    });

    it("formats the returned bytes as zero-padded lowercase hexadecimal", async () => {
        const bytes = Uint8Array.from({ length: 32 }, (_, index) => index * 8);
        const result = await hashText("x", "SHA-256", async () => bytes.buffer);
        expect(result).toEqual({ ok: true, value: Buffer.from(bytes).toString("hex") });
        expect(expectDigest(result).startsWith("0008101820")).toBe(true);
    });

    it.each([
        ["SHA-256", 32],
        ["SHA-384", 48],
        ["SHA-512", 64],
    ] as const)("rejects a wrong-length buffer for %s", async (algorithm, length) => {
        expectFailure(await hashText("x", algorithm, async () => bufferOf(length - 1)), "digest-failed");
        expectFailure(await hashText("x", algorithm, async () => bufferOf(length + 1)), "digest-failed");
        expectFailure(await hashText("x", algorithm, async () => bufferOf(0)), "digest-failed");
    });

    it.each([
        ["undefined", undefined],
        ["null", null],
        ["a string", "00".repeat(32)],
        ["a plain array", Array.from({ length: 32 }, () => 0)],
        ["an object with a byteLength", { byteLength: 32 }],
    ])("rejects %s as a digest result", async (_name, value) => {
        expectFailure(await hashText("x", "SHA-256", async () => value as unknown as ArrayBuffer), "digest-failed");
    });

    it("maps a rejected promise to digest-failed without exposing its message", async () => {
        const result = await hashText("x", "SHA-256", () => Promise.reject(new Error("internal secret detail")));
        expectFailure(result, "digest-failed");
        expect(JSON.stringify(result)).not.toContain("internal secret detail");
    });

    it("maps a synchronous throw to digest-failed", async () => {
        expectFailure(await hashText("x", "SHA-256", () => { throw new Error("boom"); }), "digest-failed");
    });

    it("rejects an unsupported algorithm value", async () => {
        const digest = vi.fn();
        expectFailure(await hashText("x", "MD5" as unknown as HashAlgorithm, digest), "digest-failed");
        expect(digest).not.toHaveBeenCalled();
    });
});

describe("native Web Crypto", () => {
    it("uses crypto.subtle.digest", async () => {
        const spy = vi.spyOn(globalThis.crypto.subtle, "digest");
        await hashText("abc", "SHA-512");
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy.mock.calls[0][0]).toBe("SHA-512");
    });

    it("reports crypto-unavailable when Web Crypto is missing", async () => {
        vi.stubGlobal("crypto", undefined);
        expectFailure(await hashText("abc", "SHA-256"), "crypto-unavailable");
    });

    it("reports crypto-unavailable when crypto.subtle is missing", async () => {
        vi.stubGlobal("crypto", {});
        expectFailure(await hashText("abc", "SHA-256"), "crypto-unavailable");
    });

    it("reports crypto-unavailable in an explicitly insecure context", async () => {
        const digest = vi.fn();
        vi.stubGlobal("crypto", { subtle: { digest } });
        vi.stubGlobal("isSecureContext", false);
        expectFailure(await hashText("abc", "SHA-256"), "crypto-unavailable");
        expect(digest).not.toHaveBeenCalled();
    });

    it("maps a rejecting native digest to digest-failed", async () => {
        vi.stubGlobal("crypto", { subtle: { digest: () => Promise.reject(new Error("native secret detail")) } });
        const result = await hashText("abc", "SHA-256");
        expectFailure(result, "digest-failed");
        expect(JSON.stringify(result)).not.toContain("native secret detail");
    });

    it("reports input errors before crypto availability", async () => {
        vi.stubGlobal("crypto", undefined);
        expectFailure(await hashText("\uD800", "SHA-256"), "invalid-unicode");
    });
});

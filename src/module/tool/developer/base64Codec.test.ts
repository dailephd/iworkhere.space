import { describe, expect, it } from "vitest";
import {
    BASE64_MAX_ENCODED_CHARS,
    BASE64_MAX_RAW_BYTES,
    decodeBase64UrlUtf8,
    decodeBase64Utf8,
    encodeBase64Utf8,
    type Base64Alphabet,
    type Base64ErrorCode,
} from "./base64Codec";

function expectValue(result: ReturnType<typeof encodeBase64Utf8>, value: string) {
    expect(result).toEqual({ ok: true, value });
}

function expectFailure(result: ReturnType<typeof encodeBase64Utf8>, code: Base64ErrorCode) {
    expect(result).toEqual({ ok: false, code });
    // A failure carries no partial output.
    expect(Object.keys(result)).toEqual(["ok", "code"]);
}

describe("limits", () => {
    it("exposes the frozen limits", () => {
        expect(BASE64_MAX_RAW_BYTES).toBe(1_048_576);
        expect(BASE64_MAX_ENCODED_CHARS).toBe(1_398_104);
    });
});

describe("encodeBase64Utf8", () => {
    it("encodes the empty string as empty in both alphabets", () => {
        expectValue(encodeBase64Utf8("", "standard"), "");
        expectValue(encodeBase64Utf8("", "url"), "");
    });

    it.each([
        ["f", "Zg=="],
        ["fo", "Zm8="],
        ["foo", "Zm9v"],
        ["foob", "Zm9vYg=="],
        ["fooba", "Zm9vYmE="],
        ["foobar", "Zm9vYmFy"],
    ])("matches RFC 4648 vector %j", (text, expected) => {
        expectValue(encodeBase64Utf8(text, "standard"), expected);
        expectValue(encodeBase64Utf8(text, "url"), expected.replace(/=+$/, ""));
    });

    it("encodes accented characters as UTF-8", () => {
        expectValue(encodeBase64Utf8("é", "standard"), "w6k=");
        expectValue(encodeBase64Utf8("é", "url"), "w6k");
    });

    it("encodes supplementary characters as UTF-8", () => {
        expectValue(encodeBase64Utf8("😀", "standard"), "8J+YgA==");
        expectValue(encodeBase64Utf8("😀", "url"), "8J-YgA");
    });

    it("uses + and / for Standard and - and _ for URL output", () => {
        expectValue(encodeBase64Utf8("?>>", "standard"), "Pz4+");
        expectValue(encodeBase64Utf8("?>>", "url"), "Pz4-");
        expectValue(encodeBase64Utf8("???", "standard"), "Pz8/");
        expectValue(encodeBase64Utf8("???", "url"), "Pz8_");
    });

    it("keeps canonical padding for Standard and none for URL", () => {
        expect(encodeBase64Utf8("f", "standard")).toEqual({ ok: true, value: "Zg==" });
        expect(encodeBase64Utf8("f", "url")).toEqual({ ok: true, value: "Zg" });
    });

    it("is deterministic", () => {
        expect(encodeBase64Utf8("héllo 😀", "url")).toEqual(encodeBase64Utf8("héllo 😀", "url"));
    });

    it.each(["\uD800", "\uDC00", "a\uD83D", "\uDE00b", "\uDC00\uD800"])(
        "rejects unpaired surrogate %j without replacement",
        (text) => {
            expectFailure(encodeBase64Utf8(text, "standard"), "invalid-unicode");
            expectFailure(encodeBase64Utf8(text, "url"), "invalid-unicode");
        }
    );

    it("accepts exactly 1 MiB of UTF-8", () => {
        const result = encodeBase64Utf8("a".repeat(BASE64_MAX_RAW_BYTES), "standard");
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.value.length).toBe(BASE64_MAX_ENCODED_CHARS);
        }
    });

    it("rejects one byte beyond 1 MiB", () => {
        expectFailure(encodeBase64Utf8("a".repeat(BASE64_MAX_RAW_BYTES + 1), "standard"), "input-too-large");
    });

    it("measures the limit in UTF-8 bytes, not UTF-16 units", () => {
        // 524,288 two-byte characters are exactly 1 MiB; one more exceeds it.
        expect(encodeBase64Utf8("é".repeat(524_288), "url").ok).toBe(true);
        expectFailure(encodeBase64Utf8("é".repeat(524_289), "url"), "input-too-large");
    });
});

describe("decodeBase64Utf8", () => {
    it("decodes the empty string", () => {
        expectValue(decodeBase64Utf8("", "standard"), "");
        expectValue(decodeBase64Utf8("", "url"), "");
    });

    it.each([
        ["Zg==", "f"],
        ["Zm8=", "fo"],
        ["Zm9v", "foo"],
        ["Zm9vYmFy", "foobar"],
    ])("decodes Standard RFC vector %s", (encoded, text) => {
        expectValue(decodeBase64Utf8(encoded, "standard"), text);
    });

    it("decodes unpadded URL vectors", () => {
        expectValue(decodeBase64Utf8("Zg", "url"), "f");
        expectValue(decodeBase64Utf8("Zm8", "url"), "fo");
        expectValue(decodeBase64Utf8("w6k", "url"), "é");
        expectValue(decodeBase64Utf8("8J-YgA", "url"), "😀");
    });

    it("decodes the alphabet-specific characters", () => {
        expectValue(decodeBase64Utf8("Pz4+", "standard"), "?>>");
        expectValue(decodeBase64Utf8("Pz8/", "standard"), "???");
        expectValue(decodeBase64Utf8("Pz4-", "url"), "?>>");
        expectValue(decodeBase64Utf8("Pz8_", "url"), "???");
    });

    it.each<[string, Base64Alphabet]>([
        ["plain ascii", "standard"],
        ["héllo wörld", "url"],
        ["emoji 😀🎉 and 漢字", "standard"],
        ["?>>???", "url"],
    ])("round-trips %j", (text, alphabet) => {
        const encoded = encodeBase64Utf8(text, alphabet);
        expect(encoded.ok).toBe(true);
        if (encoded.ok) {
            expectValue(decodeBase64Utf8(encoded.value, alphabet), text);
        }
    });

    it.each(["Zg", "Zm8", "Zg=", "Zm9vYg"])("rejects Standard input missing padding: %s", (encoded) => {
        expectFailure(decodeBase64Utf8(encoded, "standard"), "invalid-base64");
    });

    it.each(["Zg==", "Zm8=", "w6k="])("rejects padding in URL mode: %s", (encoded) => {
        expectFailure(decodeBase64Utf8(encoded, "url"), "invalid-base64");
    });

    it("rejects mixed or wrong-alphabet characters", () => {
        expectFailure(decodeBase64Utf8("Pz4-", "standard"), "invalid-base64");
        expectFailure(decodeBase64Utf8("Pz8_", "standard"), "invalid-base64");
        expectFailure(decodeBase64Utf8("Pz4+", "url"), "invalid-base64");
        expectFailure(decodeBase64Utf8("Pz8/", "url"), "invalid-base64");
        expectFailure(decodeBase64Utf8("Pz4+Pz8_", "standard"), "invalid-base64");
    });

    it.each(["Zg=!", "Z*==", "Zm9v!", "é", "Zm9v\u0000"])("rejects invalid character in %j", (encoded) => {
        expectFailure(decodeBase64Utf8(encoded, "standard"), "invalid-base64");
        expectFailure(decodeBase64Utf8(encoded, "url"), "invalid-base64");
    });

    it.each([" Zm9v", "Zm9v ", "Zm 9v", "Zm9v\n", "Zm9\r\nv", "Zm\t9v", "Zg ==", " Zm9v"])(
        "rejects whitespace in %j",
        (encoded) => {
            expectFailure(decodeBase64Utf8(encoded, "standard"), "invalid-base64");
            expectFailure(decodeBase64Utf8(encoded, "url"), "invalid-base64");
        }
    );

    it.each(["=", "==", "A===", "====", "Z=g=", "=Zg=", "Zg==Zg==", "Zm9vY"])(
        "rejects invalid padding or length in Standard: %s",
        (encoded) => {
            expectFailure(decodeBase64Utf8(encoded, "standard"), "invalid-base64");
        }
    );

    it.each(["Z", "Zm9vY", "Zm9vYmFyZ"])("rejects invalid URL length %s", (encoded) => {
        expectFailure(decodeBase64Utf8(encoded, "url"), "invalid-base64");
    });

    it("rejects noncanonical trailing bits instead of repairing them", () => {
        expectFailure(decodeBase64Utf8("Zh==", "standard"), "invalid-base64");
        expectFailure(decodeBase64Utf8("Zm9=", "standard"), "invalid-base64");
        expectFailure(decodeBase64Utf8("Zh", "url"), "invalid-base64");
        expectFailure(decodeBase64Utf8("Zm9", "url"), "invalid-base64");
        // The canonical forms still decode.
        expectValue(decodeBase64Utf8("Zg==", "standard"), "f");
        expectValue(decodeBase64Utf8("Zm8=", "standard"), "fo");
    });

    it("rejects bytes that are not valid UTF-8 without replacement characters", () => {
        // 0xFF, overlong C0 80, truncated two-byte lead 0xC3, lone continuation 0x80, encoded surrogate ED A0 80.
        for (const encoded of ["/w==", "wIA=", "ww==", "gA==", "7aCA"]) {
            expectFailure(decodeBase64Utf8(encoded, "standard"), "invalid-utf8");
        }
        expectFailure(decodeBase64Utf8("_w", "url"), "invalid-utf8");
    });

    it("accepts a decoded payload of exactly 1 MiB", () => {
        const text = "a".repeat(BASE64_MAX_RAW_BYTES);
        const encoded = encodeBase64Utf8(text, "standard");
        expect(encoded.ok).toBe(true);
        if (encoded.ok) {
            expect(encoded.value.length).toBe(BASE64_MAX_ENCODED_CHARS);
            const decoded = decodeBase64Utf8(encoded.value, "standard");
            expect(decoded.ok && decoded.value === text).toBe(true);
        }
    });

    it("rejects encoded input above the character limit", () => {
        expectFailure(decodeBase64Utf8("A".repeat(BASE64_MAX_ENCODED_CHARS + 1), "standard"), "input-too-large");
        expectFailure(decodeBase64Utf8("A".repeat(BASE64_MAX_ENCODED_CHARS + 1), "url"), "input-too-large");
    });

    it("rejects an unpadded URL payload that decodes to more than 1 MiB within the character limit", () => {
        // 1,398,103 characters is below the limit but decodes to 1,048,577 bytes.
        expectFailure(decodeBase64Utf8("A".repeat(1_398_103), "url"), "input-too-large");
    });
});

describe("decodeBase64UrlUtf8", () => {
    it("decodes unpadded Base64URL within the bound", () => {
        expectValue(decodeBase64UrlUtf8("Zm9vYmFy", 100), "foobar");
        expectValue(decodeBase64UrlUtf8("", 0), "");
        expectValue(decodeBase64UrlUtf8("8J-YgA", 4), "😀");
    });

    it("accepts a payload exactly at the decoded-byte bound", () => {
        expectValue(decodeBase64UrlUtf8("Zm9vYmFy", 6), "foobar");
        expectValue(decodeBase64UrlUtf8("Zm8", 2), "fo");
    });

    it("rejects a payload one byte over a smaller bound", () => {
        expectFailure(decodeBase64UrlUtf8("Zm9vYmFy", 5), "input-too-large");
        expectFailure(decodeBase64UrlUtf8("Zm8", 1), "input-too-large");
        expectFailure(decodeBase64UrlUtf8("Zm9vYmFy", 4), "input-too-large");
    });

    it("applies the bound before treating the payload as valid text", () => {
        expectFailure(decodeBase64UrlUtf8("Zm9vYmFy", 0), "input-too-large");
    });

    it("treats an unusable bound as admitting nothing", () => {
        expectFailure(decodeBase64UrlUtf8("Zg", -1), "input-too-large");
        expectFailure(decodeBase64UrlUtf8("Zg", 1.5), "input-too-large");
        expectFailure(decodeBase64UrlUtf8("Zg", Number.NaN), "input-too-large");
    });

    it("never exceeds the global raw limit even with a larger bound", () => {
        expectFailure(
            decodeBase64UrlUtf8("A".repeat(1_398_103), Number.MAX_SAFE_INTEGER),
            "input-too-large"
        );
    });

    it("keeps the URL alphabet and canonical rules", () => {
        expectFailure(decodeBase64UrlUtf8("Zg==", 10), "invalid-base64");
        expectFailure(decodeBase64UrlUtf8("Pz4+", 10), "invalid-base64");
        expectFailure(decodeBase64UrlUtf8("Zh", 10), "invalid-base64");
        expectFailure(decodeBase64UrlUtf8("Zm9vY", 10), "invalid-base64");
        expectFailure(decodeBase64UrlUtf8(" Zg", 10), "invalid-base64");
        expectFailure(decodeBase64UrlUtf8("_w", 10), "invalid-utf8");
    });
});

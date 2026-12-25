import { describe, expect, it } from "vitest";
import { encodeBase64Utf8 } from "./base64Codec";
import {
    JWT_MAX_PART_BYTES,
    JWT_MAX_TOKEN_CHARS,
    decodeJwt,
    type JwtDecodeResult,
    type JwtErrorCode,
} from "./jwtDecode";

// Frozen literal fixture (independent of the encoder helper below).
const HEADER_SEGMENT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"; // {"alg":"HS256","typ":"JWT"}
const PAYLOAD_SEGMENT = "eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ";
const SIGNATURE_SEGMENT = "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
const FROZEN_TOKEN = `${HEADER_SEGMENT}.${PAYLOAD_SEGMENT}.${SIGNATURE_SEGMENT}`;
const EMPTY_OBJECT_SEGMENT = "e30"; // {}

const BACKSLASH = String.fromCharCode(92);
const BOM = String.fromCharCode(0xfeff);

function segment(text: string): string {
    const encoded = encodeBase64Utf8(text, "url");
    if (!encoded.ok) throw new Error("fixture encoding failed");
    return encoded.value;
}

function token(header: string, payload: string, signature = "sig"): string {
    return `${segment(header)}.${segment(payload)}.${signature}`;
}

function expectFailure(result: JwtDecodeResult, code: JwtErrorCode) {
    expect(result).toEqual({ ok: false, code });
    // A failure carries no partial decoded content.
    expect(Object.keys(result)).toEqual(["ok", "code"]);
}

function expectSuccess(result: JwtDecodeResult) {
    if (!result.ok) throw new Error(`expected success, got ${result.code}`);
    return result.value;
}

describe("limits", () => {
    it("exposes the frozen limits", () => {
        expect(JWT_MAX_TOKEN_CHARS).toBe(65_536);
        expect(JWT_MAX_PART_BYTES).toBe(32_768);
    });
});

describe("successful decoding", () => {
    it("decodes the frozen literal three-segment token with pretty-printed JSON", () => {
        expect(decodeJwt(FROZEN_TOKEN)).toEqual({
            ok: true,
            value: {
                headerJson: '{\n  "alg": "HS256",\n  "typ": "JWT"\n}',
                payloadJson: '{\n  "sub": "1234567890",\n  "name": "John Doe",\n  "iat": 1516239022\n}',
                hasSignature: true,
                verification: "not-verified",
            },
        });
    });

    it("accepts an empty signature segment and reports no signature", () => {
        const value = expectSuccess(decodeJwt(`${HEADER_SEGMENT}.${PAYLOAD_SEGMENT}.`));
        expect(value.hasSignature).toBe(false);
        expect(value.verification).toBe("not-verified");
    });

    it("treats a nonempty signature as opaque and does not validate it", () => {
        const value = expectSuccess(decodeJwt(`${HEADER_SEGMENT}.${PAYLOAD_SEGMENT}.!!not~base64!!`));
        expect(value.hasSignature).toBe(true);
    });

    it("decodes empty header and payload objects", () => {
        const value = expectSuccess(decodeJwt(`${EMPTY_OBJECT_SEGMENT}.${EMPTY_OBJECT_SEGMENT}.`));
        expect(value.headerJson).toBe("{}");
        expect(value.payloadJson).toBe("{}");
    });

    it("keeps alg none decodable but never verified", () => {
        const value = expectSuccess(decodeJwt(token('{"alg":"none"}', '{"sub":"a"}', "")));
        expect(value.headerJson).toBe('{\n  "alg": "none"\n}');
        expect(value.hasSignature).toBe(false);
        expect(value.verification).toBe("not-verified");
    });

    it("always reports not-verified", () => {
        for (const candidate of [FROZEN_TOKEN, token("{}", "{}", ""), token('{"exp":1}', '{"exp":1}')]) {
            expect(expectSuccess(decodeJwt(candidate)).verification).toBe("not-verified");
        }
    });

    it("exposes only the four frozen fields and never the signature", () => {
        const value = expectSuccess(decodeJwt(FROZEN_TOKEN));
        expect(Object.keys(value).sort()).toEqual(["hasSignature", "headerJson", "payloadJson", "verification"]);
        expect(JSON.stringify(value)).not.toContain(SIGNATURE_SEGMENT);
        expect(JSON.stringify(value)).not.toContain(FROZEN_TOKEN);
    });

    it("is deterministic for identical input", () => {
        expect(decodeJwt(FROZEN_TOKEN)).toEqual(decodeJwt(FROZEN_TOKEN));
        expect(decodeJwt("a.b.c")).toEqual(decodeJwt("a.b.c"));
    });
});

describe("token-preserving JSON", () => {
    it("preserves duplicate member names and member order", () => {
        const value = expectSuccess(decodeJwt(token('{"z":1,"a":2,"z":3}', '{"b":1,"b":2}')));
        expect(value.headerJson).toBe('{\n  "z": 1,\n  "a": 2,\n  "z": 3\n}');
        expect(value.payloadJson).toBe('{\n  "b": 1,\n  "b": 2\n}');
    });

    it("preserves huge integer lexemes exactly", () => {
        const value = expectSuccess(decodeJwt(token("{}", '{"id":12345678901234567890123456789}')));
        expect(value.payloadJson).toBe('{\n  "id": 12345678901234567890123456789\n}');
    });

    it("preserves scientific-notation and trailing-zero lexemes", () => {
        const value = expectSuccess(decodeJwt(token("{}", '{"a":1.50E+10,"b":-0.0,"c":2e-3}')));
        expect(value.payloadJson).toBe('{\n  "a": 1.50E+10,\n  "b": -0.0,\n  "c": 2e-3\n}');
    });

    it("preserves JSON string escape semantics", () => {
        const escaped = `{"a":"${BACKSLASH}u00e9${BACKSLASH}n${BACKSLASH}/"}`;
        const value = expectSuccess(decodeJwt(token("{}", escaped)));
        expect(value.payloadJson).toBe(`{\n  "a": "${BACKSLASH}u00e9${BACKSLASH}n${BACKSLASH}/"\n}`);
    });

    it("preserves non-ASCII text in strings", () => {
        const value = expectSuccess(decodeJwt(token("{}", '{"name":"é😀"}')));
        expect(value.payloadJson).toBe('{\n  "name": "é😀"\n}');
    });

    it("pretty-prints nested structures", () => {
        const value = expectSuccess(decodeJwt(token("{}", '{"a":{"b":[1,2]},"c":[]}')));
        expect(value.payloadJson).toBe('{\n  "a": {\n    "b": [\n      1,\n      2\n    ]\n  },\n  "c": []\n}');
    });
});

describe("structure", () => {
    it("rejects a missing segment", () => {
        expectFailure(decodeJwt(`${HEADER_SEGMENT}.${PAYLOAD_SEGMENT}`), "invalid-structure");
        expectFailure(decodeJwt(HEADER_SEGMENT), "invalid-structure");
        expectFailure(decodeJwt(""), "invalid-structure");
    });

    it("rejects an extra segment", () => {
        expectFailure(decodeJwt(`${FROZEN_TOKEN}.extra`), "invalid-structure");
    });

    it("rejects a six-segment token as structure, not as JWE", () => {
        expectFailure(decodeJwt("a.b.c.d.e.f"), "invalid-structure");
    });

    it("rejects a five-segment JWE", () => {
        expectFailure(decodeJwt("a.b.c.d.e"), "encrypted-token-unsupported");
        expectFailure(decodeJwt("...."), "encrypted-token-unsupported");
    });

    it("rejects an empty header", () => {
        expectFailure(decodeJwt(`.${PAYLOAD_SEGMENT}.${SIGNATURE_SEGMENT}`), "invalid-structure");
    });

    it("rejects an empty payload", () => {
        expectFailure(decodeJwt(`${HEADER_SEGMENT}..${SIGNATURE_SEGMENT}`), "invalid-structure");
    });

    it.each([
        ["leading space", ` ${FROZEN_TOKEN}`],
        ["trailing space", `${FROZEN_TOKEN} `],
        ["trailing newline", `${FROZEN_TOKEN}\n`],
        ["embedded space", `${HEADER_SEGMENT}. ${PAYLOAD_SEGMENT}.${SIGNATURE_SEGMENT}`],
        ["embedded line break", `${HEADER_SEGMENT}.${PAYLOAD_SEGMENT}\r\n.${SIGNATURE_SEGMENT}`],
        ["whitespace inside the signature", `${HEADER_SEGMENT}.${PAYLOAD_SEGMENT}.abc def`],
        ["tab", `${HEADER_SEGMENT}.\t${PAYLOAD_SEGMENT}.${SIGNATURE_SEGMENT}`],
    ])("rejects %s without trimming", (_name, input) => {
        expectFailure(decodeJwt(input), "invalid-structure");
    });

    it("rejects a Bearer prefix", () => {
        expectFailure(decodeJwt(`Bearer ${FROZEN_TOKEN}`), "invalid-structure");
    });
});

describe("Base64URL and UTF-8 errors", () => {
    it.each([
        ["standard-alphabet character", `Pz4+.${EMPTY_OBJECT_SEGMENT}.`],
        ["illegal character", `!!!.${EMPTY_OBJECT_SEGMENT}.`],
        ["padding", `e30=.${EMPTY_OBJECT_SEGMENT}.`],
        ["non-canonical trailing bits", `e31.${EMPTY_OBJECT_SEGMENT}.`],
        ["impossible length", `e30e0.${EMPTY_OBJECT_SEGMENT}.`],
    ])("rejects %s in the header", (_name, input) => {
        expectFailure(decodeJwt(input), "invalid-base64url");
    });

    it("rejects invalid Base64URL in the payload", () => {
        expectFailure(decodeJwt(`${EMPTY_OBJECT_SEGMENT}.e31.`), "invalid-base64url");
    });

    it("rejects invalid UTF-8 in the header and payload", () => {
        expectFailure(decodeJwt(`_w.${EMPTY_OBJECT_SEGMENT}.`), "invalid-utf8");
        expectFailure(decodeJwt(`${EMPTY_OBJECT_SEGMENT}._w.`), "invalid-utf8");
    });
});

describe("JSON errors", () => {
    it("rejects an invalid JSON header", () => {
        expectFailure(decodeJwt(token("{", "{}")), "invalid-json");
        expectFailure(decodeJwt(token('{"a":1,}', "{}")), "invalid-json");
        expectFailure(decodeJwt(token("{a:1}", "{}")), "invalid-json");
    });

    it("rejects an invalid JSON payload", () => {
        expectFailure(decodeJwt(token("{}", '{"a":1,}')), "invalid-json");
        expectFailure(decodeJwt(token("{}", "not json")), "invalid-json");
    });

    it("rejects whitespace-only decoded text as invalid JSON", () => {
        expectFailure(decodeJwt(token(" ", "{}")), "invalid-json");
    });

    it.each([
        ["array", "[]", "W10"],
        ["null", "null", "bnVsbA"],
        ["boolean", "true", "dHJ1ZQ"],
        ["number", "123", "MTIz"],
        ["string", '"example"', "ImV4YW1wbGUi"],
    ])("rejects a valid JSON %s as non-object", (_name, text, literalSegment) => {
        expect(segment(text)).toBe(literalSegment);
        expectFailure(decodeJwt(`${literalSegment}.${EMPTY_OBJECT_SEGMENT}.`), "non-object-json");
        expectFailure(decodeJwt(`${EMPTY_OBJECT_SEGMENT}.${literalSegment}.`), "non-object-json");
    });

    it("reports invalid JSON before non-object shape", () => {
        expectFailure(decodeJwt(token("[1,]", "{}")), "invalid-json");
    });

    it("does not discard a decoded leading BOM", () => {
        // 77u_ is the Base64URL form of EF BB BF.
        expect(segment(`${BOM}{}`)).toBe("77u_e30");
        expectFailure(decodeJwt(`77u_e30.${EMPTY_OBJECT_SEGMENT}.`), "invalid-json");
        expectFailure(decodeJwt(`${EMPTY_OBJECT_SEGMENT}.77u_e30.`), "invalid-json");
    });

    it("reports the header error before the payload error", () => {
        expectFailure(decodeJwt(`_w.!!!.`), "invalid-utf8");
        expectFailure(decodeJwt(`${segment("{")}.${segment("[]")}.`), "invalid-json");
    });
});

describe("size limits", () => {
    const tokenOfLength = (headerText: string, length: number): string => {
        const prefix = `${segment(headerText)}.${EMPTY_OBJECT_SEGMENT}.`;
        return prefix + "A".repeat(length - prefix.length);
    };

    it("accepts a token exactly at the character limit", () => {
        const input = tokenOfLength('{"alg":"none"}', JWT_MAX_TOKEN_CHARS);
        expect(input).toHaveLength(JWT_MAX_TOKEN_CHARS);
        const value = expectSuccess(decodeJwt(input));
        expect(value.headerJson).toBe('{\n  "alg": "none"\n}');
        expect(value.hasSignature).toBe(true);
    });

    it("rejects a token one character over the limit", () => {
        const input = tokenOfLength('{"alg":"none"}', JWT_MAX_TOKEN_CHARS + 1);
        expectFailure(decodeJwt(input), "token-too-large");
    });

    it("checks size before structure", () => {
        expectFailure(decodeJwt("a".repeat(JWT_MAX_TOKEN_CHARS + 1)), "token-too-large");
        expectFailure(decodeJwt(`${"a.".repeat(4)}${"b".repeat(JWT_MAX_TOKEN_CHARS)}`), "token-too-large");
    });

    it("accepts and rejects an opaque signature exactly at the whole-token boundary", () => {
        const prefix = `${EMPTY_OBJECT_SEGMENT}.${EMPTY_OBJECT_SEGMENT}.`;
        const atLimit = prefix + "A".repeat(JWT_MAX_TOKEN_CHARS - prefix.length);
        const overLimit = `${atLimit}A`;
        expect(atLimit).toHaveLength(JWT_MAX_TOKEN_CHARS);
        expect(overLimit).toHaveLength(JWT_MAX_TOKEN_CHARS + 1);
        expect(atLimit.split(".")).toHaveLength(3);
        const value = expectSuccess(decodeJwt(atLimit));
        expect(value.headerJson).toBe("{}");
        expect(value.payloadJson).toBe("{}");
        expect(value.hasSignature).toBe(true);
        expectFailure(decodeJwt(overLimit), "token-too-large");
    });
});

describe("per-part size limit", () => {
    // `{"a":"` + filler + `"}` is a valid JSON object of exactly `bytes` UTF-8 bytes.
    const objectOfBytes = (bytes: number): string => `{"a":"${"x".repeat(bytes - 8)}"}`;
    const headerToken = (bytes: number): string => `${segment(objectOfBytes(bytes))}.${EMPTY_OBJECT_SEGMENT}.`;
    const payloadToken = (bytes: number): string => `${EMPTY_OBJECT_SEGMENT}.${segment(objectOfBytes(bytes))}.`;

    it("fits a maximum-size part inside the whole-token limit", () => {
        expect(headerToken(JWT_MAX_PART_BYTES + 1).length).toBeLessThan(JWT_MAX_TOKEN_CHARS);
        expect(payloadToken(JWT_MAX_PART_BYTES + 1).length).toBeLessThan(JWT_MAX_TOKEN_CHARS);
    });

    it("decodes a header of exactly the limit without truncation", () => {
        const input = headerToken(JWT_MAX_PART_BYTES);
        expect(input.length).toBeLessThan(JWT_MAX_TOKEN_CHARS);
        const value = expectSuccess(decodeJwt(input));
        expect(value.headerJson).toBe(`{\n  "a": "${"x".repeat(JWT_MAX_PART_BYTES - 8)}"\n}`);
        expect(value.payloadJson).toBe("{}");
    });

    it("rejects a header one byte over the limit as part-too-large", () => {
        const input = headerToken(JWT_MAX_PART_BYTES + 1);
        expect(input.length).toBeLessThan(JWT_MAX_TOKEN_CHARS);
        expectFailure(decodeJwt(input), "part-too-large");
    });

    it("decodes a payload of exactly the limit without truncation", () => {
        const input = payloadToken(JWT_MAX_PART_BYTES);
        expect(input.length).toBeLessThan(JWT_MAX_TOKEN_CHARS);
        const value = expectSuccess(decodeJwt(input));
        expect(value.payloadJson).toBe(`{\n  "a": "${"x".repeat(JWT_MAX_PART_BYTES - 8)}"\n}`);
        expect(value.headerJson).toBe("{}");
    });

    it("rejects a payload one byte over the limit as part-too-large", () => {
        const input = payloadToken(JWT_MAX_PART_BYTES + 1);
        expect(input.length).toBeLessThan(JWT_MAX_TOKEN_CHARS);
        expectFailure(decodeJwt(input), "part-too-large");
    });

    it("reports the token-length error before the per-part error", () => {
        const oversize = segment(objectOfBytes(JWT_MAX_PART_BYTES + 1));
        const input = `${oversize}.${oversize}.`;
        expect(input.length).toBeGreaterThan(JWT_MAX_TOKEN_CHARS);
        expectFailure(decodeJwt(input), "token-too-large");
    });

    it("reports the structure error before the per-part error", () => {
        const oversize = segment(objectOfBytes(JWT_MAX_PART_BYTES + 1));
        expectFailure(decodeJwt(`${oversize}.${EMPTY_OBJECT_SEGMENT}`), "invalid-structure");
        expectFailure(decodeJwt(`${oversize}.${EMPTY_OBJECT_SEGMENT}.a.b.c`), "encrypted-token-unsupported");
    });

    it("does not count the signature as decoded part data", () => {
        const prefix = `${EMPTY_OBJECT_SEGMENT}.${EMPTY_OBJECT_SEGMENT}.`;
        const input = prefix + "A".repeat(JWT_MAX_TOKEN_CHARS - prefix.length);
        expect(expectSuccess(decodeJwt(input)).hasSignature).toBe(true);
    });
});

/*
 * Browser-local JWT decoder. Decodes the header and payload of a compact JWT for
 * display only.
 *
 * It never verifies anything: the signature segment is opaque, is never decoded,
 * and its contents never appear in a result. Claims such as exp, nbf, iss, aud
 * and alg are not interpreted. Base64URL decoding is delegated to the shared
 * codec and JSON validation/formatting to the token-preserving JSON formatter.
 */

import { decodeBase64UrlUtf8, type Base64ErrorCode } from "./base64Codec";
import { transformJson } from "./jsonFormat";

export const JWT_MAX_TOKEN_CHARS = 65_536;
export const JWT_MAX_PART_BYTES = 32_768;

export type JwtErrorCode =
    | "token-too-large"
    | "invalid-structure"
    | "encrypted-token-unsupported"
    | "invalid-base64url"
    | "invalid-utf8"
    | "invalid-json"
    | "non-object-json"
    | "part-too-large";

export interface JwtDecoded {
    headerJson: string;
    payloadJson: string;
    hasSignature: boolean;
    verification: "not-verified";
}

export type JwtDecodeResult =
    | { ok: true; value: JwtDecoded }
    | { ok: false; code: JwtErrorCode };

type JsonPartResult =
    | { ok: true; json: string }
    | { ok: false; code: JwtErrorCode };

const JWT_SEGMENT_COUNT = 3;
const JWE_SEGMENT_COUNT = 5;
const WHITESPACE_PATTERN = /\s/;

const CODEC_ERROR_TO_JWT_ERROR = {
    "input-too-large": "part-too-large",
    "invalid-base64": "invalid-base64url",
    "invalid-utf8": "invalid-utf8",
    "invalid-unicode": "invalid-base64url",
} as const satisfies Record<Base64ErrorCode, JwtErrorCode>;

function fail(code: JwtErrorCode): JwtDecodeResult {
    return { ok: false, code };
}

function decodeJsonObjectPart(segment: string): JsonPartResult {
    const decoded = decodeBase64UrlUtf8(segment, JWT_MAX_PART_BYTES);
    if (!decoded.ok) {
        return { ok: false, code: CODEC_ERROR_TO_JWT_ERROR[decoded.code] };
    }

    // A decoded leading BOM is rejected by the strict formatter, never stripped.
    const formatted = transformJson(decoded.value, "format");
    if (!formatted.ok) {
        return { ok: false, code: "invalid-json" };
    }

    // The value is valid JSON here, so its first character identifies its type.
    if (!formatted.output.startsWith("{")) {
        return { ok: false, code: "non-object-json" };
    }
    return { ok: true, json: formatted.output };
}

export function decodeJwt(input: string): JwtDecodeResult {
    if (input.length > JWT_MAX_TOKEN_CHARS) {
        return fail("token-too-large");
    }

    const segments = input.split(".");
    if (segments.length === JWE_SEGMENT_COUNT) {
        return fail("encrypted-token-unsupported");
    }
    if (segments.length !== JWT_SEGMENT_COUNT || WHITESPACE_PATTERN.test(input)) {
        return fail("invalid-structure");
    }

    const [headerSegment, payloadSegment, signatureSegment] = segments;
    if (headerSegment === "" || payloadSegment === "") {
        return fail("invalid-structure");
    }

    const header = decodeJsonObjectPart(headerSegment);
    if (!header.ok) {
        return fail(header.code);
    }
    const payload = decodeJsonObjectPart(payloadSegment);
    if (!payload.ok) {
        return fail(payload.code);
    }

    return {
        ok: true,
        value: {
            headerJson: header.json,
            payloadJson: payload.json,
            hasSignature: signatureSegment.length > 0,
            verification: "not-verified",
        },
    };
}

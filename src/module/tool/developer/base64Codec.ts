/**
 * Strict RFC 4648 Base64 / Base64URL conversion of UTF-8 text.
 *
 * Standard: A-Z a-z 0-9 + /, canonical "=" padding.
 * URL:      A-Z a-z 0-9 - _, no padding.
 * Whitespace, mixed alphabets and noncanonical trailing bits are rejected, never repaired.
 */

export type Base64Alphabet = "standard" | "url";

export type Base64ErrorCode =
    | "input-too-large"
    | "invalid-base64"
    | "invalid-utf8"
    | "invalid-unicode";

export type Base64TextResult =
    | { ok: true; value: string }
    | { ok: false; code: Base64ErrorCode };

export const BASE64_MAX_RAW_BYTES = 1_048_576;
export const BASE64_MAX_ENCODED_CHARS = 1_398_104;

const STANDARD_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;
const URL_PATTERN = /^[A-Za-z0-9_-]*$/;
const STANDARD_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BINARY_CHUNK = 0x8000;

function fail(code: Base64ErrorCode): Base64TextResult {
    return { ok: false, code };
}

/** True when the string contains an unpaired UTF-16 surrogate. */
function hasLoneSurrogate(text: string): boolean {
    for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index);
        if (unit >= 0xd800 && unit <= 0xdbff) {
            const next = text.charCodeAt(index + 1);
            if (next >= 0xdc00 && next <= 0xdfff) {
                index += 1;
                continue;
            }
            return true;
        }
        if (unit >= 0xdc00 && unit <= 0xdfff) {
            return true;
        }
    }
    return false;
}

function bytesToBinaryString(bytes: Uint8Array): string {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += BINARY_CHUNK) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + BINARY_CHUNK));
    }
    return binary;
}

function binaryStringToBytes(binary: string): Uint8Array {
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
}

export function encodeBase64Utf8(input: string, alphabet: Base64Alphabet): Base64TextResult {
    // One UTF-16 unit is at least one UTF-8 byte, so this bound is a safe early exit.
    if (input.length > BASE64_MAX_RAW_BYTES) {
        return fail("input-too-large");
    }
    if (hasLoneSurrogate(input)) {
        return fail("invalid-unicode");
    }
    const bytes = new TextEncoder().encode(input);
    if (bytes.length > BASE64_MAX_RAW_BYTES) {
        return fail("input-too-large");
    }
    const standard = btoa(bytesToBinaryString(bytes));
    if (alphabet === "standard") {
        return { ok: true, value: standard };
    }
    return {
        ok: true,
        value: standard.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
    };
}

/**
 * Validates syntax and canonical form, then returns raw bytes.
 * `maxEncodedChars` and `maxDecodedBytes` are inclusive bounds.
 */
function decodeBase64Bytes(
    input: string,
    alphabet: Base64Alphabet,
    maxEncodedChars: number,
    maxDecodedBytes: number
): { ok: true; bytes: Uint8Array } | { ok: false; code: Base64ErrorCode } {
    if (input.length > maxEncodedChars) {
        return { ok: false, code: "input-too-large" };
    }
    if (!(alphabet === "standard" ? STANDARD_PATTERN : URL_PATTERN).test(input)) {
        return { ok: false, code: "invalid-base64" };
    }

    const dataLength = input.replace(/=+$/, "").length;
    const remainder = dataLength % 4;
    // Standard text must be a multiple of four characters; with at most two "=" this also
    // forces the padding count to match the data length. A lone trailing data character
    // (remainder 1) can never carry a whole byte in either alphabet.
    if (alphabet === "standard" && input.length % 4 !== 0) {
        return { ok: false, code: "invalid-base64" };
    }
    if (remainder === 1) {
        return { ok: false, code: "invalid-base64" };
    }

    if (remainder !== 0) {
        const lastValue = STANDARD_ALPHABET.indexOf(
            input.charAt(dataLength - 1).replace("-", "+").replace("_", "/")
        );
        const unusedBitMask = remainder === 2 ? 0x0f : 0x03;
        if ((lastValue & unusedBitMask) !== 0) {
            return { ok: false, code: "invalid-base64" };
        }
    }

    const decodedLength = Math.floor((dataLength * 3) / 4);
    if (decodedLength > maxDecodedBytes) {
        return { ok: false, code: "input-too-large" };
    }

    const padded = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(
        Math.ceil(dataLength / 4) * 4,
        "="
    );
    return { ok: true, bytes: binaryStringToBytes(atob(padded)) };
}

function bytesToText(bytes: Uint8Array): Base64TextResult {
    try {
        // ignoreBOM keeps a decoded leading U+FEFF in the output instead of consuming it.
        const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
        return { ok: true, value: decoder.decode(bytes) };
    } catch {
        return fail("invalid-utf8");
    }
}

export function decodeBase64Utf8(input: string, alphabet: Base64Alphabet): Base64TextResult {
    const decoded = decodeBase64Bytes(
        input,
        alphabet,
        BASE64_MAX_ENCODED_CHARS,
        BASE64_MAX_RAW_BYTES
    );
    if (!decoded.ok) {
        return fail(decoded.code);
    }
    return bytesToText(decoded.bytes);
}

/**
 * Decodes unpadded Base64URL text with a caller-supplied inclusive decoded-byte bound.
 * Consumed by the JWT Decoder for its per-segment limit.
 * A bound that is not a finite non-negative integer admits nothing; it is capped at BASE64_MAX_RAW_BYTES.
 */
export function decodeBase64UrlUtf8(input: string, maxDecodedBytes: number): Base64TextResult {
    if (!Number.isInteger(maxDecodedBytes) || maxDecodedBytes < 0) {
        return fail("input-too-large");
    }
    const bound = Math.min(maxDecodedBytes, BASE64_MAX_RAW_BYTES);
    // Longest unpadded Base64URL text that can decode to `bound` bytes.
    const maxEncodedChars = Math.ceil((bound * 4) / 3);
    const decoded = decodeBase64Bytes(input, "url", maxEncodedChars, bound);
    if (!decoded.ok) {
        return fail(decoded.code);
    }
    return bytesToText(decoded.bytes);
}

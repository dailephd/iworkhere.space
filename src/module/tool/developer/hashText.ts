/*
 * Browser-local SHA-2 text hashing through crypto.subtle.digest.
 *
 * Text is hashed as UTF-8 exactly as given: lone surrogates are rejected rather
 * than replaced, a leading byte-order mark is kept, and oversized input is
 * rejected rather than truncated. Raw cryptography errors never leave this
 * module. The injectable digestFn exists for deterministic tests only.
 */

export type HashAlgorithm =
    | "SHA-256"
    | "SHA-384"
    | "SHA-512";

export const HASH_MAX_INPUT_BYTES = 1_048_576;

export type HashErrorCode =
    | "input-too-large"
    | "invalid-unicode"
    | "crypto-unavailable"
    | "digest-failed";

export type HashResult =
    | { ok: true; value: string }
    | { ok: false; code: HashErrorCode };

type DigestFunction = (
    algorithm: HashAlgorithm,
    input: Uint8Array
) => Promise<ArrayBuffer>;

const DIGEST_BYTE_LENGTH: Record<HashAlgorithm, number> = {
    "SHA-256": 32,
    "SHA-384": 48,
    "SHA-512": 64,
};

function fail(code: HashErrorCode): HashResult {
    return { ok: false, code };
}

function isHashAlgorithm(value: unknown): value is HashAlgorithm {
    return typeof value === "string" && Object.prototype.hasOwnProperty.call(DIGEST_BYTE_LENGTH, value);
}

/** True when every UTF-16 surrogate in the text is part of a valid high/low pair. */
function hasOnlyPairedSurrogates(text: string): boolean {
    for (let index = 0; index < text.length; index += 1) {
        const unit = text.charCodeAt(index);
        if (unit >= 0xd800 && unit <= 0xdbff) {
            const next = text.charCodeAt(index + 1);
            if (!(next >= 0xdc00 && next <= 0xdfff)) {
                return false;
            }
            index += 1;
        } else if (unit >= 0xdc00 && unit <= 0xdfff) {
            return false;
        }
    }
    return true;
}

function isNativeDigestAvailable(): boolean {
    const cryptoApi = globalThis.crypto;
    return globalThis.isSecureContext !== false
        && Boolean(cryptoApi)
        && typeof cryptoApi.subtle?.digest === "function";
}

function nativeDigest(algorithm: HashAlgorithm, input: Uint8Array): Promise<ArrayBuffer> {
    return globalThis.crypto.subtle.digest(algorithm, input as BufferSource);
}

function toLowerHex(bytes: Uint8Array): string {
    let hex = "";
    for (const byte of bytes) {
        hex += byte.toString(16).padStart(2, "0");
    }
    return hex;
}

export async function hashText(
    input: string,
    algorithm: HashAlgorithm,
    digestFn?: (
        algorithm: HashAlgorithm,
        input: Uint8Array
    ) => Promise<ArrayBuffer>,
    onAdmitted?: () => void
): Promise<HashResult> {
    if (!isHashAlgorithm(algorithm)) {
        return fail("digest-failed");
    }
    // Every UTF-16 code unit encodes to at least one UTF-8 byte, so this check never rejects valid input.
    if (input.length > HASH_MAX_INPUT_BYTES) {
        return fail("input-too-large");
    }
    if (!hasOnlyPairedSurrogates(input)) {
        return fail("invalid-unicode");
    }

    const bytes = new TextEncoder().encode(input);
    if (bytes.length > HASH_MAX_INPUT_BYTES) {
        return fail("input-too-large");
    }

    try { onAdmitted?.(); } catch { /* Measurement cannot interrupt processing. */ }
    let digest: DigestFunction;
    if (digestFn) {
        digest = digestFn;
    } else {
        if (!isNativeDigestAvailable()) {
            return fail("crypto-unavailable");
        }
        digest = nativeDigest;
    }

    try {
        const result = await digest(algorithm, bytes);
        // Compared by tag, not instanceof: a jsdom realm hands back an ArrayBuffer from another realm.
        const isBuffer = Object.prototype.toString.call(result) === "[object ArrayBuffer]";
        if (!isBuffer || result.byteLength !== DIGEST_BYTE_LENGTH[algorithm]) {
            return fail("digest-failed");
        }
        return { ok: true, value: toLowerHex(new Uint8Array(result)) };
    } catch {
        return fail("digest-failed");
    }
}

/*
 * Browser-local password generator. Characters come only from the Web Crypto
 * random source, selected by rejection sampling so no character is favored.
 *
 * Every enabled character class must appear. That is enforced by discarding a
 * whole candidate that misses a class and drawing a fresh one, never by fixing
 * positions, so the result stays uniform conditional on the class requirement.
 * There is no pseudo-random fallback: when secure randomness is unavailable the
 * generator fails closed and returns no password.
 *
 * The injectable randomFill exists for deterministic tests only.
 */

export type PasswordCharacterClass =
    | "lower"
    | "upper"
    | "digit"
    | "symbol";

export interface PasswordOptions {
    length: number;
    enabled: readonly PasswordCharacterClass[];
}

export type PasswordErrorCode =
    | "invalid-length"
    | "no-character-class"
    | "secure-random-unavailable";

export type PasswordResult =
    | { ok: true; value: string }
    | { ok: false; code: PasswordErrorCode };

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_DEFAULT_LENGTH = 20;
export const PASSWORD_MAX_CANDIDATES = 128;

const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGIT = "0123456789";
const SYMBOL = "!@#$%^&*()-_=+[]{}:,.?";

const CLASS_ORDER: readonly PasswordCharacterClass[] = ["lower", "upper", "digit", "symbol"];

const CLASS_ALPHABET: Record<PasswordCharacterClass, string> = {
    lower: LOWER,
    upper: UPPER,
    digit: DIGIT,
    symbol: SYMBOL,
};

const BYTE_VALUE_COUNT = 256;
const RANDOM_BUFFER_BYTES = 256;
const MAX_RANDOM_BYTE_DRAWS = 65_536;

type ByteSource = () => number | null;

function fail(code: PasswordErrorCode): PasswordResult {
    return { ok: false, code };
}

function isPasswordCharacterClass(value: unknown): value is PasswordCharacterClass {
    return typeof value === "string" && (CLASS_ORDER as readonly string[]).includes(value);
}

/** Returns the selected classes in canonical order, or null for an empty, malformed or duplicate selection. */
function normalizeClasses(enabled: unknown): PasswordCharacterClass[] | null {
    if (!Array.isArray(enabled) || enabled.length === 0) {
        return null;
    }
    const seen = new Set<PasswordCharacterClass>();
    for (const entry of enabled) {
        if (!isPasswordCharacterClass(entry) || seen.has(entry)) {
            return null;
        }
        seen.add(entry);
    }
    return CLASS_ORDER.filter(value => seen.has(value));
}

function nativeRandomFill(target: Uint8Array): void {
    const cryptoApi = globalThis.crypto;
    if (globalThis.isSecureContext === false || !cryptoApi || typeof cryptoApi.getRandomValues !== "function") {
        throw new Error("Secure random source unavailable");
    }
    cryptoApi.getRandomValues(target);
}

/** Hands out random bytes one at a time and stops after a fixed total so a faulty provider cannot loop forever. */
function createByteSource(randomFill: (target: Uint8Array) => void): ByteSource {
    const buffer = new Uint8Array(RANDOM_BUFFER_BYTES);
    let position = buffer.length;
    let drawn = 0;
    return () => {
        if (drawn >= MAX_RANDOM_BYTE_DRAWS) {
            return null;
        }
        if (position >= buffer.length) {
            randomFill(buffer);
            position = 0;
        }
        const value = buffer[position];
        position += 1;
        drawn += 1;
        return value;
    };
}

/** Samples one alphabet character without modulo bias; null means the byte budget is spent. */
function sampleCharacter(alphabet: string, nextByte: ByteSource): string | null {
    const acceptedRange = Math.floor(BYTE_VALUE_COUNT / alphabet.length) * alphabet.length;
    for (;;) {
        const byte = nextByte();
        if (byte === null) {
            return null;
        }
        if (byte < acceptedRange) {
            return alphabet[byte % alphabet.length];
        }
    }
}

function buildCandidate(alphabet: string, length: number, nextByte: ByteSource): string | null {
    let candidate = "";
    for (let index = 0; index < length; index += 1) {
        const character = sampleCharacter(alphabet, nextByte);
        if (character === null) {
            return null;
        }
        candidate += character;
    }
    return candidate;
}

function representsEveryClass(candidate: string, classes: readonly PasswordCharacterClass[]): boolean {
    return classes.every(value => [...candidate].some(character => CLASS_ALPHABET[value].includes(character)));
}

export function generatePassword(
    options: PasswordOptions,
    randomFill: (target: Uint8Array) => void = nativeRandomFill
): PasswordResult {
    const { length } = options;
    if (!Number.isInteger(length) || length < PASSWORD_MIN_LENGTH || length > PASSWORD_MAX_LENGTH) {
        return fail("invalid-length");
    }

    const classes = normalizeClasses(options.enabled);
    if (classes === null) {
        return fail("no-character-class");
    }

    const alphabet = classes.map(value => CLASS_ALPHABET[value]).join("");

    try {
        const nextByte = createByteSource(randomFill);
        for (let attempt = 0; attempt < PASSWORD_MAX_CANDIDATES; attempt += 1) {
            const candidate = buildCandidate(alphabet, length, nextByte);
            if (candidate === null) {
                return fail("secure-random-unavailable");
            }
            if (representsEveryClass(candidate, classes)) {
                return { ok: true, value: candidate };
            }
        }
    } catch {
        // The provider's exception is dropped on purpose; it carries nothing the caller may use.
        return fail("secure-random-unavailable");
    }
    return fail("secure-random-unavailable");
}

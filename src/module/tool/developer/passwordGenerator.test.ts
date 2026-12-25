import { afterEach, describe, expect, it, vi } from "vitest";
import {
    PASSWORD_DEFAULT_LENGTH,
    PASSWORD_MAX_CANDIDATES,
    PASSWORD_MAX_LENGTH,
    PASSWORD_MIN_LENGTH,
    generatePassword,
    type PasswordCharacterClass,
    type PasswordErrorCode,
    type PasswordOptions,
    type PasswordResult,
} from "./passwordGenerator";

// Frozen literals, independent of the module under test.
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGIT = "0123456789";
const SYMBOL = "!@#$%^&*()-_=+[]{}:,.?";
const ALPHABET: Record<PasswordCharacterClass, string> = { lower: LOWER, upper: UPPER, digit: DIGIT, symbol: SYMBOL };
const ORDER: PasswordCharacterClass[] = ["lower", "upper", "digit", "symbol"];

/**
 * A provider that replays a byte stream in order across fills and counts how often it was asked to fill.
 * The generator requests whole 256-byte buffers, so a non-cycling stream is padded with zeros; the tests
 * assert exact outputs, which would differ if the generator consumed any padding.
 */
function streamProvider(bytes: readonly number[], options: { cycle: boolean }) {
    let position = 0;
    const state = { fillCount: 0 };
    const fill = (target: Uint8Array): void => {
        state.fillCount += 1;
        for (let index = 0; index < target.length; index += 1) {
            if (options.cycle) {
                target[index] = bytes[position % bytes.length];
            } else {
                target[index] = position < bytes.length ? bytes[position] : 0;
            }
            position += 1;
        }
    };
    return { fill, state };
}

function constantProvider(value: number) {
    return streamProvider([value], { cycle: true });
}

function expectFailure(result: PasswordResult, code: PasswordErrorCode) {
    expect(result).toEqual({ ok: false, code });
    // A failure carries no partial password.
    expect(Object.keys(result)).toEqual(["ok", "code"]);
}

function expectPassword(result: PasswordResult): string {
    if (!result.ok) throw new Error(`expected success, got ${result.code}`);
    return result.value;
}

function allCombinations(): PasswordCharacterClass[][] {
    const combinations: PasswordCharacterClass[][] = [];
    for (let mask = 1; mask < 16; mask += 1) {
        combinations.push(ORDER.filter((_, index) => (mask & (1 << index)) !== 0));
    }
    return combinations;
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("constants", () => {
    it("exposes the frozen limits", () => {
        expect(PASSWORD_MIN_LENGTH).toBe(8);
        expect(PASSWORD_MAX_LENGTH).toBe(128);
        expect(PASSWORD_DEFAULT_LENGTH).toBe(20);
        expect(PASSWORD_MAX_CANDIDATES).toBe(128);
    });
});

describe("alphabets and ordering", () => {
    // With one class enabled, byte b selects alphabet[b % N], so a ramp of bytes spells the alphabet.
    it.each(ORDER)("maps the %s class to its exact frozen alphabet", cls => {
        const alphabet = ALPHABET[cls];
        const ramp = Array.from({ length: alphabet.length }, (_, index) => index);
        const first = expectPassword(generatePassword(
            { length: 8, enabled: [cls] },
            streamProvider(ramp, { cycle: true }).fill
        ));
        expect(first).toBe(alphabet.slice(0, 8));
    });

    // Class boundary bytes of the 84-character alphabet: lower 0-25, upper 26-51, digit 52-61, symbol 62-83.
    const BOUNDARY_BYTES = [0, 25, 26, 51, 52, 61, 62, 83];

    it("indexes the combined alphabet in the order lower, upper, digit, symbol", () => {
        const password = expectPassword(generatePassword(
            { length: 8, enabled: ORDER },
            streamProvider(BOUNDARY_BYTES, { cycle: false }).fill
        ));
        expect(password).toBe("azAZ09!?");
    });

    it("ignores the order in which classes are selected", () => {
        const scrambled = generatePassword(
            { length: 8, enabled: ["symbol", "digit", "upper", "lower"] },
            streamProvider(BOUNDARY_BYTES, { cycle: false }).fill
        );
        expect(expectPassword(scrambled)).toBe("azAZ09!?");
    });

    it("excludes classes that are not enabled from the combined alphabet", () => {
        // Lower + digit is 36 characters, so byte 26 is the first digit.
        const password = expectPassword(generatePassword(
            { length: 8, enabled: ["digit", "lower"] },
            streamProvider([0, 25, 26, 35, 1, 2, 3, 4], { cycle: false }).fill
        ));
        expect(password).toBe("az09bcde");
    });
});

describe("rejection sampling", () => {
    it("accepts the last byte below the accepted range and rejects the first at or above it (10 digits, range 250)", () => {
        const stream = [249, 250, 251, 252, 253, 254, 255, 0, 1, 2, 3, 4, 5, 6, 7];
        const password = expectPassword(generatePassword(
            { length: 8, enabled: ["digit"] },
            streamProvider(stream, { cycle: false }).fill
        ));
        // 249 % 10 = 9, then 250..255 are discarded, then 0..6.
        expect(password).toBe("90123456");
    });

    it("never applies modulo to a rejected byte (84 characters, range 252)", () => {
        const stream = [251, 252, 253, 254, 255, 0, 26, 52, 1, 2, 3, 4];
        const password = expectPassword(generatePassword(
            { length: 8, enabled: ORDER },
            streamProvider(stream, { cycle: false }).fill
        ));
        // 251 % 84 = 83 → "?"; 252..255 are discarded; then a, A, 0, b, c, d, e.
        expect(password).toBe("?aA0bcde");
    });

    it("selects every character exactly floor(256/N) times across all accepted byte values (26 lowercase letters)", () => {
        const counts = new Map<string, number>();
        let rejected = 0;
        for (let byte = 0; byte < 256; byte += 1) {
            // A cycling stream [byte, 0 x 7]: the first character comes from `byte` when it is accepted.
            const provider = streamProvider([byte, 0, 0, 0, 0, 0, 0, 0], { cycle: true });
            const password = expectPassword(generatePassword({ length: 8, enabled: ["lower"] }, provider.fill));
            if (byte < 234) {
                counts.set(password[0], (counts.get(password[0]) ?? 0) + 1);
            } else {
                // 256 % 26 = 22, so range is 234; a rejected byte is skipped, never mapped by modulo.
                rejected += 1;
                expect(password).toBe("aaaaaaaa");
            }
        }
        expect(rejected).toBe(22);
        expect(counts.size).toBe(26);
        for (const count of counts.values()) {
            expect(count).toBe(9);
        }
    });
});

describe("candidate retry", () => {
    it("discards a whole candidate that misses an enabled class and draws a new one", () => {
        // Lower + digit (36 characters). Candidate 1 is all "a" (no digit); candidate 2 is "a".."h" plus a digit swap.
        const candidateOne = Array.from({ length: 8 }, () => 0);
        const candidateTwo = [0, 1, 2, 3, 4, 5, 6, 26]; // "abcdefg0"
        const provider = streamProvider([...candidateOne, ...candidateTwo], { cycle: false });
        const password = expectPassword(generatePassword({ length: 8, enabled: ["lower", "digit"] }, provider.fill));
        expect(password).toBe("abcdefg0");
    });

    it("accepts a candidate on the 128th attempt", () => {
        const failed = Array.from({ length: 127 * 8 }, () => 0);
        const accepted = [0, 0, 0, 0, 0, 0, 0, 26];
        const provider = streamProvider([...failed, ...accepted], { cycle: false });
        const password = expectPassword(generatePassword({ length: 8, enabled: ["lower", "digit"] }, provider.fill));
        expect(password).toBe("aaaaaaa0");
    });

    it("fails after exactly 128 rejected candidates without asking for more bytes", () => {
        const provider = constantProvider(0);
        expectFailure(generatePassword({ length: 8, enabled: ["lower", "digit"] }, provider.fill), "secure-random-unavailable");
        // 128 candidates x 8 bytes = 1,024 bytes = four 256-byte fills; a fifth fill would mean a 129th candidate.
        expect(provider.state.fillCount).toBe(4);
    });
});

describe("random byte budget", () => {
    it("fails after 65,536 draws when every byte is rejected", () => {
        const provider = constantProvider(255);
        expectFailure(generatePassword({ length: 20, enabled: ORDER }, provider.fill), "secure-random-unavailable");
        expect(provider.state.fillCount).toBe(65_536 / 256);
    });

    it("fails by candidate exhaustion for a constant provider at the maximum length", () => {
        const provider = constantProvider(0);
        expectFailure(generatePassword({ length: 128, enabled: ORDER }, provider.fill), "secure-random-unavailable");
    });
});

describe("validation", () => {
    it.each([
        ["seven", 7],
        ["one hundred twenty-nine", 129],
        ["zero", 0],
        ["negative", -8],
        ["fractional", 8.5],
        ["NaN", Number.NaN],
        ["Infinity", Number.POSITIVE_INFINITY],
        ["negative Infinity", Number.NEGATIVE_INFINITY],
        ["a numeric string", "20" as unknown as number],
        ["undefined", undefined as unknown as number],
    ])("rejects a %s length", (_name, length) => {
        const fill = vi.fn();
        expectFailure(generatePassword({ length, enabled: ORDER }, fill), "invalid-length");
        expect(fill).not.toHaveBeenCalled();
    });

    it.each([
        ["an empty list", []],
        ["a duplicate class", ["lower", "lower"]],
        ["an unknown class", ["lowercase"]],
        ["a mixed valid and unknown selection", ["lower", "emoji"]],
        ["a non-string entry", [1]],
        ["a non-array value", "lower"],
        ["undefined", undefined],
        ["null", null],
    ])("rejects %s as no usable character class", (_name, enabled) => {
        const fill = vi.fn();
        const options = { length: 20, enabled } as unknown as PasswordOptions;
        expectFailure(generatePassword(options, fill), "no-character-class");
        expect(fill).not.toHaveBeenCalled();
    });

    it("reports an invalid length before an invalid class selection", () => {
        expectFailure(generatePassword({ length: 3, enabled: [] }), "invalid-length");
    });

    it("does not touch Web Crypto before validation succeeds", () => {
        const getRandomValues = vi.fn();
        vi.stubGlobal("crypto", { getRandomValues });
        generatePassword({ length: 2, enabled: ORDER });
        generatePassword({ length: 20, enabled: [] });
        expect(getRandomValues).not.toHaveBeenCalled();
    });
});

describe("real Web Crypto", () => {
    it("generates the default 20-character password from all four classes", () => {
        const password = expectPassword(generatePassword({ length: PASSWORD_DEFAULT_LENGTH, enabled: ORDER }));
        expect(password).toHaveLength(20);
        for (const cls of ORDER) {
            expect([...password].some(character => ALPHABET[cls].includes(character))).toBe(true);
        }
    });

    it.each(allCombinations().map(combination => [combination.join("+"), combination] as const))(
        "uses only the selected classes and represents each one (%s)",
        (_name, enabled) => {
            const allowed = enabled.map(cls => ALPHABET[cls]).join("");
            for (const length of [PASSWORD_MIN_LENGTH, 20, PASSWORD_MAX_LENGTH]) {
                for (let run = 0; run < 25; run += 1) {
                    const password = expectPassword(generatePassword({ length, enabled }));
                    expect(password).toHaveLength(length);
                    expect([...password].every(character => allowed.includes(character))).toBe(true);
                    for (const cls of enabled) {
                        expect([...password].some(character => ALPHABET[cls].includes(character))).toBe(true);
                    }
                }
            }
        }
    );

    it("generates the minimum and maximum lengths", () => {
        expect(expectPassword(generatePassword({ length: 8, enabled: ORDER }))).toHaveLength(8);
        expect(expectPassword(generatePassword({ length: 128, enabled: ["digit"] }))).toHaveLength(128);
    });

    it("uses the native random source", () => {
        const spy = vi.spyOn(globalThis.crypto, "getRandomValues");
        expectPassword(generatePassword({ length: 20, enabled: ORDER }));
        expect(spy).toHaveBeenCalled();
    });
});

describe("fail-closed behavior", () => {
    it("fails when Web Crypto is missing and never falls back to Math.random", () => {
        const random = vi.spyOn(Math, "random");
        vi.stubGlobal("crypto", undefined);
        expectFailure(generatePassword({ length: 20, enabled: ORDER }), "secure-random-unavailable");
        expect(random).not.toHaveBeenCalled();
    });

    it("fails when getRandomValues is not a function", () => {
        vi.stubGlobal("crypto", {});
        expectFailure(generatePassword({ length: 20, enabled: ORDER }), "secure-random-unavailable");
    });

    it("fails in an explicitly insecure context", () => {
        const getRandomValues = vi.fn();
        vi.stubGlobal("crypto", { getRandomValues });
        vi.stubGlobal("isSecureContext", false);
        expectFailure(generatePassword({ length: 20, enabled: ORDER }), "secure-random-unavailable");
        expect(getRandomValues).not.toHaveBeenCalled();
    });

    it("fails when the provider throws, without leaking its message, and never calls Math.random", () => {
        const random = vi.spyOn(Math, "random");
        const result = generatePassword({ length: 20, enabled: ORDER }, () => {
            throw new Error("provider secret detail");
        });
        expectFailure(result, "secure-random-unavailable");
        expect(JSON.stringify(result)).not.toContain("provider secret detail");
        expect(random).not.toHaveBeenCalled();
    });

    it("never calls Math.random on a successful generation", () => {
        const random = vi.spyOn(Math, "random");
        expectPassword(generatePassword({ length: 20, enabled: ORDER }));
        expect(random).not.toHaveBeenCalled();
    });
});

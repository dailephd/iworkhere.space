/*
 * Browser-local UUID version 4 generator backed by crypto.randomUUID().
 *
 * Nothing is produced unless every identifier in the batch is a canonical
 * lowercase v4 UUID; any failure returns no identifiers at all. The injectable
 * randomUuid exists for deterministic tests only.
 */

export const UUID_DEFAULT_COUNT = 1;
export const UUID_MAX_COUNT = 100;

export type UuidResult =
    | { ok: true; value: readonly string[] }
    | {
          ok: false;
          code: "invalid-count" | "secure-random-unavailable";
      };

const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function nativeRandomUuid(): string {
    const cryptoApi = globalThis.crypto;
    if (globalThis.isSecureContext === false || !cryptoApi || typeof cryptoApi.randomUUID !== "function") {
        throw new Error("Secure UUID source unavailable");
    }
    return cryptoApi.randomUUID();
}

export function generateUuids(
    count: number,
    randomUuid: () => string = nativeRandomUuid
): UuidResult {
    if (!Number.isInteger(count) || count < UUID_DEFAULT_COUNT || count > UUID_MAX_COUNT) {
        return { ok: false, code: "invalid-count" };
    }

    const identifiers: string[] = [];
    try {
        for (let index = 0; index < count; index += 1) {
            const identifier = randomUuid();
            if (typeof identifier !== "string" || !UUID_V4_PATTERN.test(identifier)) {
                return { ok: false, code: "secure-random-unavailable" };
            }
            identifiers.push(identifier);
        }
    } catch {
        return { ok: false, code: "secure-random-unavailable" };
    }
    return { ok: true, value: identifiers };
}

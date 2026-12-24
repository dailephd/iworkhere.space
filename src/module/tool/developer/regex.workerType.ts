export const REGEX_MAX_PATTERN_UNITS = 512;
export const REGEX_MAX_TEXT_UNITS = 32_768;
export const REGEX_MAX_MATCHES = 100;
export const REGEX_MAX_CAPTURE_GROUPS = 20;
export const REGEX_MAX_RESULT_UNITS = 65_536;
export const REGEX_TIMEOUT_MS = 2_000;

export type RegexFlags = "" | string;

export interface RegexMatch {
    index: number;
    text: string;
    groups: readonly (string | null)[];
    namedGroups: Readonly<Record<string, string | null>>;
}

export interface RegexResult {
    matches: readonly RegexMatch[];
    truncated: boolean;
}

export type RegexFailure =
    | "invalid-flags" | "invalid-pattern" | "input-too-large" | "result-too-large"
    | "timeout" | "cancelled" | "worker-unavailable" | "protocol";

export interface RegexWorkerRequest {
    id: number;
    pattern: string;
    flags: string;
    text: string;
}

type WorkerCategory = "invalid-flags" | "invalid-pattern" | "input-too-large" | "result-too-large" | "processing-failed";

export type RegexWorkerResponse =
    | { id: number; status: "success"; matches: readonly RegexMatch[]; truncated: boolean }
    | { id: number; status: "error"; category: WorkerCategory };

export function regexInputFailure(pattern: string, flags: string, text: string): "input-too-large" | "invalid-flags" | null {
    if (pattern.length > REGEX_MAX_PATTERN_UNITS || text.length > REGEX_MAX_TEXT_UNITS) return "input-too-large";

    let previous = -1;
    for (const flag of flags) {
        const index = "gimsu".indexOf(flag);
        if (index <= previous) return "invalid-flags";
        previous = index;
    }
    return null;
}

export function regexMatchUnits(match: RegexMatch): number {
    let units = match.text.length;
    for (const group of match.groups) units += group?.length ?? 0;
    for (const [name, group] of Object.entries(match.namedGroups)) units += name.length + (group?.length ?? 0);
    return units;
}

function record(value: unknown): value is Record<string, unknown> {
    if (typeof value !== "object" || value === null) return false;
    const prototype: unknown = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function own(value: object, key: string): unknown {
    return Object.getOwnPropertyDescriptor(value, key)?.value;
}

function fields(value: Record<string, unknown>, keys: readonly string[]): boolean {
    return Reflect.ownKeys(value).length === keys.length && keys.every(key => own(value, key) !== undefined);
}

export function readRegexId(value: unknown): number | null {
    const id = record(value) ? own(value, "id") : null;
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function readRegexRequestFields(value: unknown): RegexWorkerRequest | null {
    if (!record(value) || !fields(value, ["id", "pattern", "flags", "text"])) return null;
    const id = readRegexId(value);
    const pattern = own(value, "pattern");
    const flags = own(value, "flags");
    const text = own(value, "text");
    if (id === null || typeof pattern !== "string" || typeof flags !== "string" || typeof text !== "string") return null;
    return { id, pattern, flags, text };
}

export function readRegexRequest(value: unknown): RegexWorkerRequest | null {
    const request = readRegexRequestFields(value);
    return request && !regexInputFailure(request.pattern, request.flags, request.text) ? request : null;
}

function capture(value: unknown): value is string | null {
    return typeof value === "string" || value === null;
}

function boundedArray(value: unknown, max: number): value is unknown[] {
    return Array.isArray(value) && value.length <= max && Reflect.ownKeys(value).length === value.length + 1;
}

function readMatch(value: unknown): RegexMatch | null {
    if (!record(value) || !fields(value, ["index", "text", "groups", "namedGroups"])) return null;
    const index = own(value, "index");
    const text = own(value, "text");
    const groupList = own(value, "groups");
    const named = own(value, "namedGroups");
    if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0 ||
        typeof text !== "string" || !boundedArray(groupList, REGEX_MAX_CAPTURE_GROUPS) || !record(named)) return null;

    const groups: (string | null)[] = [];
    for (let i = 0; i < groupList.length; i++) {
        const group = own(groupList, String(i));
        if (!capture(group)) return null;
        groups.push(group);
    }

    const keys = Reflect.ownKeys(named);
    if (keys.length > REGEX_MAX_CAPTURE_GROUPS) return null;
    const namedGroups: Record<string, string | null> = Object.create(null);
    for (const key of keys) {
        if (typeof key !== "string") return null;
        const group = own(named, key);
        if (!capture(group)) return null;
        namedGroups[key] = group;
    }
    return { index, text, groups, namedGroups };
}

export function readRegexResponse(value: unknown, expectedId: number): RegexWorkerResponse | null {
    if (!record(value)) return null;
    const id = readRegexId(value);
    if (id === null || id !== expectedId) return null;

    const status = own(value, "status");
    if (status === "error" && fields(value, ["id", "status", "category"])) {
        const category = own(value, "category");
        if (category === "invalid-flags" || category === "invalid-pattern" || category === "input-too-large" ||
            category === "result-too-large" || category === "processing-failed") return { id, status, category };
    }
    if (status !== "success" || !fields(value, ["id", "status", "matches", "truncated"])) return null;
    const list = own(value, "matches");
    const truncated = own(value, "truncated");
    if (!boundedArray(list, REGEX_MAX_MATCHES) || typeof truncated !== "boolean") return null;

    const matches: RegexMatch[] = [];
    let units = 0;
    for (let i = 0; i < list.length; i++) {
        const match = readMatch(own(list, String(i)));
        if (!match) return null;
        units += regexMatchUnits(match);
        if (units > REGEX_MAX_RESULT_UNITS) return null;
        matches.push(match);
    }
    return { id, status, matches, truncated };
}

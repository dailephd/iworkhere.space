import {
    REGEX_MAX_CAPTURE_GROUPS, REGEX_MAX_MATCHES, REGEX_MAX_RESULT_UNITS,
    regexInputFailure, regexMatchUnits, type RegexMatch, type RegexResult,
} from "./regex.workerType";

export type RegexEngineResult =
    | { ok: true; value: RegexResult }
    | { ok: false; code: "invalid-flags" | "invalid-pattern" | "input-too-large" | "result-too-large" | "processing-failed" };

function advance(text: string, index: number, unicode: boolean): number {
    if (unicode) {
        const first = text.charCodeAt(index);
        const second = text.charCodeAt(index + 1);
        if (first >= 0xd800 && first <= 0xdbff && second >= 0xdc00 && second <= 0xdfff) return index + 2;
    }
    return index + 1;
}

export function executeRegex(pattern: string, flags: string, text: string): RegexEngineResult {
    const failure = regexInputFailure(pattern, flags, text);
    if (failure) return { ok: false, code: failure };

    let regex: RegExp;
    try {
        regex = new RegExp(pattern, flags);
    } catch {
        return { ok: false, code: "invalid-pattern" };
    }

    try {
        const matches: RegexMatch[] = [];
        let units = 0;
        for (let match = regex.exec(text); match; match = regex.exec(text)) {
            if (match.length - 1 > REGEX_MAX_CAPTURE_GROUPS) return { ok: false, code: "result-too-large" };
            if (matches.length === REGEX_MAX_MATCHES) return { ok: true, value: { matches, truncated: true } };

            const namedGroups: Record<string, string | null> = Object.create(null);
            for (const [name, value] of Object.entries(match.groups ?? {})) namedGroups[name] = value ?? null;
            const row: RegexMatch = {
                index: match.index,
                text: match[0],
                groups: match.slice(1).map(value => value ?? null),
                namedGroups,
            };
            units += regexMatchUnits(row);
            if (units > REGEX_MAX_RESULT_UNITS) return { ok: false, code: "result-too-large" };
            matches.push(row);
            if (!regex.global) break;
            if (row.text === "") regex.lastIndex = advance(text, regex.lastIndex, regex.unicode);
        }
        return { ok: true, value: { matches, truncated: false } };
    } catch {
        return { ok: false, code: "processing-failed" };
    }
}

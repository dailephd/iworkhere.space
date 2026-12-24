import { expect, it } from "vitest";
import { readRegexRequest, readRegexResponse } from "./regex.workerType";

const request = { id: 2, pattern: "(a)", flags: "gu", text: "aaa" };
const match = { index: 0, text: "a", groups: ["", null], namedGroups: { x: null } };
const success = { id: 2, status: "success", matches: [match], truncated: false };

it("reads valid request, success and error variants", () => {
    expect(readRegexRequest(request)).toEqual(request);
    expect(readRegexResponse(success, 2)).toEqual(success);
    const error = { id: 2, status: "error", category: "processing-failed" };
    expect(readRegexResponse(error, 2)).toEqual(error);
});

it.each([0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1, "2", null])("rejects invalid ID %j", id => {
    expect(readRegexRequest({ ...request, id })).toBeNull();
    expect(readRegexResponse({ ...success, id }, 2)).toBeNull();
});

it.each([null, 17, "value", [], {}, { ...request, extra: true }, { ...request, text: null },
    { ...request, flags: "ug" }, { ...request, pattern: "a".repeat(513) }, { ...request, text: "x".repeat(32_769) },
])("rejects malformed or out-of-bounds requests", value => {
    expect(readRegexRequest(value)).toBeNull();
});

it("rejects wrong response identities, unknown fields and invalid tags", () => {
    for (const value of [null, {}, { ...success, status: "ok" }, { ...success, extra: 1 },
        { ...success, truncated: 0 }, { ...success, matches: Array(101).fill(match) },
        { id: 2, status: "error", category: "timeout" },
        { id: 2, status: "error", category: "invalid-pattern", diagnostic: "private" },
    ]) expect(readRegexResponse(value, 2)).toBeNull();
    expect(readRegexResponse(success, 3)).toBeNull();
});

it.each([
    { index: -1 }, { index: 1.2 }, { text: null }, { extra: true }, { groups: [undefined] },
    { groups: [["nested"]] }, { groups: Array(21).fill(null) }, { groups: Array(2) },
    { namedGroups: { x: 1 } }, { namedGroups: Object.fromEntries(Array.from({ length: 21 }, (_, i) => ["g" + i, ""])) },
])("rejects invalid nested match fields", patch => {
    expect(readRegexResponse({ ...success, matches: [{ ...match, ...patch }] }, 2)).toBeNull();
});

it("checks cumulative result units including named keys and values", () => {
    const text = "x".repeat(21_845);
    const bounded = { ...match, text, groups: [text], namedGroups: { x: text } };
    expect(readRegexResponse({ ...success, matches: [bounded] }, 2)).not.toBeNull();
    expect(readRegexResponse({ ...success, matches: [bounded, match] }, 2)).toBeNull();
});

it("rejects inherited fields and accessors while safely copying special group names", () => {
    expect(readRegexRequest(Object.create(request))).toBeNull();
    expect(readRegexResponse({ ...success, matches: [Object.create(match)] }, 2)).toBeNull();
    expect(readRegexResponse({ ...success, matches: [{ ...match, namedGroups: Object.create({ sneaky: "x" }) }] }, 2)).toBeNull();
    const getter = Object.defineProperty({ ...request }, "text", { get() { throw new Error("must not run"); } });
    expect(readRegexRequest(getter)).toBeNull();
    const namedGroups: unknown = JSON.parse('{"__proto__":"literal","constructor":null}');
    const response = readRegexResponse({ ...success, matches: [{ ...match, namedGroups }] }, 2);
    expect(response?.status).toBe("success");
    if (response?.status !== "success") throw new Error("Missing success");
    const groups = response.matches[0].namedGroups;
    expect(Object.getPrototypeOf(groups)).toBeNull();
    expect(Object.entries(groups)).toEqual([["__proto__", "literal"], ["constructor", null]]);
});

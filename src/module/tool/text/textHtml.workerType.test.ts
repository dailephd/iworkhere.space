import { expect, test } from "vitest";
import { DEFAULT_HTML_TO_TEXT_OPTIONS, DEFAULT_TEXT_TO_HTML_OPTIONS, isTextHtmlOutputTooLarge,
    readTextHtmlRequest, readTextHtmlResponse } from "./textHtml.workerType";

const request = { id: 7, direction: "html-to-text", source: "<p>one</p>", options: DEFAULT_HTML_TO_TEXT_OPTIONS };
const success = { id: 7, status: "success", output: "ok" };
test("accepts exact direction-specific options", () => {
    expect(readTextHtmlRequest(request)).toEqual(request);
    const gen = { ...request, direction: "text-to-html", options: DEFAULT_TEXT_TO_HTML_OPTIONS };
    expect(readTextHtmlRequest(gen)).toEqual(gen);
});

test.each([null, 0, -1, NaN, Infinity, 1.3, Number.MAX_SAFE_INTEGER + 1, "7"])("rejects invalid id %#", id => {
    expect(readTextHtmlRequest({ ...request, id })).toBeNull();
    expect(readTextHtmlResponse({ ...success, id }, 7)).toBeNull();
});

test("rejects option drift, own accessors, inherited and unrecognized fields or direction", () => {
    const accessor = Object.defineProperty({ ...request }, "source", { get() { throw new Error("must not execute"); } });
    for (const value of [
        accessor, Object.create(request), { ...request, direction: "other" }, { ...request, extra: true },
        { ...request, options: { ...request.options, includeMetadata: 1 } },
        { ...request, options: { preserveLineBreaks: true } },
        { ...request, options: DEFAULT_TEXT_TO_HTML_OPTIONS },
        { ...request, options: Object.create(request.options) },
        { ...request, source: "\uD800" }, { ...request, source: "é".repeat(65_537) },
    ]) expect(readTextHtmlRequest(value)).toBeNull();
});

test("validates response size, category and identity", () => {
    const output = "a".repeat(1_048_576);
    expect(isTextHtmlOutputTooLarge(output)).toBe(false);
    expect(isTextHtmlOutputTooLarge(output + "a")).toBe(true);
    expect(readTextHtmlResponse({ ...success, output }, 7)).not.toBeNull();
    expect(readTextHtmlResponse({ ...success, output: output + "a" }, 7)).toBeNull();
    expect(readTextHtmlResponse(success, 8)).toBeNull();
    expect(readTextHtmlResponse({ ...success, detail: "private" }, 7)).toBeNull();
    expect(readTextHtmlResponse({ id: 7, status: "error", category: "tree-limit" }, 7)).not.toBeNull();
    expect(readTextHtmlResponse({ id: 7, status: "error", category: "timeout" }, 7)).toBeNull();
});

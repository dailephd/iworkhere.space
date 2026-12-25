import { expect, it } from "vitest";
import { readMarkdownRequest, readMarkdownResponse } from "./markdown.workerType";

const request = { id: 7, source: "# Heading", direction: "markdown-to-html" };
const success = { id: 7, status: "success", output: "<h1>Heading</h1>" };

it("validates request and success response", () => {
    expect(readMarkdownRequest(request)).toEqual(request);
    expect(readMarkdownResponse(success, 7)).toEqual(success);
});

it.each(["input-too-large", "output-too-large", "processing-failed"])("accepts worker error %s only with exact fields", category => {
    const response = { id: 7, status: "error", category };
    expect(readMarkdownResponse(response, 7)).toEqual(response);
    expect(readMarkdownResponse({ ...response, detail: "PRIVATE-PARSER-MESSAGE" }, 7)).toBeNull();
});

it.each([0, -1, NaN, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1, "7", null])("rejects invalid ID %j", id => {
    expect(readMarkdownRequest({ ...request, id })).toBeNull();
    expect(readMarkdownResponse({ ...success, id }, 7)).toBeNull();
});

it("rejects nonobjects, inherited properties, and missing, extra or incorrectly typed fields", () => {
    for (const value of [null, [], 7, "s", {}, { id: 7 }, { id: 7, source: 1 }, { ...request, extra: 1 }, Object.create(request)]) {
        expect(readMarkdownRequest(value)).toBeNull();
    }
    for (const value of [null, [], 7, {}, { id: 7, status: "success" }, { ...success, output: [] },
        { ...success, extra: 1 }, Object.create(success), { ...success, status: "ok" },
        { id: 7, status: "error", category: "timeout" },
    ]) expect(readMarkdownResponse(value, 7)).toBeNull();
    expect(readMarkdownResponse(success, 8)).toBeNull();
    const accessor = Object.defineProperty({ ...request }, "source", { get() { throw new Error("Must not read getter"); } });
    expect(readMarkdownRequest(accessor)).toBeNull();
});

it("enforces UTF-8 input bytes and UTF-16 output units", () => {
    const source = "😀".repeat(32_768);
    const output = "😀".repeat(524_288);
    expect(readMarkdownRequest({ ...request, source })?.source).toBe(source);
    expect(readMarkdownRequest({ ...request, source: source + "a" })).toBeNull();
    expect(readMarkdownResponse({ ...success, output }, 7)).toEqual({ ...success, output });
    expect(readMarkdownResponse({ ...success, output: output + "a" }, 7)).toBeNull();
});

it("accepts the exact reverse direction and rejects missing and unknown directions", () => {
    const reverse = { ...request, direction: "html-to-markdown" };
    expect(readMarkdownRequest(reverse)).toEqual(reverse);
    expect(readMarkdownRequest({ id: 7, source: "HTML" })).toBeNull();
    expect(readMarkdownRequest({ ...reverse, direction: "HTML-to-Markdown" })).toBeNull();
});

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_HTML_TO_TEXT_OPTIONS, DEFAULT_TEXT_TO_HTML_OPTIONS } from "./textHtml.workerType";
let scope: { onmessage?: (event: { data: unknown }) => void; postMessage: ReturnType<typeof vi.fn> };
const extraction = { id: 42, direction: "html-to-text", source: "<h1>&copy; Test</h1>", options: DEFAULT_HTML_TO_TEXT_OPTIONS };
const generation = { id: 42, direction: "text-to-html", source: "<b>", options: DEFAULT_TEXT_TO_HTML_OPTIONS };
beforeEach(async () => {
    vi.resetModules();
    scope = { postMessage: vi.fn() };
    vi.stubGlobal("self", scope);
    await import("./textHtml.worker");
});
afterEach(() => vi.unstubAllGlobals());

test.each([[extraction, "© Test"], [generation, "<p>&lt;b&gt;</p>"]])("dispatches a single real operation %#", (data, output) => {
    scope.onmessage!({ data });
    scope.onmessage!({ data: { ...data, id: 43 } });
    expect(scope.postMessage.mock.calls).toEqual([[{ id: 42, status: "success", output }]]);
});

test.each([
    [{ ...extraction, options: DEFAULT_TEXT_TO_HTML_OPTIONS }, "processing-failed"],
    [{ ...generation, source: "é".repeat(65_537) }, "input-too-large"],
    [{ ...extraction, source: "\uD800" }, "invalid-unicode"],
    [{ ...extraction, source: "<div>".repeat(257) }, "tree-limit"],
    [{ ...generation, source: "https://example.test/?" + "&".repeat(120_000), options: { ...DEFAULT_TEXT_TO_HTML_OPTIONS, linkify: true } }, "output-too-large"],
])("returns fixed validation failure %#", (data, category) => {
    scope.onmessage!({ data });
    expect(scope.postMessage.mock.calls).toEqual([[{ id: 42, status: "error", category }]]);
});

test("ignores unusable IDs and refuses subsequent work", () => {
    scope.onmessage!({ data: { ...extraction, id: 0 } });
    scope.onmessage!({ data: extraction });
    expect(scope.postMessage).not.toHaveBeenCalled();
});

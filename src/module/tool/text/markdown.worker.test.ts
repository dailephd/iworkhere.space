import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { micromark } from "micromark";

vi.mock("micromark", { spy: true });

let scope: { onmessage?: (event: { data: unknown }) => void; postMessage: ReturnType<typeof vi.fn> };
const request = { id: 42, source: "# Heading", direction: "markdown-to-html" };

beforeEach(async () => {
    vi.resetModules();
    scope = { postMessage: vi.fn() };
    vi.stubGlobal("self", scope);
    await import("./markdown.worker");
});
afterEach(() => vi.unstubAllGlobals());

it("invokes the real converter and returns the first request's exact ID and output", () => {
    scope.onmessage!({ data: request });
    scope.onmessage!({ data: { ...request, id: 43 } });
    expect(scope.postMessage.mock.calls).toEqual([[{ id: 42, status: "success", output: "<h1>Heading</h1>" }]]);
});

it.each([
    [{ source: "é".repeat(65_537) }, "input-too-large"],
    [{ source: "[x] ".repeat(2_000) + "\n\n[x]: https://example.test/" + "a".repeat(600) }, "output-too-large"],
    [{ source: undefined }, "processing-failed"],
    [{ detail: "PRIVATE-MARKDOWN-WORKER" }, "processing-failed"],
])("revalidates and posts a bounded failure for %s", (patch, category) => {
    scope.onmessage!({ data: { ...request, ...patch } });
    expect(scope.postMessage.mock.calls).toEqual([[{ id: 42, status: "error", category }]]);
});

it("posts a fixed failure without echoing source or parser exception", () => {
    vi.mocked(micromark).mockImplementationOnce(() => { throw new Error("PRIVATE-PARSER-EXCEPTION"); });
    scope.onmessage!({ data: { ...request, source: "PRIVATE-WORKER-SOURCE" } });
    expect(scope.postMessage.mock.calls).toEqual([[{ id: 42, status: "error", category: "processing-failed" }]]);
});

it("ignores an unusable first request and refuses subsequent work", () => {
    scope.onmessage!({ data: { ...request, id: 0 } });
    scope.onmessage!({ data: request });
    expect(scope.postMessage).not.toHaveBeenCalled();
});

it("dispatches a reverse request through the real HTML parser", () => {
    const source = "<h1>&copy; Heading</h1>";
    scope.onmessage!({ data: { id: 42, source, direction: "html-to-markdown" } });
    expect(scope.postMessage.mock.calls).toEqual([[{ id: 42, status: "success", output: "# © Heading\n" }]]);
});

it.each([
    [{ id: 42, source: "<p>Hi</p>" }, "processing-failed"],
    [{ id: 42, source: "<p>Hi</p>", direction: "other" }, "processing-failed"],
    [{ id: 42, source: "é".repeat(65_537), direction: "html-to-markdown" }, "input-too-large"],
])("rejects an invalid reverse request %#", (data, category) => {
    scope.onmessage!({ data });
    expect(scope.postMessage.mock.calls).toEqual([[{ id: 42, status: "error", category }]]);
});

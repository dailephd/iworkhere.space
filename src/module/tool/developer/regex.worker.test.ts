import { afterEach, beforeEach, expect, it, vi } from "vitest";

let scope: { onmessage?: (event: { data: unknown }) => void; postMessage: ReturnType<typeof vi.fn> };
const request = { id: 42, pattern: "(?<name>a)", flags: "g", text: "ab" };

beforeEach(async () => {
    vi.resetModules();
    scope = { postMessage: vi.fn() };
    vi.stubGlobal("self", scope);
    await import("./regex.worker");
});

afterEach(() => vi.unstubAllGlobals());

it("invokes the real engine once and posts the bounded response with matching identity", () => {
    scope.onmessage!({ data: request });
    scope.onmessage!({ data: { ...request, id: 43 } });
    expect(scope.postMessage.mock.calls).toEqual([[{
        id: 42, status: "success", truncated: false,
        matches: [{ index: 0, text: "a", groups: ["a"], namedGroups: { name: "a" } }],
    }]]);
});

it.each([
    [{ pattern: "(PRIVATE-PATTERN" }, "invalid-pattern"],
    [{ flags: "ug" }, "invalid-flags"],
    [{ text: "x".repeat(32_769), flags: "y" }, "input-too-large"],
    [{ pattern: "()".repeat(21) }, "result-too-large"],
    [{ pattern: undefined }, "processing-failed"],
    [{ extra: "PRIVATE-FIELD" }, "processing-failed"],
])("posts only the fixed category for a malformed or failed operation", (patch, category) => {
    scope.onmessage!({ data: { ...request, ...patch } });
    expect(scope.postMessage.mock.calls).toEqual([[{ id: 42, status: "error", category }]]);
});

it("consumes an unusable first request without publishing anything", () => {
    scope.onmessage!({ data: { ...request, id: 0 } });
    scope.onmessage!({ data: request });
    expect(scope.postMessage).not.toHaveBeenCalled();
});

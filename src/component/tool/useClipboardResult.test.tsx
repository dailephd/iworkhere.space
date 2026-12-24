/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement, StrictMode, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useClipboardResult, type ClipboardResult } from "./useClipboardResult";

// Only the observability facade is replaced; the clipboard is a controllable deferred fake.
const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

type Target = "header" | "payload";
const OPTION = { toolId: "sentinel-tool", slug: "sentinel-slug", boundary: "SentinelTool.handleCopy" };
const SENTINEL = "M5 sentinel ✓ −12.5\n  {\"secret\": \"p@ss\"}\t";

let host: HTMLDivElement, root: Root;
const probe: { latest?: ClipboardResult<Target> } = {};
const writeText = vi.fn();
const consoleError = vi.spyOn(console, "error");

function Probe({ onRender }: { readonly onRender: (result: ClipboardResult<Target>) => void }): ReactElement {
    const result = useClipboardResult<Target>(OPTION);
    onRender(result);
    const { status } = result;
    return createElement("output", null, status.kind === "idle" ? "idle" : `${status.kind}:${status.target}`);
}
const shown = () => host.querySelector("output")!.textContent;
const latest = () => probe.latest!;
const remember = (result: ClipboardResult<Target>) => { probe.latest = result; };

function deferred() {
    let resolve!: () => void, reject!: (error: unknown) => void;
    const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

async function mount(strict = false) {
    const element = createElement(Probe, { onRender: remember });
    await act(async () => root.render(strict ? createElement(StrictMode, null, element) : element));
}
/** Starts a copy inside act and returns its (never-rejecting) completion promise, boxed so await does not flatten it. */
async function start(target: Target, text = SENTINEL): Promise<{ readonly done: Promise<void> }> {
    let done!: Promise<void>;
    await act(async () => { done = latest().copy(target, text); });
    return { done };
}
async function settle(action: () => void, completion: { readonly done: Promise<void> }) {
    await act(async () => { action(); await completion.done; });
}
const copiedEvents = () => obs.trackEvent.mock.calls.filter(([event]) => event === "tool_result_copied");
const everyTelemetryArgument = () => JSON.stringify([obs.trackEvent.mock.calls, obs.captureError.mock.calls.map(([error, meta]) => [String(error), (error as Error).stack ?? "", meta]), obs.logEvent.mock.calls]);

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    consoleError.mockClear();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    writeText.mockResolvedValue(undefined);
    localStorage.clear();
    sessionStorage.clear();
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    expect(consoleError).not.toHaveBeenCalled();
    // The hook never persists copied text.
    expect(JSON.stringify({ ...localStorage })).not.toContain("sentinel");
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("sentinel");
});

describe("useClipboardResult — current attempts", () => {
    it("A: a current success shows copied for the target and emits one content-free event", async () => {
        await mount();
        const pending = deferred();
        writeText.mockReturnValueOnce(pending.promise);
        const completion = await start("payload");
        expect(writeText).toHaveBeenCalledExactlyOnceWith(SENTINEL);
        expect(shown()).toBe("idle");
        await settle(pending.resolve, completion);
        expect(shown()).toBe("copied:payload");
        expect(obs.trackEvent.mock.calls).toEqual([["tool_result_copied", { toolId: "sentinel-tool", slug: "sentinel-slug" }]]);
        expect(obs.captureError).not.toHaveBeenCalled();
        expect(everyTelemetryArgument()).not.toContain("sentinel ✓");
    });

    it("B/O: a current permission denial shows failed and reports only the fixed error", async () => {
        await mount();
        const pending = deferred();
        writeText.mockReturnValueOnce(pending.promise);
        const completion = await start("header");
        await settle(() => pending.reject(new DOMException(`Denied ${SENTINEL}`, "NotAllowedError")), completion);
        expect(shown()).toBe("failed:header");
        expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: "sentinel-tool", boundary: "SentinelTool.handleCopy" });
        expect(obs.captureError.mock.calls[0][0]).not.toBeInstanceOf(DOMException);
        expect(copiedEvents()).toHaveLength(0);
        const disclosed = everyTelemetryArgument();
        expect(disclosed).not.toContain("Denied");
        expect(disclosed).not.toContain("p@ss");
        expect(disclosed).not.toContain("NotAllowedError");
    });

    it("N: a missing clipboard API is a handled failure", async () => {
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
        await mount();
        const completion = await start("payload");
        await expect(completion.done).resolves.toBeUndefined();
        expect(shown()).toBe("failed:payload");
        expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), expect.objectContaining({ toolId: "sentinel-tool" }));
    });

    it("P: a synchronous clipboard throw is a handled failure without an unhandled rejection", async () => {
        writeText.mockImplementationOnce(() => { throw new TypeError(`sync ${SENTINEL}`); });
        await mount();
        const completion = await start("payload");
        await expect(completion.done).resolves.toBeUndefined();
        expect(shown()).toBe("failed:payload");
        expect(everyTelemetryArgument()).not.toContain("sync");
    });

    it("invokes the native write synchronously, before copy() yields", async () => {
        await mount();
        let calledBeforeReturn = false;
        await act(async () => {
            const completion = latest().copy("payload", SENTINEL);
            calledBeforeReturn = writeText.mock.calls.length === 1;
            await completion;
        });
        expect(calledBeforeReturn).toBe(true);
    });

    it("keeps a determined success when telemetry throws", async () => {
        obs.trackEvent.mockImplementationOnce(() => { throw new Error("provider down"); });
        await mount();
        const completion = await start("payload");
        await act(async () => { await completion.done; });
        expect(shown()).toBe("copied:payload");
    });

    it("keeps a determined failure when error capture throws", async () => {
        obs.captureError.mockImplementationOnce(() => { throw new Error("provider down"); });
        writeText.mockRejectedValueOnce(new Error("denied"));
        await mount();
        const completion = await start("payload");
        await expect(completion.done).resolves.toBeUndefined();
        expect(shown()).toBe("failed:payload");
    });
});

describe("useClipboardResult — invalidation", () => {
    for (const outcome of ["success", "failure"] as const) {
        it(`C-I: a ${outcome} after invalidate() changes nothing and reports nothing`, async () => {
            await mount();
            const first = await start("payload");
            await act(async () => { await first.done; });
            expect(shown()).toBe("copied:payload");
            obs.trackEvent.mockClear();

            const pending = deferred();
            writeText.mockReturnValueOnce(pending.promise);
            const completion = await start("payload");
            await act(async () => latest().invalidate());
            expect(shown()).toBe("idle"); // synchronous return to neutral
            await settle(() => outcome === "success" ? pending.resolve() : pending.reject(new Error(SENTINEL)), completion);
            expect(shown()).toBe("idle");
            expect(obs.trackEvent).not.toHaveBeenCalled();
            expect(obs.captureError).not.toHaveBeenCalled();
        });
    }

    for (const outcome of ["success", "failure"] as const) {
        it(`J: a ${outcome} after unmount reports nothing and warns nothing`, async () => {
            await mount();
            const pending = deferred();
            writeText.mockReturnValueOnce(pending.promise);
            const completion = await start("payload");
            await act(async () => root.unmount());
            await act(async () => {
                if (outcome === "success") pending.resolve();
                else pending.reject(new Error(SENTINEL));
                await completion.done;
            });
            expect(obs.trackEvent).not.toHaveBeenCalled();
            expect(obs.captureError).not.toHaveBeenCalled();
            root = createRoot(host);
        });
    }

    it("M: a remounted instance starts idle and ignores the previous instance's attempt", async () => {
        await mount();
        const pending = deferred();
        writeText.mockReturnValueOnce(pending.promise);
        const completion = await start("payload");
        await act(async () => root.unmount());
        root = createRoot(host);
        await mount();
        expect(shown()).toBe("idle");
        await settle(pending.resolve, completion);
        expect(shown()).toBe("idle");
        expect(obs.trackEvent).not.toHaveBeenCalled();
    });

    it("Q: StrictMode effect cleanup and setup do not invalidate later copies", async () => {
        await mount(true);
        const completion = await start("header");
        await act(async () => { await completion.done; });
        expect(shown()).toBe("copied:header");
        expect(copiedEvents()).toHaveLength(1);
    });

    it("copying again after invalidation works for the new result", async () => {
        await mount();
        await act(async () => latest().invalidate());
        const completion = await start("payload", "new result");
        await act(async () => { await completion.done; });
        expect(shown()).toBe("copied:payload");
        expect(writeText).toHaveBeenLastCalledWith("new result");
    });
});

describe("useClipboardResult — concurrency policy: the latest attempt wins", () => {
    const orders = [
        { name: "older success cannot replace newer failure", older: "resolve", newer: "reject", expected: "failed:payload" },
        { name: "older failure cannot replace newer success", older: "reject", newer: "resolve", expected: "copied:payload" },
    ] as const;
    for (const order of orders) {
        it(`K: ${order.name}`, async () => {
            await mount();
            const older = deferred(), newer = deferred();
            writeText.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
            const olderCompletion = await start("payload");
            const newerCompletion = await start("payload");
            await settle(() => newer[order.newer](new Error("newer")), newerCompletion);
            expect(shown()).toBe(order.expected);
            await settle(() => older[order.older](new Error("older")), olderCompletion);
            expect(shown()).toBe(order.expected);
            const reported = copiedEvents().length + obs.captureError.mock.calls.length;
            expect(reported).toBe(1); // no duplicate or stale completion telemetry
        });
    }

    it("K: an older attempt settling first does not show a status for the pending newer attempt", async () => {
        await mount();
        const older = deferred(), newer = deferred();
        writeText.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
        const olderCompletion = await start("payload");
        const newerCompletion = await start("payload");
        await settle(older.resolve, olderCompletion);
        expect(shown()).toBe("idle");
        expect(obs.trackEvent).not.toHaveBeenCalled();
        await settle(newer.resolve, newerCompletion);
        expect(shown()).toBe("copied:payload");
        expect(copiedEvents()).toHaveLength(1);
    });

    it("L: different targets settling out of order leave only the latest target marked", async () => {
        await mount();
        const header = deferred(), payload = deferred();
        writeText.mockReturnValueOnce(header.promise).mockReturnValueOnce(payload.promise);
        const headerCompletion = await start("header", "header text");
        const payloadCompletion = await start("payload", "payload text");
        await settle(payload.resolve, payloadCompletion);
        await settle(header.resolve, headerCompletion);
        expect(shown()).toBe("copied:payload");
        expect(writeText.mock.calls).toEqual([["header text"], ["payload text"]]);
        expect(copiedEvents()).toHaveLength(1);
    });
});

describe("useClipboardResult — loading boundary", () => {
    it("imports only React and the observability facade, so it adds no tool, registry or routing code to any chunk", () => {
        const source = readFileSync(path.join(__dirname, "useClipboardResult.ts"), "utf8");
        const specifiers = [...source.matchAll(/^import\s[^;]*?from\s+"([^"]+)";/gm)].map(match => match[1]);
        expect(specifiers).toEqual(["react", "@/module/observability"]);
        expect(source).not.toMatch(/\bimport\s*\(/);
    });
});

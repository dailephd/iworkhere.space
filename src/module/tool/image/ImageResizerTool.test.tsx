/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageResizerTool } from "./ImageResizerTool";
import type { ResizerVariantRequest } from "./imageResizerVariants.client";
import type { ImageBatchOutcome } from "./imageBatch.client";
import type { ImageResult } from "./imageFormatCapabilities";

const operation = vi.hoisted(() => ({ track: vi.fn(), inspect: vi.fn(), resize: vi.fn(), format: vi.fn(), variants: vi.fn() }));
vi.mock("@/module/observability", () => ({ trackEvent: operation.track }));
vi.mock("./imageFile.client", () => ({
    ImageFileError: class extends Error {}, inspectImageFile: operation.inspect, readImageFileFormat: operation.format,
}));
vi.mock("./imageResizer.client", () => ({ resizeImage: operation.resize }));
vi.mock("./imageResizerVariants.client", () => ({ resizeImageVariants: operation.variants }));

let host: HTMLDivElement;
let root: Root;
const setQuery = vi.fn();
const createUrl = vi.fn();
const revokeUrl = vi.fn();

async function select() {
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { configurable: true, value: [new File(["private bytes"], "PRIVATE_NAME.jpg", { type: "image/jpeg" })] });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

async function submit() {
    await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
}

function button(name: string): HTMLButtonElement {
    return [...host.querySelectorAll("button")].find(control => control.textContent === name)!;
}

function completed(request: ResizerVariantRequest, status: "completed" | "cancelled" = "completed"): ImageResult<ImageBatchOutcome> {
    const blob = new Blob(["verified"], { type: "image/jpeg" });
    const variantId = request.variants[0].id;
    return { ok: true, value: { status, retainedBytes: blob.size, items: [{ id: variantId, ordinal: 0,
        outcome: { ok: true, value: { artifactId: variantId, variantId, sourceId: request.sourceId, blob,
            byteLength: blob.size, filename: "image-80x60.jpg", format: "jpeg",
            facts: { kind: "still-raster", format: "jpeg", dimensions: { width: 80, height: 60 } }, losses: [] } } }] } };
}

describe("Image Resizer local lifecycle and telemetry", () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        vi.stubGlobal("URL", { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
        let nextUrl = 0;
        createUrl.mockImplementation(() => `blob:local-${++nextUrl}`);
        operation.format.mockResolvedValue("jpeg");
        operation.inspect.mockResolvedValue({ width: 80, height: 60 });
        operation.resize.mockResolvedValue(new Blob(["output"], { type: "image/jpeg" }));
        host = document.createElement("div"); document.body.append(host); root = createRoot(host);
        await act(async () => root.render(createElement(ImageResizerTool, { toolId: "image-resizer", setQuery })));
    });
    afterEach(async () => {
        await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals();
    });

    it("emits one metadata-free attempt and success per successful resize and never opens or writes queries", async () => {
        expect(operation.track).not.toHaveBeenCalled();
        await select(); await submit(); await submit();
        expect(operation.track.mock.calls).toEqual([
            ["tool_interacted", { toolId: "image-resizer", slug: "image-resizer" }],
            ["tool_execution_attempted", { toolId: "image-resizer", slug: "image-resizer" }],
            ["tool_execution_succeeded", { toolId: "image-resizer", slug: "image-resizer" }],
            ["tool_execution_attempted", { toolId: "image-resizer", slug: "image-resizer" }],
            ["tool_execution_succeeded", { toolId: "image-resizer", slug: "image-resizer" }],
        ]);
        expect(setQuery).not.toHaveBeenCalled();
        expect(revokeUrl).toHaveBeenCalledWith("blob:local-2");
        expect(host.querySelector("a")?.getAttribute("download")).toBe("PRIVATE_NAME-80x60.jpg");
    });

    it("does not adopt a pending selection after Reset", async () => {
        let complete!: (value: { width: number; height: number }) => void;
        operation.inspect.mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
        await select();
        await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "Reset")!.click());
        await act(async () => complete({ width: 80, height: 60 }));
        expect(host.querySelector("img")).toBeNull();
        expect(createUrl).not.toHaveBeenCalled();
        expect(operation.track.mock.calls).toEqual([["tool_interacted", { toolId: "image-resizer", slug: "image-resizer" }]]);
        expect(host.querySelector<HTMLInputElement>('input[type="number"]')?.value).toBe("");
    });

    it("states the truthful quality semantics of the kept format and never offers a quality control (AUD-039)", async () => {
        await select();
        expect(host.querySelector<HTMLInputElement>('input[type="range"]')).toBeNull();
        expect(host.textContent).toContain("re-encoded at a fixed quality of 92; this tool has no quality setting.");
        expect(host.textContent).not.toContain("is lossless");
    });

    it("states that PNG output is lossless when the kept format is PNG (AUD-039)", async () => {
        operation.format.mockResolvedValue("png");
        await select();
        expect(host.querySelector<HTMLInputElement>('input[type="range"]')).toBeNull();
        expect(host.textContent).toContain("PNG output is lossless, so no quality setting applies.");
        expect(host.textContent).not.toContain("fixed quality of 92");
    });

    it("keeps failures recoverable and records only their identity", async () => {
        await select(); operation.resize.mockRejectedValueOnce(new Error("private browser details")); await submit();
        expect(host.querySelector('[role="alert"]')?.textContent).toContain("Couldn't resize this image");
        expect(host.textContent).not.toContain("private browser details");
        expect(operation.track.mock.calls).toEqual([
            ["tool_interacted", { toolId: "image-resizer", slug: "image-resizer" }],
            ["tool_execution_attempted", { toolId: "image-resizer", slug: "image-resizer" }],
            ["tool_execution_failed", { toolId: "image-resizer", slug: "image-resizer" }],
        ]); expect(setQuery).not.toHaveBeenCalled();
        expect(createUrl).toHaveBeenCalledTimes(1);
    });

    it("I09-T04 drops deferred variants and their telemetry after settings or Reset invalidation", async () => {
        await select();
        await act(async () => button("Advanced resize").click());
        const pending = Promise.withResolvers<ImageResult<ImageBatchOutcome>>();
        operation.variants.mockReturnValueOnce(pending.promise);
        await submit();
        const request = operation.variants.mock.lastCall![0] as ResizerVariantRequest;
        await act(async () => button("Add variant").click());
        expect(request.signal.aborted).toBe(true);
        await act(async () => pending.resolve(completed(request)));
        expect(host.querySelector("a[download]")).toBeNull();
        expect(createUrl).toHaveBeenCalledOnce();
        expect(operation.track.mock.calls.map(([name]) => name)).toEqual(["tool_interacted", "tool_execution_attempted"]);
        await act(async () => button("Reset").click());
        expect(revokeUrl).toHaveBeenCalledWith("blob:local-1");
    });

    it("I09-T03/T04 keeps accepted variants on explicit cancel and gates partial ZIP on acknowledgment", async () => {
        await select();
        await act(async () => button("Advanced resize").click());
        operation.variants.mockImplementationOnce(async (request: ResizerVariantRequest) => {
            await new Promise<void>(resolve => request.signal.addEventListener("abort", () => resolve(), { once: true }));
            return completed(request, "cancelled");
        });
        await submit();
        await act(async () => button("Cancel").click());
        expect(host.querySelector("a[download]")?.getAttribute("download")).toBe("image-80x60.jpg");
        expect(button("Download ZIP").disabled).toBe(true);
        const acknowledgement = [...host.querySelectorAll("label")].find(label => label.textContent?.includes("Download successful variants only"));
        await act(async () => acknowledgement!.querySelector("input")!.click());
        expect(button("Download ZIP").disabled).toBe(false);
        expect(operation.track.mock.calls.map(([name]) => name)).toEqual(["tool_interacted", "tool_execution_attempted"]);
        await act(async () => button("Basic resize").click());
        expect(revokeUrl).toHaveBeenCalledWith("blob:local-2");
    });

    it("I09-T04 drops a replaced source job and releases accepted URLs on unmount", async () => {
        await select();
        await act(async () => button("Advanced resize").click());
        const previous = Promise.withResolvers<ImageResult<ImageBatchOutcome>>();
        operation.variants.mockReturnValueOnce(previous.promise);
        await submit();
        const request = operation.variants.mock.lastCall![0] as ResizerVariantRequest;
        await select();
        expect(request.signal.aborted).toBe(true);
        await act(async () => previous.resolve(completed(request)));
        expect(createUrl).toHaveBeenCalledTimes(2);
        expect(host.querySelector("a[download]")).toBeNull();
        operation.variants.mockImplementationOnce(async (next: ResizerVariantRequest) => {
            expect(next.sourceId).not.toBe(request.sourceId);
            return completed(next);
        });
        await submit();
        expect(host.querySelector("a[download]")?.getAttribute("href")).toBe("blob:local-3");
        await act(async () => root.render(null));
        expect(revokeUrl).toHaveBeenCalledWith("blob:local-1");
        expect(revokeUrl).toHaveBeenCalledWith("blob:local-2");
        expect(revokeUrl).toHaveBeenCalledWith("blob:local-3");
        expect(operation.track.mock.calls.filter(([name]) => name === "tool_execution_succeeded")).toHaveLength(1);
    });
});

/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImageCompressorTool } from "./ImageCompressorTool";
import type { AdvancedCompressionRequest } from "./imageCompressorAdvanced.client";
import type { ImageResult } from "./imageFormatCapabilities";
import type { VerifiedArtifact } from "./imageOutputVerification.client";

const operation = vi.hoisted(() => ({ track: vi.fn(), inspect: vi.fn(), compress: vi.fn(), format: vi.fn(), advanced: vi.fn() }));
vi.mock("@/module/observability", () => ({ trackEvent: operation.track }));
vi.mock("./imageFile.client", () => ({
    ImageFileError: class extends Error {}, inspectImageFile: operation.inspect, readImageFileFormat: operation.format,
}));
vi.mock("./imageCompressor.client", () => ({ compressImage: operation.compress }));
vi.mock("./imageCompressorAdvanced.client", () => ({ compressAdvancedImage: operation.advanced }));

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

async function changeSelect(label: string, value: string) {
    const select = host.querySelector<HTMLSelectElement>('select[aria-label="' + label + '"]')!;
    await act(async () => { select.value = value; select.dispatchEvent(new Event("change", { bubbles: true })); });
}

function encoded(request: AdvancedCompressionRequest, byteLength = 3): ImageResult<VerifiedArtifact> {
    const { sourceId, variantId, options } = request;
    const blob = new Blob([new Uint8Array(byteLength)]);
    return { ok: true, value: { artifactId: sourceId + String(variantId), sourceId, variantId, blob, byteLength,
        filename: "result." + (options.format === "jpeg" ? "jpg" : options.format), format: options.format, losses: [],
        facts: { kind: "still-raster", format: options.format, dimensions: { width: 80, height: 60 } } } };
}

describe("Image Compressor local lifecycle and telemetry", () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        vi.stubGlobal("URL", { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
        let nextUrl = 0;
        createUrl.mockImplementation(() => `blob:local-${++nextUrl}`);
        operation.format.mockResolvedValue("jpeg");
        operation.inspect.mockResolvedValue({ width: 80, height: 60 });
        operation.compress.mockResolvedValue(new Blob(["output"], { type: "image/jpeg" }));
        host = document.createElement("div"); document.body.append(host); root = createRoot(host);
        await act(async () => root.render(createElement(ImageCompressorTool, { toolId: "image-compressor", setQuery })));
    });
    afterEach(async () => {
        await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals();
    });

    it("emits exactly one metadata-free event per successful compress and never opens or writes queries", async () => {
        expect(operation.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
        await select(); await submit(); await submit();
        expect(operation.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([
            ["tool_execution_succeeded", { toolId: "image-compressor", slug: "image-compressor" }],
            ["tool_execution_succeeded", { toolId: "image-compressor", slug: "image-compressor" }],
        ]);
        expect(setQuery).not.toHaveBeenCalled();
        expect(revokeUrl).toHaveBeenCalledWith("blob:local-2");
        expect(host.querySelector("a")?.getAttribute("download")).toBe("PRIVATE_NAME-compressed.jpg");
    });

    it("reports no reduction without a result URL but emits one safe completed-execution event", async () => {
        await select(); operation.compress.mockResolvedValueOnce(new Blob(["a candidate larger than the source"], { type: "image/jpeg" })); await submit();
        expect(host.textContent).toContain("No smaller file produced");
        expect(host.querySelector("a")).toBeNull();
        expect(createUrl).toHaveBeenCalledTimes(1);
        expect(operation.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", { toolId: "image-compressor", slug: "image-compressor" }]]);
        expect(setQuery).not.toHaveBeenCalled();
    });

    it("does not adopt or track a stale encode after Reset", async () => {
        await select();
        let complete!: (value: Blob) => void;
        operation.compress.mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
        await submit();
        await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "Reset")!.click());
        await act(async () => complete(new Blob(["small"], { type: "image/jpeg" })));
        expect(host.querySelector("img")).toBeNull();
        expect(operation.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
        expect(createUrl).toHaveBeenCalledTimes(1);
        expect(revokeUrl).toHaveBeenCalledWith("blob:local-1");
    });

    it("does not adopt a pending selection after Reset", async () => {
        let complete!: (value: { width: number; height: number }) => void;
        operation.inspect.mockReturnValueOnce(new Promise(resolve => { complete = resolve; }));
        await select();
        await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "Reset")!.click());
        await act(async () => complete({ width: 80, height: 60 }));
        expect(host.querySelector("img")).toBeNull();
        expect(createUrl).not.toHaveBeenCalled();
        expect(operation.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
        expect(host.querySelector<HTMLInputElement>('input[type="range"]')).toBeNull();
    });

    it("keeps unexpected browser operation failures recoverable without telemetry or query writes", async () => {
        await select(); operation.compress.mockRejectedValueOnce(new Error("private browser details")); await submit();
        expect(host.querySelector('[role="alert"]')?.textContent).toContain("Couldn't compress this image");
        expect(host.textContent).not.toContain("private browser details");
        expect(operation.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]); expect(setQuery).not.toHaveBeenCalled();
        expect(createUrl).toHaveBeenCalledTimes(1);
    });

    it("I10-T05 invalidates a comparison on mode change and drains before reusing resources", async () => {
        await select();
        await changeSelect("Compression mode", "compare");
        const pending = Promise.withResolvers<ImageResult<VerifiedArtifact>>();
        operation.advanced.mockReturnValueOnce(pending.promise);
        await submit();
        const request = operation.advanced.mock.lastCall![0] as AdvancedCompressionRequest;
        await changeSelect("Compression mode", "quality");
        expect(request.signal.aborted).toBe(true);
        const submitButton = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
        expect(submitButton.disabled).toBe(true);
        await submit();
        expect(operation.compress).not.toHaveBeenCalled();
        await act(async () => pending.resolve(encoded(request)));
        expect(host.querySelector("a[download]")).toBeNull();
        expect(createUrl).toHaveBeenCalledOnce();
        expect(submitButton.disabled).toBe(false);
        expect(operation.track.mock.calls.map(([name]) => name)).toEqual(["tool_interacted", "tool_execution_attempted"]);
    });

    it("I10-T04 rejects an oversized aggregate before decode or compress", async () => {
        await changeSelect("Compression mode", "batch");
        const picker = host.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
        Object.defineProperty(picker, "files", { configurable: true, value: [
            new File([new Uint8Array(26_214_400)], "one.png"), new File(["x"], "two.png"),
        ] });
        await act(async () => picker.dispatchEvent(new Event("change", { bubbles: true })));
        expect(host.querySelector('[role="alert"]')?.textContent).toContain("25 MiB");
        expect(operation.inspect).not.toHaveBeenCalled();
        expect(operation.advanced).not.toHaveBeenCalled();
    });

    it("I10-T05 drains obsolete native work before decoding the replacement preview", async () => {
        await select();
        await changeSelect("Compression mode", "compare");
        const pending = Promise.withResolvers<ImageResult<VerifiedArtifact>>();
        operation.advanced.mockReturnValueOnce(pending.promise);
        await submit();
        const request = operation.advanced.mock.lastCall![0] as AdvancedCompressionRequest;
        await select();
        expect(request.signal.aborted).toBe(true);
        expect(operation.inspect).toHaveBeenCalledOnce();
        await act(async () => pending.resolve(encoded(request)));
        expect(operation.inspect).toHaveBeenCalledTimes(2);
        expect(host.querySelector("a[download]")).toBeNull();
        expect(createUrl).toHaveBeenCalledTimes(2);
        expect(operation.track.mock.calls.map(([name]) => name)).toEqual(["tool_interacted", "tool_execution_attempted"]);
    });

    it("I10-T04 keeps a no-reduction batch result as facts and gates ZIP for the eligible result", async () => {
        await changeSelect("Compression mode", "batch");
        await changeSelect("Output format", "jpeg");
        const picker = host.querySelector<HTMLInputElement>('input[type="file"][multiple]')!;
        Object.defineProperty(picker, "files", { configurable: true, value: [
            new File(["original first"], "same.png"), new File(["x"], "same.png"),
        ] });
        await act(async () => picker.dispatchEvent(new Event("change", { bubbles: true })));
        operation.advanced.mockImplementation(async (request: AdvancedCompressionRequest) => encoded(request));
        await submit();
        expect(host.textContent).toContain("No smaller file produced");
        expect(host.querySelectorAll("a[download]")).toHaveLength(1);
        expect(createUrl).toHaveBeenCalledOnce();
        expect([...host.querySelectorAll("button")].find(button => button.textContent === "Download ZIP")?.disabled).toBe(true);
        expect(operation.track.mock.calls.filter(([name]) => name === "tool_execution_succeeded")).toHaveLength(1);
    });

    it("R13-P04 shows a default-on option only for PNG byte targets", async () => {
        const option = () => [...host.querySelectorAll("label")].find(label => label.textContent?.trim() ===
            "Try lossless PNG optimization")?.querySelector("input");
        expect(option()).toBeUndefined();
        await changeSelect("Compression mode", "target");
        expect(option()).toBeUndefined();
        await changeSelect("Output format", "png");
        expect(option()?.checked).toBe(true);
        await act(async () => option()!.click());
        expect(option()?.checked).toBe(false);
        await changeSelect("Compression mode", "compare");
        expect(option()).toBeUndefined();
    });
});

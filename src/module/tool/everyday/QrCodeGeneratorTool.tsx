"use client";

import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import { QR_MAX_PAYLOAD_BYTES } from "./qrCodeInput";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { captureError } from "@/module/observability";

const slug = "qr-code-generator";
const PNG_ERROR = "Could not prepare the QR code PNG.";
const GENERATE_ERROR = "Could not generate the QR code.";
const PREVIEW_SIZE = 512;
const PNG_DATA_URL_PREFIX = "data:image/png;base64,";

// The PNG is encoded synchronously: canvas.toBlob() is scheduled on browser idle periods and can
// take seconds to call back when the page's main thread stays busy, which delayed the preview.
function encodePng(canvas: HTMLCanvasElement): Blob | null {
    try {
        const dataUrl = canvas.toDataURL("image/png");
        if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) return null;
        const binary = atob(dataUrl.slice(PNG_DATA_URL_PREFIX.length));
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        return new Blob([bytes], { type: "image/png" });
    } catch {
        return null;
    }
}

// qrCode.ts (and its uqr encoder) is loaded through a dynamic import so the encoder stays out of
// the client code every other route loads; it is requested only when this component renders.
let qrCodeModulePromise: Promise<typeof import("./qrCode")> | undefined;

function loadQrCodeModule() {
    qrCodeModulePromise ??= import("./qrCode").catch((error: unknown) => {
        qrCodeModulePromise = undefined;
        throw error;
    });
    return qrCodeModulePromise;
}

export function QrCodeGeneratorTool({ toolId }: ToolComponentProp) {
    const measurement = useToolMeasurement(toolId, slug);
    const [input, setInput] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const generation = useRef(0);
    const currentUrl = useRef<string | null>(null);

    const discardResult = useCallback(() => {
        generation.current += 1;
        if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
        currentUrl.current = null;
        setDownloadUrl(null);
        setError(null);
    }, []);

    useEffect(() => () => {
        generation.current += 1;
        if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
        currentUrl.current = null;
    }, []);

    // Warm the local encoder chunk once the QR tool is on screen; a failure here is retried on Generate.
    useEffect(() => {
        loadQrCodeModule().catch(() => undefined);
    }, []);

    const handleInputChange = useCallback((value: string) => {
        discardResult();
        setInput(value);
    }, [discardResult]);

    const handleGenerate = useCallback(async () => {
        measurement.interact();
        if (input.length === 0) return;
        discardResult();
        const ticket = generation.current;
        const admitted = input.length <= QR_MAX_PAYLOAD_BYTES &&
            new TextEncoder().encode(input).length <= QR_MAX_PAYLOAD_BYTES;
        if (admitted) measurement.attempt();

        let qrCode: typeof import("./qrCode");
        try {
            qrCode = await loadQrCodeModule();
        } catch (e) {
            if (ticket !== generation.current) return;
            if (admitted) measurement.fail();
            captureError(e, { toolId, boundary: "QrCodeGeneratorTool.loadQrCodeModule" });
            setError(GENERATE_ERROR);
            return;
        }
        if (ticket !== generation.current) return;

        const result = qrCode.generateQrRaster(input);
        if (!result.ok) {
            if (admitted) measurement.fail();
            setError(result.error.message);
            return;
        }

        const { raster } = result;
        const canvas = document.createElement("canvas");
        canvas.width = raster.width;
        canvas.height = raster.height;
        const context = canvas.getContext("2d");
        if (!context) {
            if (admitted) measurement.fail();
            setError(PNG_ERROR);
            return;
        }
        const image = context.createImageData(raster.width, raster.height);
        image.data.set(raster.data);
        context.putImageData(image, 0, 0);

        const blob = encodePng(canvas);
        if (!blob) {
            if (admitted) measurement.fail();
            setError(PNG_ERROR);
            return;
        }
        const url = URL.createObjectURL(blob);
        currentUrl.current = url;
        setDownloadUrl(url);
        if (admitted) measurement.succeed();
    }, [input, toolId, discardResult, measurement]);

    const handleReset = useCallback(() => {
        discardResult();
        setInput("");
        inputRef.current?.focus();
    }, [discardResult]);

    const buttonClass = "tool-action-secondary";
    const primaryClass = "tool-action-primary";

    return (
        <ToolSurface kind="work" aria-label="QR code generator" className="flex flex-col gap-4 space-y-0">
            <div className="flex min-w-0 flex-col gap-2">
                <label htmlFor="qr-input" className="text-sm font-medium text-[var(--text)]">
                    Text or URL
                </label>
                <textarea
                    id="qr-input"
                    ref={inputRef}
                    value={input}
                    onChange={(e) => { measurement.interact(); handleInputChange(e.target.value); }}
                    placeholder="Type text or paste a URL here..."
                    spellCheck={false}
                    autoComplete="off"
                    autoCapitalize="off"
                    aria-invalid={error ? true : undefined}
                    className="tool-control h-40 resize-y text-sm"
                />
            </div>

            <div role="alert" className="min-h-0">
                {error && <p data-tone="error" className="tool-feedback text-sm">{error}</p>}
            </div>

            <div className="flex flex-wrap gap-3">
                <button type="button" onClick={handleGenerate} disabled={input.length === 0} className={primaryClass}>
                    Generate QR code
                </button>
                {downloadUrl && (
                    <a href={downloadUrl} download="qr-code.png" onClick={event => {
                        if (!event.defaultPrevented && currentUrl.current === downloadUrl) measurement.download();
                    }} className="tool-action-primary">
                        Download PNG
                    </a>
                )}
                <button type="button" onClick={handleReset} className={buttonClass}>
                    Reset
                </button>
            </div>

            {downloadUrl && (
                <ToolSurface kind="preview" aria-label="QR code preview" className="flex justify-center p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element -- local blob URL; next/image cannot optimize it */}
                    <img
                        src={downloadUrl}
                        alt="Generated QR code preview"
                        width={PREVIEW_SIZE}
                        height={PREVIEW_SIZE}
                        className="h-auto w-full max-w-xs"
                    />
                </ToolSurface>
            )}
        </ToolSurface>
    );
}

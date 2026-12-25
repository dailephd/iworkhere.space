import {
    BACKGROUND_REMOVAL_DECODE_OPTIONS, BACKGROUND_REMOVAL_ENVELOPE, encodeBackgroundRemovalPng, readBackgroundRemovalHeader,
    sameBackgroundRemovalDimension, validateBackgroundRemovalSource, verifyBackgroundRemovalPng, yieldBackgroundRemovalTask,
} from "./backgroundRemoval";
import { imageFileBasename } from "./imageFile";
import type { ImageDimensions, ImageResult } from "./imageFormatCapabilities";
import { planGeometry, type GeometryRect } from "./imageGeometry";
import { subjectBounds, type MaskSession } from "./imageMask";
import { verifyImageOutput, type VerifiedArtifact } from "./imageOutputVerification.client";
import { readNativeRasterOutput } from "./imageRasterCodec.client";

type Rgb = readonly [number, number, number];
export type CutoutBackground = { kind: "transparent" } | { kind: "solid"; rgb: Rgb }
    | { kind: "image"; file: File; fit: "cover" | "contain"; fillRgb: Rgb };
export type CutoutFraming = { kind: "source" } | { kind: "box"; width: number; height: number; margin: number; allowUpscale: boolean };
export type CutoutExportOptions = { background: CutoutBackground; framing: CutoutFraming };
export interface CutoutExportIdentity { artifactId: string; filename: string }
interface CutoutFrame { dimensions: ImageDimensions; source: GeometryRect; destination: GeometryRect }
const ENVELOPE = BACKGROUND_REMOVAL_ENVELOPE;

function validRgb(rgb: Rgb): boolean {
    return Array.isArray(rgb) && rgb.length === 3 && [rgb[0], rgb[1], rgb[2]].every(value => Number.isInteger(value) && value >= 0 && value <= 255);
}

export function planCutoutFrame(session: MaskSession, framing: CutoutFraming): ImageResult<CutoutFrame> {
    const source = { x: 0, y: 0, width: session.width, height: session.height };
    if (framing.kind === "source") return { ok: true, value: { dimensions: source, source, destination: source } };
    const { width, height, margin, allowUpscale } = framing;
    const dimensions = { width, height };
    if (!Number.isFinite(margin) || margin < 0 || margin > 0.45 || typeof allowUpscale !== "boolean") return { ok: false, code: "invalid-option" };
    if (validateBackgroundRemovalSource(dimensions, null, ENVELOPE).kind === "failure") return { ok: false, code: "resource-limit" };
    const bounds = subjectBounds(session);
    if (!bounds) return { ok: false, code: "no-object" };
    const inner = { width: Math.max(1, Math.floor(width * (1 - 2 * margin))), height: Math.max(1, Math.floor(height * (1 - 2 * margin))) };
    const fit = planGeometry(bounds, { mode: "fit", target: inner, noUpscale: !allowUpscale });
    if (!fit.ok) return fit;
    const size = fit.value.outputDims;
    return { ok: true, value: { dimensions, source: bounds, destination: {
        x: Math.floor((width - size.width) / 2), y: Math.floor((height - size.height) / 2), ...size,
    } } };
}

function effectiveAlpha(session: MaskSession, pixel: number): number {
    return Math.round(session.sourceRgba[pixel * 4 + 3] * session.current[pixel] / 255);
}

function composite(output: Uint8ClampedArray, index: number, r: number, g: number, b: number, alpha: number, opaque: boolean) {
    if (!opaque) {
        output[index] = r;
        output[index + 1] = g;
        output[index + 2] = b;
        output[index + 3] = alpha;
        return;
    }
    const inverse = 255 - alpha;
    output[index] = Math.round((r * alpha + output[index] * inverse) / 255);
    output[index + 1] = Math.round((g * alpha + output[index + 1] * inverse) / 255);
    output[index + 2] = Math.round((b * alpha + output[index + 2] * inverse) / 255);
    output[index + 3] = 255;
}

async function decodeBackground(background: Extract<CutoutBackground, { kind: "image" }>, dimensions: ImageDimensions,
    signal: AbortSignal): Promise<ImageResult<Uint8ClampedArray>> {
    let bitmap: ImageBitmap | undefined;
    let canvas: OffscreenCanvas | undefined;
    let decoding = true;
    try {
        const header = await readBackgroundRemovalHeader(background.file, ENVELOPE, signal);
        if (signal.aborted) return { ok: false, code: "cancelled" };
        if (header.kind === "failure") return { ok: false, code: header.code === "dimension" || header.code === "source-limit"
            ? "resource-limit" : "unsupported-format" };
        bitmap = await createImageBitmap(background.file, BACKGROUND_REMOVAL_DECODE_OPTIONS);
        if (signal.aborted) return { ok: false, code: "cancelled" };
        if (!sameBackgroundRemovalDimension(header.dimension, bitmap)) return { ok: false, code: "decode-failed" };
        const geometry = planGeometry(header.dimension, { mode: background.fit === "cover" ? "crop" : "pad", target: dimensions, noUpscale: false });
        if (!geometry.ok) return geometry;
        decoding = false;
        canvas = new OffscreenCanvas(dimensions.width, dimensions.height);
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context || !sameBackgroundRemovalDimension(canvas, dimensions)) return { ok: false, code: "resource-limit" };
        context.fillStyle = `rgb(${background.fillRgb.join(" ")})`;
        context.fillRect(0, 0, dimensions.width, dimensions.height);
        const { sourceRect: from, destinationRect: to } = geometry.value;
        context.drawImage(bitmap, from.x, from.y, from.width, from.height, to.x, to.y, to.width, to.height);
        return { ok: true, value: context.getImageData(0, 0, dimensions.width, dimensions.height).data };
    } catch {
        return { ok: false, code: signal.aborted ? "cancelled" : decoding ? "decode-failed" : "resource-limit" };
    } finally {
        bitmap?.close();
        if (canvas) canvas.width = canvas.height = 0;
    }
}

export async function renderCutout(session: MaskSession, options: CutoutExportOptions, signal: AbortSignal):
    Promise<ImageResult<{ rgba: Uint8ClampedArray; dimensions: ImageDimensions }>> {
    if (signal.aborted) return { ok: false, code: "cancelled" };
    if (validateBackgroundRemovalSource(session, session.sourceRgba.byteLength, ENVELOPE).kind === "failure"
        || session.current.length !== session.width * session.height) return { ok: false, code: "invalid-source" };
    const { background, framing } = options;
    if ((background.kind === "solid" && !validRgb(background.rgb)) || (background.kind === "image" &&
        (!validRgb(background.fillRgb) || !(background.file instanceof File) || !["cover", "contain"].includes(background.fit)))) {
        return { ok: false, code: "invalid-option" };
    }
    const frame = planCutoutFrame(session, framing);
    if (!frame.ok) return frame;
    if (framing.kind === "source" && !subjectBounds(session)) return { ok: false, code: "no-object" };
    const { dimensions, source, destination } = frame.value;
    let rgba: Uint8ClampedArray;
    if (background.kind === "image") {
        const decoded = await decodeBackground(background, dimensions, signal);
        if (!decoded.ok) return decoded;
        rgba = decoded.value;
    } else {
        try { rgba = new Uint8ClampedArray(dimensions.width * dimensions.height * 4); }
        catch { return { ok: false, code: "resource-limit" }; }
        if (background.kind === "solid") {
            const [r, g, b] = background.rgb;
            for (let i = 0; i < rgba.length; i += 4) {
                rgba[i] = r;
                rgba[i + 1] = g;
                rgba[i + 2] = b;
                rgba[i + 3] = 255;
            }
        }
    }
    const opaque = background.kind !== "transparent";
    const rgbaSource = session.sourceRgba;
    const resampling = source.width !== destination.width || source.height !== destination.height;
    for (let y = 0; y < destination.height; y++) {
        if (y % 128 === 0) {
            if (y) await yieldBackgroundRemovalTask();
            if (signal.aborted) return { ok: false, code: "cancelled" };
        }
        const dy = dimensions.width * (destination.y + y) + destination.x;
        const sy = Math.max(0, Math.min(source.height - 1, (y + 0.5) * source.height / destination.height - 0.5));
        const y0 = source.y + Math.floor(sy);
        const y1 = Math.min(source.y + source.height - 1, y0 + 1);
        const fy = sy - Math.floor(sy);
        for (let x = 0; x < destination.width; x++) {
            if (!resampling) {
                const pixel = (source.y + y) * session.width + source.x + x;
                const i = pixel * 4;
                composite(rgba, (dy + x) * 4, rgbaSource[i], rgbaSource[i + 1], rgbaSource[i + 2], effectiveAlpha(session, pixel), opaque);
                continue;
            }
            const sx = Math.max(0, Math.min(source.width - 1, (x + 0.5) * source.width / destination.width - 0.5));
            const x0 = source.x + Math.floor(sx);
            const x1 = Math.min(source.x + source.width - 1, x0 + 1);
            const fx = sx - Math.floor(sx);
            const a = y0 * session.width + x0, b = y0 * session.width + x1;
            const c = y1 * session.width + x0, d = y1 * session.width + x1;
            const wa = (1 - fx) * (1 - fy) * effectiveAlpha(session, a);
            const wb = fx * (1 - fy) * effectiveAlpha(session, b);
            const wc = (1 - fx) * fy * effectiveAlpha(session, c);
            const wd = fx * fy * effectiveAlpha(session, d);
            const alpha = wa + wb + wc + wd;
            if (alpha === 0) continue;
            const color = (channel: number) => (rgbaSource[a * 4 + channel] * wa + rgbaSource[b * 4 + channel] * wb
                + rgbaSource[c * 4 + channel] * wc + rgbaSource[d * 4 + channel] * wd) / alpha;
            composite(rgba, (dy + x) * 4, Math.round(color(0)), Math.round(color(1)), Math.round(color(2)), Math.round(alpha), opaque);
        }
    }
    return { ok: true, value: { rgba, dimensions } };
}

export async function composeCutout(session: MaskSession, options: CutoutExportOptions, signal: AbortSignal,
    identity: CutoutExportIdentity): Promise<ImageResult<VerifiedArtifact>> {
    const revision = session.revision;
    try {
        const rendered = await renderCutout(session, options, signal);
        if (!rendered.ok) return rendered;
        if (signal.aborted || revision !== session.revision) return { ok: false, code: "cancelled" };
        const { rgba, dimensions } = rendered.value;
        const png = await encodeBackgroundRemovalPng(rgba, dimensions, ENVELOPE, () => new CompressionStream("deflate"), signal);
        if (signal.aborted) return { ok: false, code: "cancelled" };
        if (png.kind === "failure") return { ok: false, code: png.code === "output-limit" ? "resource-limit" : "encode-failed" };
        const verified = await verifyBackgroundRemovalPng(png.blob, dimensions, ENVELOPE, signal);
        if (signal.aborted || revision !== session.revision) return { ok: false, code: "cancelled" };
        if (verified.kind === "failure") return { ok: false, code: "verification-failed" };
        return await verifyImageOutput({
            artifactId: identity.artifactId, sourceId: session.sourceId, blob: verified.blob,
            filename: `${imageFileBasename(identity.filename)}-background-removed.png`,
            expected: { kind: "still-raster", format: "png", dimensions },
            losses: ["metadata-not-preserved", ...(options.framing.kind === "box" ? ["geometric-resampling"] : [])], signal,
        }, readNativeRasterOutput);
    } catch {
        return { ok: false, code: signal.aborted ? "cancelled" : "encode-failed" };
    }
}

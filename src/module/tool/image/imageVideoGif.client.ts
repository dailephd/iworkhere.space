import { createGifSequence, type EditableGifFrame } from "./imageAnimation";
import type { GifEditorInput } from "./imageAnimationConverter.client";
import type { ImageResult } from "./imageFormatCapabilities";
import { decodeMp4Clip } from "./imageMp4Decode.client";
import type { Mp4Inventory } from "./imageMp4";
import { digestAnimationPixels } from "./imageOutputVerification.client";
import { encodeNativeRaster, type RasterFrame } from "./imageRasterCodec.client";
import type { VideoClipPlan } from "./imageVideoClip";

export interface AdmittedVideo {
    readonly file: File;
    readonly inventory: Mp4Inventory;
}

interface PreparedPicture {
    readonly blob: Blob;
    readonly pixels: string;
}

export interface VideoGifSource extends AdmittedVideo {
    readonly kind: "video";
    readonly plan: VideoClipPlan;
    readonly pictures: ReadonlyMap<number, PreparedPicture>;
}

export async function prepareVideoGif(video: AdmittedVideo, plan: VideoClipPlan, signal: AbortSignal): Promise<ImageResult<GifEditorInput>> {
    const { file, inventory } = video;
    const { sourceId, width, height, trackId } = inventory;
    if (sourceId !== plan.sourceId || trackId !== plan.trackId) return { ok: false, code: "protocol-failed" };
    const pictures = new Map<number, PreparedPicture>();
    let bytes = 0;
    const decoded = await decodeMp4Clip(file, inventory, plan, signal, async (sample, raster) => {
        const proof = await digestAnimationPixels(raster.rgba);
        if (proof.alpha) return { ok: false, code: "protocol-failed" };
        const image = await encodeNativeRaster(raster, { format: "png" }, signal);
        if (!image.ok) return image;
        bytes += image.value.size;
        // Bound the compressed cache by the validated selected RGBA area
        // plus room for PNG structure and compression overhead.
        if (bytes > width * height * 4 * pictures.size + width * height * 4 + (pictures.size + 1) * 65_536) {
            return { ok: false, code: "resource-limit" };
        }
        pictures.set(sample, { blob: image.value, pixels: proof.pixels });
        return { ok: true, value: undefined };
    });
    if (!decoded.ok || signal.aborted) return decoded.ok ? { ok: false, code: "cancelled" } : decoded;
    if (plan.frames.some(frame => !pictures.has(frame.sample))) return { ok: false, code: "protocol-failed" };
    return { ok: true, value: { source: { kind: "video", ...video, plan, pictures },
        sequence: createGifSequence(sourceId, "animated", width, height, plan.frames.map((frame, sourceOrdinal) => ({
            sourceId, sourceOrdinal, centiseconds: frame.centiseconds,
        })), { kind: "infinite", original: 0 }) } };
}

export async function readVideoGifFrame(source: VideoGifSource, frame: EditableGifFrame,
    signal: AbortSignal): Promise<ImageResult<RasterFrame>> {
    const slot = source.plan.frames[frame.sourceOrdinal];
    const picture = slot && source.pictures.get(slot.sample);
    if (!picture || frame.sourceId !== source.inventory.sourceId) return { ok: false, code: "protocol-failed" };
    if (signal.aborted) return { ok: false, code: "cancelled" };
    const { width, height } = source.inventory;
    let bitmap: ImageBitmap | undefined;
    try {
        bitmap = await createImageBitmap(picture.blob);
        if (signal.aborted) return { ok: false, code: "cancelled" };
        if (bitmap.width !== width || bitmap.height !== height) return { ok: false, code: "protocol-failed" };
        const canvas = new OffscreenCanvas(width, height);
        const context = canvas.getContext("2d", { alpha: false, colorSpace: "srgb", willReadFrequently: true });
        if (!context) return { ok: false, code: "runtime-unavailable" };
        context.drawImage(bitmap, 0, 0);
        const rgba = context.getImageData(0, 0, width, height).data;
        canvas.width = 0;
        canvas.height = 0;
        const proof = await digestAnimationPixels(rgba);
        if (signal.aborted) return { ok: false, code: "cancelled" };
        return proof.pixels === picture.pixels ? { ok: true, value: { width, height, rgba, color: "srgb-8bit",
            orientation: "normalized" } } : { ok: false, code: "verification-failed" };
    } catch { return { ok: false, code: signal.aborted ? "cancelled" : "decode-failed" }; }
    finally { bitmap?.close(); }
}

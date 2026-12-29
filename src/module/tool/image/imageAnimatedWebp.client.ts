
import { animationLimit, validGifCanvas } from "./imageAnimation";
import { inspectEncodedStillWebp, webpChunk, writeWebp24 } from "./imageAnimatedWebp";
import type { AnimationTiming } from "./imageAnimationTiming";
import type { ImageResult } from "./imageFormatCapabilities";
import { encodeNativeRaster, type RasterFrame } from "./imageRasterCodec.client";

interface WebpWriteRequest {
    readonly width: number;
    readonly height: number;
    readonly quality: number;
    readonly timing: Extract<AnimationTiming, { ok: true }>;
    readonly signal: AbortSignal;
    frame(ordinal: number): Promise<ImageResult<RasterFrame>>;
    expected(ordinal: number, pixels: Uint8ClampedArray): Promise<void>;
}

interface WebpEncoding {
    readonly blob: Blob;
    readonly changed: number;
    readonly colorError: number;
}

async function readStillPixels(bytes: Uint8Array<ArrayBuffer>, width: number, height: number, signal: AbortSignal) {
    const reader = new ImageDecoder({ data: bytes, type: "image/webp", preferAnimation: false });
    const cancel = () => reader.close();
    signal.addEventListener("abort", cancel, { once: true });
    try {
        await reader.tracks.ready;
        const track = reader.tracks.selectedTrack;
        if (track?.animated || track?.frameCount !== 1) throw new Error("Unexpected still WebP track");
        const { image, complete } = await reader.decode({ completeFramesOnly: true });
        try {
            if (!complete || image.codedWidth !== width || image.codedHeight !== height ||
                image.displayWidth !== width || image.displayHeight !== height) throw new Error("Unexpected still WebP frame");
            const pixels = new Uint8ClampedArray(width * height * 4);
            await image.copyTo(pixels, { format: "RGBA", layout: [{ offset: 0, stride: width * 4 }], colorSpace: "srgb" });
            signal.throwIfAborted();
            return pixels;
        } finally {
            image.close();
        }
    } finally {
        signal.removeEventListener("abort", cancel);
        if (!signal.aborted) reader.close();
    }
}

export async function encodeAnimatedWebp({ width, height, quality, timing, signal, frame, expected }:
    WebpWriteRequest): Promise<ImageResult<WebpEncoding>> {
    if (!validGifCanvas(width, height) || timing.delays.length < 2 || timing.delays.length > animationLimit.frames ||
        width * height * timing.delays.length > animationLimit.displayed) return { ok: false, code: "resource-limit" };
    try {
        if (typeof ImageDecoder === "undefined" || !await ImageDecoder.isTypeSupported("image/webp")) {
            return { ok: false, code: "runtime-unavailable" };
        }
        const frames: Uint8Array<ArrayBuffer>[] = [];
        let size = 44;
        let changed = 0;
        let colorError = 0;
        let alpha = false;
        for (const [ordinal, delay] of timing.delays.entries()) {
            signal.throwIfAborted();
            if (delay.format !== "webp") return { ok: false, code: "protocol-failed" };
            const image = await frame(ordinal);
            if (!image.ok) return image;
            const encoded = await encodeNativeRaster(image.value, { format: "webp", quality }, signal);
            if (!encoded.ok) return encoded;
            if (encoded.value.type !== "image/webp" || encoded.value.size > animationLimit.output - size) {
                return { ok: false, code: encoded.value.type === "image/webp" ? "resource-limit" : "runtime-unavailable" };
            }
            const bytes = new Uint8Array(await encoded.value.arrayBuffer());
            const still = inspectEncodedStillWebp(bytes);
            if (!still.ok || still.value.width !== width || still.value.height !== height) return { ok: false, code: "verification-failed" };
            const pixels = await readStillPixels(bytes, width, height, signal);
            const source = image.value.rgba;
            for (let index = 0; index < pixels.length; index += 4) {
                if (source[index + 3] !== pixels[index + 3]) return { ok: false, code: "verification-failed" };
                if (!pixels[index + 3]) continue;
                const difference = Math.abs(source[index] - pixels[index]) + Math.abs(source[index + 1] - pixels[index + 1]) +
                    Math.abs(source[index + 2] - pixels[index + 2]);
                if (difference) changed++;
                colorError += difference;
            }
            await expected(ordinal, pixels);
            alpha ||= still.value.alpha;
            const payload = new Uint8Array(16 + still.value.parts.length);
            writeWebp24(payload, 6, width - 1);
            writeWebp24(payload, 9, height - 1);
            writeWebp24(payload, 12, delay.milliseconds);
            payload[15] = 2;
            payload.set(still.value.parts, 16);
            const container = webpChunk("ANMF", payload);
            size += container.length;
            if (size > animationLimit.output) return { ok: false, code: "resource-limit" };
            frames.push(container);
        }
        const riff = Uint8Array.of(82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80);
        new DataView(riff.buffer).setUint32(4, size - 8, true);
        const canvas = new Uint8Array(10);
        canvas[0] = alpha ? 18 : 2;
        writeWebp24(canvas, 4, width - 1);
        writeWebp24(canvas, 7, height - 1);
        const control = new Uint8Array(6);
        new DataView(control.buffer).setUint16(4, timing.loop ?? 1, true);
        signal.throwIfAborted();
        return { ok: true, value: { blob: new Blob([riff, webpChunk("VP8X", canvas), webpChunk("ANIM", control), ...frames],
            { type: "image/webp" }), changed, colorError } };
    } catch {
        return { ok: false, code: signal.aborted ? "cancelled" : "encode-failed" };
    }
}

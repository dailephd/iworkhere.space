
import { animationLimit, type AnimationInventory } from "./imageAnimation";
import { inspectApng, type ApngInspection } from "./imageApng";
import { readApngScanlines } from "./imageApng.client";
import { digestAnimationPixels } from "./imageOutputVerification.client";
import { inspectAnimatedWebp } from "./imageAnimatedWebp";
import { sameDecodeIdentity, validDecodeIdentity, type NativeDecodeIdentity, type NativeDecodeRequest, type NativeDecodeResponse } from "./imageAnimationDecode.workerType";
import type { FailureCode } from "./imageFormatCapabilities";

let identity: NativeDecodeIdentity | undefined;
let decoder: ImageDecoder | undefined;
let inventory: AnimationInventory | undefined;
let busy = false;

function send(message: NativeDecodeResponse, transfer: Transferable[] = []): void {
    self.postMessage(message, { transfer });
}

function close(): void {
    decoder?.close();
    decoder = undefined;
    inventory = undefined;
}

function fail(code: FailureCode): void {
    close();
    if (identity) send({ ...identity, type: "failure", code });
}

async function decode(ordinal: number, width: number, height: number): Promise<ArrayBuffer> {
    if (!decoder) throw new Error("Decoder closed");
    const { image, complete } = await decoder.decode({ frameIndex: ordinal, completeFramesOnly: true });
    try {
        if (!complete || image.displayWidth !== width || image.displayHeight !== height ||
            image.codedWidth !== width || image.codedHeight !== height) throw new Error("Unexpected displayed frame");
        const pixels = new Uint8Array(width * height * 4);
        await image.copyTo(pixels, { format: "RGBA", layout: [{ offset: 0, stride: width * 4 }], colorSpace: "srgb" });
        for (let index = 0; index < pixels.length; index += 4) {
            if (!pixels[index + 3]) pixels.fill(0, index, index + 3);
        }
        return pixels.buffer;
    } finally {
        image.close();
    }
}

async function open(request: Extract<NativeDecodeRequest, { type: "open" }>): Promise<void> {
    if (!(request.file instanceof Blob) || !request.file.size || (request.purpose !== "admit" && request.purpose !== "read" && request.purpose !== "verify") ||
        (request.format !== "apng" && request.format !== "webp")) return fail("protocol-failed");
    if (request.file.size > animationLimit.source) return fail("resource-limit");

    const bytes = new Uint8Array(await request.file.arrayBuffer());
    const parsed = request.format === "apng" ? inspectApng(bytes, request.sourceId) : inspectAnimatedWebp(bytes, request.sourceId);
    if (!parsed.ok) return fail(parsed.code);
    const apng = request.format === "apng" ? (parsed.value as ApngInspection).images : [];
    const mime = request.format === "apng" ? "image/png" : "image/webp";
    if (typeof ImageDecoder === "undefined" || !await ImageDecoder.isTypeSupported(mime) ||
        (apng.length && typeof DecompressionStream === "undefined")) return fail("runtime-unavailable");
    const admitted = parsed.value.inventory;
    const encodedPixels: string[] = [];
    if (request.purpose !== "read") {
        for (const image of apng) {
            const verify = request.purpose === "verify";
            if (verify && (admitted.defaultImage !== "frame" || image.rowBytes !== admitted.width * 4 + 1 ||
                image.rows !== admitted.height)) return fail("verification-failed");
            const raw = verify ? new Uint8ClampedArray(admitted.width * admitted.height * 4) : undefined;
            if (!await readApngScanlines(image, raw)) return fail("invalid-source");
            if (raw) encodedPixels.push((await digestAnimationPixels(raw)).pixels);
        }
    }
    decoder = new ImageDecoder({ type: mime, data: bytes, preferAnimation: true, transfer: [bytes.buffer] });
    await decoder.tracks.ready;
    const { tracks } = decoder;
    const animated = Array.from({ length: tracks.length }, (_, index) => tracks[index]).filter(track => track.animated);
    if (animated.length !== 1 || animated[0].frameCount !== admitted.frames.length) return fail("unsupported-representation");
    animated[0].selected = true;
    if (request.purpose === "admit") {
        for (let index = 0; index < admitted.frames.length; index++) await decode(index, admitted.width, admitted.height);
        close();
    }
    inventory = admitted;
    send({ ...requestIdentity(request), type: "ready", inventory, alpha: parsed.value.alpha,
        ...(encodedPixels.length && { encodedPixels }) });
}

function requestIdentity({ sourceId, sessionId }: NativeDecodeIdentity): NativeDecodeIdentity {
    return { sourceId, sessionId };
}

self.addEventListener("message", async ({ data }: MessageEvent<NativeDecodeRequest>) => {
    if (!validDecodeIdentity(data)) return fail("protocol-failed");
    if (!identity && data.type === "open") identity = requestIdentity(data);
    if (!identity || !sameDecodeIdentity(data, identity)) return fail("protocol-failed");
    if (data.type === "close") { close(); self.close(); return; }
    if (busy) return fail("protocol-failed");
    busy = true;
    try {
        if (data.type === "open" && !inventory) {
            await open(data);
        } else if (data.type === "read" && inventory && Number.isInteger(data.ordinal) && inventory.frames[data.ordinal]) {
            const pixels = await decode(data.ordinal, inventory.width, inventory.height);
            send({ ...identity, type: "frame", ordinal: data.ordinal, pixels }, [pixels]);
        } else {
            fail("protocol-failed");
        }
    } catch (error) {
        fail(error instanceof DOMException && error.name === "NotSupportedError" ? "runtime-unavailable" : "decode-failed");
    } finally {
        busy = false;
    }
});

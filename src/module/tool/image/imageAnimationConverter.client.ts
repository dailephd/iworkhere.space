import { animationLimit, createGifSequence, editableFrameDelay, validGifCanvas, validGifSequence, validGifTimeline, type AnimationFrame, type AnimationInventory,
    type DisplayedAnimationFrame, type EditableGifFrame, type EditableGifSequence, type GifTarget } from "./imageAnimation";
import { allocateArchiveNames, packageImageArchive } from "./imageArchive.client";
import { readImageArchiveOutput } from "./imageArchiveReadback.client";
import { runImageBatch } from "./imageBatch.client";
import { imageFileBasename } from "./imageFile";
import { getImageCapability, type FailureCode, type FailureDetail, type ImageResult } from "./imageFormatCapabilities";
import { inspectGifSource, openGifFrameReader, readVerifiedGifOutput } from "./imageGif.client";
import { digestAnimationPixels, expectedGifOutput, verifyImageOutput, type NativeAnimationOutputFacts, type VerifiedArtifact } from "./imageOutputVerification.client";
import { encodeNativeRaster, readNativeRasterOutput, type RasterFrame } from "./imageRasterCodec.client";
import { admitImageSource, type SourceDescriptor } from "./imageSourceAdmission.client";
import { decodeGifStillSource, inspectGifStillSource } from "./imageConverterExtended.client";
import { encodeGifSequence } from "./imageGifEncoder.client";
import { convertAnimationTiming, type AnimationTiming, type NativeAnimationFormat } from "./imageAnimationTiming";
import { inspectNativeAnimation, openNativeAnimation } from "./imageAnimationDecode.client";
import { encodeApng } from "./imageApng.client";
import { encodeAnimatedWebp } from "./imageAnimatedWebp.client";
import { transformRaster } from "./imageGeometry.client";
import { planGifGeometry, transformGifFrame, type GifGeometryPlan } from "./imageAnimationGeometry.client";
import { readVideoGifFrame, type VideoGifSource } from "./imageVideoGif.client";

export interface AdmittedAnimation {
    readonly file: File;
    readonly inventory: AnimationInventory;
}

interface GifStillSource {
    readonly file: File;
    readonly descriptor: SourceDescriptor;
}

export type GifEditSource = { kind: "animation"; source: AdmittedAnimation } |
    { kind: "still"; sourceId: string; items: readonly GifStillSource[] } | VideoGifSource;

export interface GifEditorInput {
    readonly source: GifEditSource;
    readonly sequence: EditableGifSequence;
}

export function editAdmittedGif(source: AdmittedAnimation): GifEditorInput {
    const { sourceId, width, height, frames, loop } = source.inventory;
    return { source: { kind: "animation", source }, sequence: createGifSequence(sourceId, "animated", width, height,
        frames.map(frame => ({ sourceId, sourceOrdinal: frame.ordinal, centiseconds: frame.centiseconds,
            ...(frame.delay && { delay: frame.delay }) })), loop) };
}

export async function admitGifStills(files: readonly File[], target: GifTarget, sourceId: string,
    signal: AbortSignal): Promise<ImageResult<GifEditorInput>> {
    if (signal.aborted) return fail("cancelled", "admit");
    if (files.length < (target === "static" ? 1 : 2) || (target === "static" && files.length !== 1)) return fail("invalid-option", "admit");
    if (files.length > animationLimit.members || files.reduce((size, file) => size + file.size, 0) > animationLimit.source) {
        return fail("resource-limit", "admit");
    }
    const items: GifStillSource[] = [];
    let displayed = 0;
    for (const [index, file] of files.entries()) {
        const admitted = await inspectGifStillSource(file, sourceId + "-" + (index + 1), signal);
        if (!admitted.ok) return admitted;
        const descriptor = admitted.value;
        const dimensions = descriptor.dimensions;
        if (!dimensions || getImageCapability({ operation: "converter-create-gif", source: descriptor.format,
            kind: descriptor.kind, target: "gif", selectedItem: true }) !== "allowed-by-contract") return fail("unsupported-representation", "admit");
        const { width, height } = dimensions;
        if (!validGifCanvas(width, height) || (displayed += width * height) > animationLimit.displayed) {
            return { ok: false, code: "resource-limit", detail: { stage: "admit", dimensions } };
        }
        items.push({ file, descriptor });
    }
    if (signal.aborted) return fail("cancelled", "admit");
    const { width, height } = items[0].descriptor.dimensions!;
    return { ok: true, value: { source: { kind: "still", sourceId, items }, sequence: createGifSequence(sourceId, target, width, height,
        items.map(({ descriptor }) => ({ sourceId: descriptor.sourceId, sourceOrdinal: 0, centiseconds: 10 }))) } };
}

export function gifSourceDimensions(source: GifEditSource, frame: EditableGifFrame) {
    if (source.kind === "video") {
        const slot = source.plan.frames[frame.sourceOrdinal];
        return frame.sourceId === source.inventory.sourceId && slot && source.pictures.has(slot.sample) ? source.inventory : undefined;
    }
    return source.kind === "animation" ?
        (source.source.inventory.sourceId === frame.sourceId && source.source.inventory.frames[frame.sourceOrdinal] ?
            source.source.inventory : undefined) :
        (frame.sourceOrdinal === 0 ? source.items.find(item => item.descriptor.sourceId === frame.sourceId)?.descriptor.dimensions : undefined);
}

function openAnimationFrameReader(file: File, inventory: AnimationInventory, first: number, last: number,
    signal: AbortSignal, operation?: "sequence") {
    return inventory.format ? openNativeAnimation(file, inventory.format, inventory.sourceId, signal, "read", inventory) :
        openGifFrameReader(file, inventory, first, last, signal, operation);
}

export function openGifEditReader(source: GifEditSource, sequence: EditableGifSequence, signal: AbortSignal, plan?: GifGeometryPlan) {
    let reader: Extract<ReturnType<typeof openGifFrameReader>, { ok: true }>["value"] | undefined;
    let next = 0;
    function close() {
        reader?.close();
        reader = undefined;
    }
    async function readOriginal(frame: EditableGifFrame): Promise<ImageResult<RasterFrame>> {
        if (signal.aborted) return fail("cancelled", "decode");
        if (sequence.frames[frame.ordinal] !== frame) return fail("protocol-failed", "decode");
        if (source.kind === "still") {
            const item = source.items.find(({ descriptor }) => descriptor.sourceId === frame.sourceId);
            return item && source.sourceId === sequence.sourceId && frame.sourceOrdinal === 0 ?
                decodeGifStillSource(item.file, item.descriptor, signal) : fail("protocol-failed", "decode");
        }
        if (source.kind === "video") return source.inventory.sourceId === sequence.sourceId ?
            readVideoGifFrame(source, frame, signal) : fail("protocol-failed", "decode");
        const { file, inventory } = source.source;
        const original = inventory.frames[frame.sourceOrdinal];
        if (!original || frame.sourceId !== inventory.sourceId || sequence.sourceId !== inventory.sourceId) return fail("protocol-failed", "decode");
        if (!reader || (!inventory.format && original.ordinal < next)) {
            close();
            const opened = openAnimationFrameReader(file, inventory, original.ordinal, inventory.frames.length - 1, signal, "sequence");
            if (!opened.ok) return opened;
            reader = opened.value;
        }
        const result = await reader.read(original);
        if (!result.ok) { close(); return result; }
        next = original.ordinal + 1;
        if (!inventory.format && next === inventory.frames.length) close();
        return { ok: true, value: result.value.raster };
    }
    return {
        close,
        async read(frame: EditableGifFrame): Promise<ImageResult<RasterFrame>> {
            if (plan && (plan.sequence.revision !== sequence.revision || plan.sequence.sourceId !== sequence.sourceId)) {
                return fail("protocol-failed", "transform");
            }
            const original = await readOriginal(frame);
            return original.ok && plan ? transformGifFrame(plan, frame, original.value, signal) : original;
        },
    };
}

export async function gifEditPreview(frame: RasterFrame, signal: AbortSignal, thumbnail = false): Promise<ImageResult<Blob>> {
    if (!thumbnail) return encodeNativeRaster(frame, { format: "png" }, signal);
    const scale = Math.min(1, 96 / frame.width, 72 / frame.height);
    const raster = scale === 1 ? { ok: true as const, value: frame } : transformRaster(frame, {
        mode: "fit", noUpscale: true, target: { width: Math.max(1, Math.round(frame.width * scale)),
            height: Math.max(1, Math.round(frame.height * scale)) },
    }, { kind: "transparent" }, signal);
    return raster.ok ? encodeNativeRaster(raster.value, { format: "png" }, signal) : raster;
}

export async function exportEditedGif(source: GifEditSource, sequence: EditableGifSequence, artifactId: string,
    signal: AbortSignal, progress: (text: string) => void, acknowledgeTiming = false): Promise<ImageResult<VerifiedArtifact>> {
    const plan = planGifGeometry(sequence, frame => gifSourceDimensions(source, frame));
    if (!plan.ok) return plan;
    if (!validGifTimeline(sequence)) return fail("invalid-option", "encode");
    const format = sequence.outputFormat ?? "gif";
    const timing = convertAnimationTiming(sequence.frames.map(editableFrameDelay), sequence.loop, format);
    if (!timing.ok || (timing.quantized && !acknowledgeTiming)) return fail("invalid-option", "encode");
    const capability = source.kind === "video" ? (format === "gif" ?
        getImageCapability({ operation: "converter-video-gif", source: "mp4", target: "gif", kind: "video", selectedItem: true }) : "unsupported") :
        getImageCapability({ operation: "converter-create-gif", source: source.kind === "animation" ?
            (source.source.inventory.format === "apng" ? "png" : source.source.inventory.format ?? "gif") : source.items[0].descriptor.format,
            target: format, selectedItem: true, kind: source.kind === "animation" ? "animation" : "still-raster" });
    if (capability !== "allowed-by-contract") return fail("unsupported-representation", "encode");
    const reader = openGifEditReader(source, sequence, signal, plan.value);
    const file = source.kind === "animation" ? source.source.file : source.kind === "video" ? source.file : source.items[0].file;
    try {
        if (format !== "gif") {
            return await exportNativeAnimation(plan.value.sequence, format, timing, filenameStem(file), artifactId, reader, signal, progress);
        }
        const outputSequence: EditableGifSequence = { ...plan.value.sequence, outputFormat: undefined,
            loop: sequence.loop.kind === "finite" ? { ...sequence.loop, original: sequence.loop.totalPlays - 1 } : sequence.loop,
            frames: sequence.frames.map(({ id, ordinal, sourceId, sourceOrdinal }) => {
                const delay = timing.delays[ordinal];
                return { id, ordinal, sourceId, sourceOrdinal, centiseconds: delay.format === "gif" ? delay.centiseconds : -1 };
            }) };
        if (!validGifSequence(outputSequence)) return fail("invalid-option", "encode");
        const encoded = await encodeGifSequence(outputSequence, signal, frame => reader.read(sequence.frames[frame.ordinal]),
            (completed, total) => progress(`Encoded ${completed} of ${total} frames.`));
        reader.close();
        if (!encoded.ok) return encoded;
        if (signal.aborted) return fail("cancelled", "verify");
        const { bytes, evidence, revision } = encoded.value;
        const expected = expectedGifOutput(outputSequence, bytes.byteLength, evidence);
        const blob = new Blob([bytes], { type: "image/gif" });
        const loss = evidence.reduce((sum, frame) => ({ alpha: sum.alpha + frame.alphaChanged, color: sum.color + frame.colorChanged,
            error: sum.error + frame.colorError, opaque: sum.opaque + frame.opaque }), { alpha: 0, color: 0, error: 0, opaque: 0 });
        const losses: string[] = [];
        if (loss.color) losses.push(`Palette quantization changed ${loss.color.toLocaleString()} opaque pixels. Mean RGB channel difference: ${(loss.error / (3 * loss.opaque)).toFixed(2)} of 255.`);
        if (loss.alpha) losses.push(`Binary transparency changed the alpha of ${loss.alpha.toLocaleString()} pixels.`);
        if (!evidence.some(frame => frame.quantized)) losses.push("Palette quantization was unnecessary.");
        else if (!loss.color) losses.push("Palette quantization produced no measured RGB color loss.");
        if (timing.quantized) losses.push(timingLossText(timing));
        progress("Verifying GIF structure, timing and displayed pixels…");
        return verifyImageOutput({ artifactId, variantId: String(revision), sourceId: sequence.sourceId, blob,
            filename: `${filenameStem(file)}-${sequence.target}.gif`, signal, expected, losses },
        (output, abort) => readVerifiedGifOutput(output, artifactId, expected, abort));
    } finally { reader.close(); }
}

export function timingLossText(timing: Extract<AnimationTiming, { ok: true }>): string {
    return `Timing quantized. Source cycle ${timing.sourceMs} ms, target cycle ${timing.targetMs} ms. Maximum frame delay change ${timing.maximumChangeMs} ms, total change ${timing.totalChangeMs} ms.`;
}

async function exportNativeAnimation(sequence: EditableGifSequence, format: NativeAnimationFormat,
    timing: Extract<AnimationTiming, { ok: true }>, stem: string, artifactId: string, reader: ReturnType<typeof openGifEditReader>,
    signal: AbortSignal, progress: (text: string) => void): Promise<ImageResult<VerifiedArtifact>> {
    const { width, height, sourceId, revision } = sequence;
    const evidence: NativeAnimationOutputFacts["frames"][number][] = [];
    async function expected(ordinal: number, pixels: Uint8ClampedArray) {
        const digest = await digestAnimationPixels(pixels);
        evidence.push({ delay: timing.delays[ordinal], disposal: 0, blend: "replace", ...digest });
        progress(`Encoded ${ordinal + 1} of ${sequence.frames.length} frames.`);
    }
    async function frame(ordinal: number): Promise<ImageResult<RasterFrame>> {
        const result = await reader.read(sequence.frames[ordinal]);
        if (result.ok && format === "apng") await expected(ordinal, result.value.rgba);
        return result;
    }
    const losses = timing.quantized ? [timingLossText(timing)] : [];
    let blob: Blob;
    if (format === "apng") {
        const encoded = await encodeApng({ width, height, timing, signal, frame });
        if (!encoded.ok) return encoded;
        blob = encoded.value;
    } else {
        const encoded = await encodeAnimatedWebp({ width, height, quality: sequence.webpQuality ?? 90, timing, signal, frame, expected });
        if (!encoded.ok) return encoded;
        blob = encoded.value.blob;
        losses.push(`WebP encoding changed RGB values in ${encoded.value.changed.toLocaleString()} visible pixels. Total absolute RGB channel difference: ${encoded.value.colorError.toLocaleString()}. Alpha and animation assembly pixels were verified separately.`);
    }
    reader.close();
    if (signal.aborted) return fail("cancelled", "verify");
    progress("Verifying animation structure, timing and displayed pixels…");
    return verifyImageOutput({ artifactId, sourceId, variantId: String(revision), blob, filename: `${stem}-animated.${format}`,
        signal, losses, expected: { kind: "native-animation", format, dimensions: { width, height },
            loop: timing.loop ?? 1, byteLength: blob.size, frames: evidence },
    }, (output, abort) => readNativeAnimationOutput(output, format, artifactId, abort));
}

export async function readNativeAnimationOutput(blob: Blob, format: NativeAnimationFormat, artifactId: string,
    signal: AbortSignal): Promise<ImageResult<NativeAnimationOutputFacts>> {
    const opened = openNativeAnimation(blob, format, artifactId, signal, "verify");
    if (!opened.ok) return opened;
    try {
        const ready = await opened.value.ready;
        if (!ready.ok) return ready;
        const { width, height, defaultImage, encodedLoop, frames } = ready.value.inventory;
        if (encodedLoop === undefined || (format === "apng" && defaultImage !== "frame")) return fail("verification-failed", "verify");
        const facts: NativeAnimationOutputFacts["frames"][number][] = [];
        for (const frame of frames) {
            const { rectangle, delay, disposal, blend } = frame;
            if (!delay || rectangle.x || rectangle.y || rectangle.width !== width || rectangle.height !== height) {
                return fail("verification-failed", "verify");
            }
            const decoded = await opened.value.read(frame);
            if (!decoded.ok) return decoded;
            const digest = await digestAnimationPixels(decoded.value.raster.rgba);
            if (format === "apng" && digest.pixels !== ready.value.encodedPixels?.[frame.ordinal]) {
                return fail("verification-failed", "verify");
            }
            facts.push({ delay, disposal, blend, ...digest });
        }
        return { ok: true, value: { kind: "native-animation", format, dimensions: { width, height }, byteLength: blob.size,
            loop: encodedLoop, frames: facts } };
    } finally {
        opened.value.close();
    }
}

const operation = "converter-extract-animation";

function fail(code: FailureCode, stage: FailureDetail["stage"]): ImageResult<never> {
    return { ok: false, code, detail: { stage } };
}

export async function admitGifAnimation(file: File, sourceId: string, signal: AbortSignal): Promise<ImageResult<AdmittedAnimation>> {
    const source = await admitImageSource({ file, sourceId, operation, signal }, {
        gif: (candidate, abort) => inspectGifSource(candidate, abort, sourceId),
        png: (candidate, abort) => inspectNativeAnimation(candidate, "apng", sourceId, abort),
        webp: (candidate, abort) => inspectNativeAnimation(candidate, "webp", sourceId, abort),
    });
    if (!source.ok) return source;
    const { format, kind, animation } = source.value;
    const decision = getImageCapability({ operation, source: format, kind, target: "png", selectedItem: true });
    return animation && decision === "allowed-by-contract" ? { ok: true, value: { file, inventory: animation } }
        : fail("protocol-failed", "admit");
}

export function equalDisplayedPixels(expected: Uint8ClampedArray, actual: Uint8ClampedArray): boolean {
    if (expected.length !== actual.length || expected.length % 4) return false;
    for (let offset = 0; offset < expected.length; offset += 4) {
        const alpha = expected[offset + 3];
        if (alpha !== actual[offset + 3]) return false;
        if (alpha && (expected[offset] !== actual[offset] || expected[offset + 1] !== actual[offset + 1] ||
            expected[offset + 2] !== actual[offset + 2])) return false;
    }
    return true;
}

async function readPngPixels(blob: Blob, expected: RasterFrame, signal: AbortSignal) {
    if (blob.type !== "image/png") return fail("verification-failed", "verify");
    const facts = await readNativeRasterOutput(blob, signal);
    if (!facts.ok) return facts;
    if (signal.aborted) return fail("cancelled", "verify");
    const { format, dimensions } = facts.value.kind === "still-raster" ? facts.value
        : { format: undefined, dimensions: undefined };
    if (format !== "png" || dimensions?.width !== expected.width || dimensions.height !== expected.height) {
        return fail("verification-failed", "verify");
    }
    let bitmap: ImageBitmap | undefined;
    const canvas = document.createElement("canvas");
    try {
        bitmap = await createImageBitmap(blob);
        if (signal.aborted) return fail("cancelled", "verify");
        canvas.width = expected.width;
        canvas.height = expected.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context || bitmap.width !== canvas.width || bitmap.height !== canvas.height) return fail("verification-failed", "verify");
        context.drawImage(bitmap, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        return equalDisplayedPixels(expected.rgba, pixels) ? facts : fail("verification-failed", "verify");
    } finally {
        bitmap?.close();
        canvas.width = 0;
        canvas.height = 0;
    }
}

async function verifiedFrame(display: DisplayedAnimationFrame, artifactId: string, filename: string, signal: AbortSignal,
    verifying?: () => void): Promise<ImageResult<VerifiedArtifact>> {
    const { sourceId, raster, frame } = display;
    const png = await encodeNativeRaster(raster, { format: "png" }, signal);
    if (!png.ok) return png;
    verifying?.();
    return verifyImageOutput({ artifactId, sourceId, itemId: frame.id, blob: png.value, filename, signal, losses: [],
        expected: { kind: "still-raster", format: "png", dimensions: { width: raster.width, height: raster.height } },
    }, (blob, abort) => readPngPixels(blob, raster, abort));
}

function filenameStem(file: File): string {
    return [...imageFileBasename(file.name).normalize("NFC").replace(/[.\\/:*?"<>|\p{Cc}\p{Cf}\p{Cs}]/gu, "_")]
        .slice(0, 57).join("").trim() || "image";
}

export async function previewGifFrame(source: AdmittedAnimation, frame: AnimationFrame, signal: AbortSignal) {
    const reader = openAnimationFrameReader(source.file, source.inventory, frame.ordinal, frame.ordinal, signal);
    if (!reader.ok) return reader;
    try {
        const result = await reader.value.read(frame);
        return result.ok ? await verifiedFrame(result.value, "preview-" + frame.id, frame.id + ".png", signal) : result;
    } finally {
        reader.value.close();
    }
}

interface GifExportRequest {
    source: AdmittedAnimation;
    frames: readonly AnimationFrame[];
    format: "png" | "zip";
    artifactId: string;
    signal: AbortSignal;
    progress?: (completed: number, total: number) => void;
}

export async function exportGifFrames({ source, frames, format, artifactId, signal, progress }: GifExportRequest): Promise<ImageResult<VerifiedArtifact>> {
    const first = frames[0]?.ordinal;
    const last = frames.at(-1)?.ordinal;
    const { inventory, file } = source;
    if (first === undefined || last === undefined || last - first + 1 !== frames.length ||
        frames.length > animationLimit.members || (format === "png" && frames.length !== 1) ||
        frames.some((frame, index) => frame !== inventory.frames[first + index])) return fail("invalid-option", "encode");
    const stem = filenameStem(file);
    const names = allocateArchiveNames(frames.map(frame => stem + "-" + frame.id + ".png"));
    if (!names.ok) return names;
    const reader = openAnimationFrameReader(file, inventory, first, last, signal);
    if (!reader.ok) return reader;
    const sourceId = inventory.sourceId;
    const queue = frames.map((frame, ordinal) => ({
        id: artifactId + "-" + frame.id, sourceId, itemId: frame.id, ordinal,
        request: { frame, filename: names.value[ordinal] },
    }));
    let result: Awaited<ReturnType<typeof runImageBatch<typeof queue[number]["request"]>>>;
    let failed = false;
    try {
        result = await runImageBatch(queue, {
            signal, maxItems: animationLimit.members, maxRetainedBytes: animationLimit.retained,
            async run(entry, abort, verifying) {
                if (failed) return fail("protocol-failed", "encode");
                const display = await reader.value.read(entry.request.frame);
                return display.ok ? verifiedFrame(display.value, entry.id, entry.request.filename, abort, verifying) : display;
            },
            onProgress(event) {
                if (event.state === "failed") failed = true;
                if (event.state === "completed") progress?.(event.ordinal + 1, queue.length);
            },
        });
    } finally {
        reader.value.close();
    }
    if (!result.ok) return result;
    if (result.value.status === "cancelled" || signal.aborted) return fail("cancelled", "encode");
    const artifacts: VerifiedArtifact[] = [];
    for (const { outcome } of result.value.items) {
        if (!outcome.ok) return outcome;
        artifacts.push(outcome.value);
    }
    if (result.value.status !== "completed" || artifacts.length !== frames.length) return fail("verification-failed", "verify");
    if (format === "png") return { ok: true, value: artifacts[0] };
    const zip = await packageImageArchive(artifacts.map(({ blob, filename }) => ({ blob, name: filename })), signal);
    if (!zip.ok) return zip;
    const filename = stem + "-frames-" + frames[0].id.slice(6) + "-" + frames[frames.length - 1].id.slice(6) + ".zip";
    return verifyImageOutput({ artifactId, sourceId, filename, blob: zip.value.blob, signal, losses: [],
        expected: { kind: "archive", format: "zip", entries: zip.value.entries } }, readImageArchiveOutput);
}

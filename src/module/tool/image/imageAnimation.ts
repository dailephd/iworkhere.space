import { delayMilliseconds, validAnimationCycle, validDelay, type AnimationFormat, type EncodedDelay, type NativeAnimationFormat } from "./imageAnimationTiming";
import type { RasterFrame } from "./imageRasterCodec.client";
import type { GeometryRequest } from "./imageGeometry";
import type { GeometryFill } from "./imageGeometry.client";

export const animationLimit = {
    source: 25 * 1024 * 1024,
    axis: 1920,
    area: 2_073_600,
    frames: 120,
    displayed: 30_000_000,
    duration: 120_000,
    members: 20,
    retained: 25 * 1024 * 1024,
    output: 25 * 1024 * 1024,
} as const;

export type GifTarget = "static" | "animated";
export const gifPaletteLimits = [16, 32, 64, 128, 256] as const;
export type GifPaletteLimit = (typeof gifPaletteLimits)[number];
export type GifGeometry = { readonly mode: "original" } | (GeometryRequest & { readonly fill: GeometryFill });

export interface EditableGifFrame {
    readonly id: string;
    readonly sourceId: string;
    readonly sourceOrdinal: number;
    readonly ordinal: number;
    readonly centiseconds: number;
    readonly delay?: EncodedDelay;
}

export interface EditableGifSequence {
    readonly sourceId: string;
    readonly revision: number;
    readonly target: GifTarget;
    readonly outputFormat?: AnimationFormat;
    readonly webpQuality?: number;
    readonly width: number;
    readonly height: number;
    readonly frames: readonly EditableGifFrame[];
    readonly loop: AnimationLoop;
    readonly geometry: GifGeometry;
    readonly maximumColors: GifPaletteLimit;
}

export const singleGifPlay: AnimationLoop = { kind: "single", original: null };
export const previewDelayFloor = 100;

export function validGifCanvas(width: unknown, height: unknown): width is number {
    return integer(width, 1, animationLimit.axis) && integer(height, 1, animationLimit.axis) &&
        width <= animationLimit.area / height;
}

export function createGifSequence(sourceId: string, target: GifTarget, width: number, height: number,
    items: readonly { sourceId: string; sourceOrdinal: number; centiseconds: number; delay?: EncodedDelay }[],
    loop: AnimationLoop = singleGifPlay): EditableGifSequence {
    const frames = items.map((item, ordinal) => ({ ...item, ordinal, id: "edit-" + frameId(ordinal),
        centiseconds: target === "static" ? 0 : item.centiseconds }));
    return { sourceId, revision: 0, target, width, height, frames, loop: target === "static" ? singleGifPlay : loop,
        geometry: { mode: "original" }, maximumColors: 256 };
}

export function gifDelay(value: string): number | undefined {
    if (!/^\d{1,6}$/.test(value)) return;
    const milliseconds = Number(value);
    if (milliseconds <= 655_350 && milliseconds % 10 === 0) return milliseconds / 10;
}

export function gifLoop(kind: AnimationLoop["kind"], value: string): AnimationLoop | undefined {
    if (kind === "single") return singleGifPlay;
    if (kind === "infinite") return { kind, original: 0 };
    const totalPlays = /^\d{1,5}$/.test(value) ? Number(value) : 0;
    if (integer(totalPlays, 2, 65_536)) return { kind, totalPlays, original: totalPlays - 1 };
}

export function editableFrameDelay(frame: EditableGifFrame): EncodedDelay {
    return frame.delay ?? { format: "gif", centiseconds: frame.centiseconds };
}

export function formatFrameMilliseconds(frame: EditableGifFrame): string {
    return String(Number(delayMilliseconds(editableFrameDelay(frame)).toFixed(3)));
}

export function gifCycleMilliseconds(frames: readonly EditableGifFrame[]): number {
    return frames.reduce((sum, frame) => sum + delayMilliseconds(editableFrameDelay(frame)), 0);
}

type GifEdit = { kind: "move"; id: string; step: -1 | 1 } | { kind: "remove"; id: string } |
    { kind: "delay"; id: string; centiseconds: number; delay?: EncodedDelay } | { kind: "loop"; loop: AnimationLoop };

export function editGifSequence(sequence: EditableGifSequence, edit: GifEdit): EditableGifSequence {
    if (sequence.target !== "animated") return sequence;
    if (edit.kind === "loop") return { ...sequence, revision: sequence.revision + 1, loop: edit.loop };
    const frames = [...sequence.frames];
    const from = frames.findIndex(frame => frame.id === edit.id);
    if (from < 0) return sequence;
    if (edit.kind === "remove") {
        if (frames.length <= 1) return sequence;
        frames.splice(from, 1);
    } else if (edit.kind === "move") {
        const to = from + edit.step;
        if (!frames[to]) return sequence;
        [frames[from], frames[to]] = [frames[to], frames[from]];
    } else {
        if (!integer(edit.centiseconds, 0, 65_535)) return sequence;
        const frame = { ...frames[from] };
        delete frame.delay;
        frames[from] = { ...frame, centiseconds: edit.centiseconds, ...(edit.delay && { delay: edit.delay }) };
    }
    return { ...sequence, revision: sequence.revision + 1, frames: frames.map((frame, ordinal) => ({ ...frame, ordinal })) };
}

function identity(value: unknown): value is string {
    return typeof value === "string" && value.length > 0 && value.length <= 128 && value.trim() === value;
}

export function validGifSequence(value: unknown): value is EditableGifSequence {
    return validGifTimeline(value) && !value.outputFormat && value.frames.every(frame => !frame.delay) &&
        (value.loop.kind !== "finite" || (value.loop.totalPlays <= 65_536 && value.loop.original === value.loop.totalPlays - 1)) &&
        validGifCanvas(value.width, value.height) &&
        value.width * value.height <= animationLimit.displayed / value.frames.length &&
        gifPaletteLimits.includes(value.maximumColors);
}

export function validGifTimeline(value: unknown): value is EditableGifSequence {
    if (!value || typeof value !== "object") return false;
    const sequence = value as EditableGifSequence;
    const { sourceId, revision, target, frames, loop } = sequence;
    if (!identity(sourceId) || !integer(revision, 0, Number.MAX_SAFE_INTEGER) ||
        !Array.isArray(frames) || !loop ||
        (target !== "static" && target !== "animated") ||
        frames.length < (target === "static" ? 1 : 2) || frames.length > (target === "static" ? 1 : animationLimit.frames)) return false;
    const native = sequence.outputFormat === "apng" || sequence.outputFormat === "webp" || frames.some(frame => frame?.delay !== undefined) ||
        (loop.kind === "finite" && loop.original === loop.totalPlays);
    if (loop.kind === "single" ? loop.original !== null : target === "static" ||
        (loop.kind === "infinite" ? loop.original !== 0 : loop.kind !== "finite" ||
            !integer(loop.totalPlays, 2, native ? 0xffff_ffff : 65_536) ||
            (loop.original !== loop.totalPlays - 1 && (!native || loop.original !== loop.totalPlays)))) return false;
    const ids = new Set<string>();
    const sources = new Set<string>();
    for (const [ordinal, frame] of frames.entries()) {
        if (!frame || !identity(frame.id) || !identity(frame.sourceId) || ids.has(frame.id) ||
            frame.ordinal !== ordinal || !integer(frame.sourceOrdinal, 0, animationLimit.frames - 1) ||
            !integer(frame.centiseconds, 0, 65_535) || (frame.delay !== undefined && !validDelay(frame.delay)) ||
            (target === "static" && (frame.centiseconds !== 0 || frame.delay !== undefined))) return false;
        const reference = JSON.stringify([frame.sourceId, frame.sourceOrdinal]);
        if (sources.has(reference)) return false;
        ids.add(frame.id);
        sources.add(reference);
    }
    return validAnimationCycle(frames.map(editableFrameDelay));
}

export interface AnimationFrame {
    readonly id: string;
    readonly ordinal: number;
    readonly rectangle: { x: number; y: number; width: number; height: number };
    readonly centiseconds: number;
    readonly milliseconds: number;
    readonly delay?: EncodedDelay;
    readonly codec?: "VP8" | "VP8L";
    readonly alpha?: boolean;
    readonly disposal: 0 | 1 | 2 | 3;
    readonly blend: "replace" | "transparent-over";
}

export type AnimationLoop =
    | { kind: "single"; original: null }
    | { kind: "infinite"; original: 0 }
    | { kind: "finite"; original: number; totalPlays: number };

export interface AnimationInventory {
    readonly format?: NativeAnimationFormat;
    readonly defaultImage?: "frame" | "poster";
    readonly encodedLoop?: number;
    readonly background?: 0;
    readonly sourceId: string;
    readonly width: number;
    readonly height: number;
    readonly frames: readonly AnimationFrame[];
    readonly duration: number;
    readonly loop: AnimationLoop;
    readonly warnings: readonly "zero-delay"[];
}

export interface DisplayedAnimationFrame {
    readonly sourceId: string;
    readonly frame: AnimationFrame;
    readonly raster: RasterFrame;
}

export function frameId(ordinal: number): string {
    return "frame-" + String(ordinal + 1).padStart(4, "0");
}

export function animationRange(inventory: AnimationInventory, start: string, end: string): readonly AnimationFrame[] | undefined {
    if (!/^[1-9]\d{0,2}$/.test(start) || !/^[1-9]\d{0,2}$/.test(end)) return;
    const first = Number(start);
    const last = Number(end);
    if (last < first || last > inventory.frames.length || last - first + 1 > animationLimit.members) return;
    return inventory.frames.slice(first - 1, last);
}

function integer(value: unknown, minimum: number, maximum: number): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

export function validAnimationInventory(value: unknown, sourceId: string): value is AnimationInventory {
    if (!value || typeof value !== "object") return false;
    const { width, height, frames, duration, loop, warnings, format, defaultImage, encodedLoop, background, sourceId: identity } = value as Partial<AnimationInventory>;
    if (identity !== sourceId || !integer(width, 1, animationLimit.axis) || !integer(height, 1, animationLimit.axis) ||
        width * height > animationLimit.area || !Array.isArray(frames) || frames.length < 2 ||
        frames.length > animationLimit.frames || width * height * frames.length > animationLimit.displayed ||
        typeof duration !== "number" || !Number.isFinite(duration) || duration < 0 || !loop ||
        (format !== undefined && format !== "apng" && format !== "webp") ||
        (format === "apng" ? defaultImage !== "frame" && defaultImage !== "poster" : defaultImage !== undefined)) return false;
    const validLoop = (loop.kind === "single" && loop.original === null) ||
        (loop.kind === "infinite" && loop.original === 0) ||
        (loop.kind === "finite" && (format ?
            integer(loop.original, 2, format === "apng" ? 0xffff_ffff : 65_535) && loop.totalPlays === loop.original :
            integer(loop.original, 1, 65_535) && loop.totalPlays === loop.original + 1));
    if (!validLoop || (format ? encodedLoop !== (loop.kind === "single" ? 1 : loop.original) : encodedLoop !== undefined) ||
        (format === "webp" ? background !== 0 : background !== undefined)) return false;
    let total = 0;
    let zeroDelay = false;
    for (const [ordinal, frame] of frames.entries()) {
        const rect = frame?.rectangle;
        if (!rect || frame.ordinal !== ordinal || frame.id !== frameId(ordinal) ||
            !integer(rect.x, 0, width - 1) || !integer(rect.y, 0, height - 1) ||
            !integer(rect.width, 1, width - rect.x) || !integer(rect.height, 1, height - rect.y) ||
            !integer(frame.centiseconds, 0, 65_535) || !integer(frame.disposal, 0, format === "webp" ? 1 : format === "apng" ? 2 : 3) ||
            (frame.blend !== "replace" && frame.blend !== "transparent-over") ||
            (format === "webp" ? (frame.codec !== "VP8" && frame.codec !== "VP8L") || typeof frame.alpha !== "boolean" :
                frame.codec !== undefined || frame.alpha !== undefined)) return false;
        if (format ? !validDelay(frame.delay) || frame.delay.format !== format || frame.milliseconds !== delayMilliseconds(frame.delay) ||
            frame.centiseconds !== Math.floor(frame.milliseconds / 10) :
            frame.delay !== undefined || frame.milliseconds !== frame.centiseconds * 10) return false;
        total += frame.milliseconds;
        zeroDelay ||= frame.milliseconds === 0;
    }
    return total === duration && validAnimationCycle(frames.map(editableFrameDelay)) && Array.isArray(warnings) &&
        (zeroDelay ? warnings.length === 1 && warnings[0] === "zero-delay" : warnings.length === 0);
}

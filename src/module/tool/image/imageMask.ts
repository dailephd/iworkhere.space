import { BACKGROUND_REMOVAL_ENVELOPE, yieldBackgroundRemovalTask } from "./backgroundRemoval";
import { validBackgroundRemovalEditablePayload, type BackgroundRemovalEditablePayload } from "./backgroundRemoval.workerType";
import type { ImageResult } from "./imageFormatCapabilities";

export type MaskPoint = Readonly<{ x: number; y: number }>;
export type MaskBrush = Readonly<{ mode: "erase" | "restore-auto" | "restore-foreground"; radius: number; softness: number }>;
export type MaskPatch = Readonly<{ x: number; y: number; width: number; height: number; before: Uint8Array }>;
export type MaskSession = {
    readonly sourceId: string; readonly width: number; readonly height: number;
    readonly sourceRgba: Uint8ClampedArray; readonly base: Uint8Array; readonly current: Uint8Array;
    revision: number;
};
type MaskRectangle = Omit<MaskPatch, "before">;
const owner = new WeakMap<MaskPatch, MaskSession>();
export const MASK_HISTORY_BYTES = 12 * 1024 * 1024;
export const maskPatchBytes = (patch: MaskPatch) => patch.before.byteLength + 32;

export function createMaskSession(input: BackgroundRemovalEditablePayload): ImageResult<MaskSession> {
    if (!validBackgroundRemovalEditablePayload(input, BACKGROUND_REMOVAL_ENVELOPE)) return { ok: false, code: "invalid-source" };
    const { sourceId, width, height, sourceRgba, baseMask } = input;
    try {
        return { ok: true, value: { sourceId, width, height, sourceRgba, base: baseMask, current: baseMask.slice(), revision: 0 } };
    } catch {
        return { ok: false, code: "resource-limit" };
    }
}

export function mapMaskPoint(point: MaskPoint, imageRect: { left: number; top: number; width: number; height: number },
    dimension: { width: number; height: number }): MaskPoint | null {
    const { left, top, width, height } = imageRect;
    if (![point.x, point.y, left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
    const x = (point.x - left) * dimension.width / width;
    const y = (point.y - top) * dimension.height / height;
    return x >= 0 && x < dimension.width && y >= 0 && y < dimension.height ? { x, y } : null;
}

function distanceSquared(x: number, y: number, a: MaskPoint, b: MaskPoint): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / length)) : 0;
    return (x - (a.x + t * dx)) ** 2 + (y - (a.y + t * dy)) ** 2;
}

function savePatch(session: MaskSession, rect: MaskRectangle): MaskPatch {
    const before = new Uint8Array(rect.width * rect.height);
    for (let row = 0; row < rect.height; row++) {
        const start = (rect.y + row) * session.width + rect.x;
        before.set(session.current.subarray(start, start + rect.width), row * rect.width);
    }
    return Object.freeze({ ...rect, before });
}

function committed(session: MaskSession, patch: MaskPatch): ImageResult<MaskPatch> {
    owner.set(patch, session);
    session.revision += 1;
    return { ok: true, value: patch };
}

export function applyMaskStroke(session: MaskSession, points: readonly MaskPoint[], brush: MaskBrush): ImageResult<MaskPatch | null> {
    const { radius, softness, mode } = brush;
    if (!Number.isInteger(radius) || radius < 1 || radius > Math.min(512, Math.max(session.width, session.height))
        || !Number.isFinite(softness) || softness < 0 || softness > 1
        || !["erase", "restore-auto", "restore-foreground"].includes(mode)) return { ok: false, code: "invalid-option" };
    const path = points.filter(({ x, y }) => x >= 0 && x < session.width && y >= 0 && y < session.height);
    if (!path.length) return { ok: true, value: null };
    let minX = session.width, minY = session.height, maxX = 0, maxY = 0;
    for (const point of path) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
    }
    const x = Math.max(0, Math.floor(minX - radius));
    const y = Math.max(0, Math.floor(minY - radius));
    const width = Math.min(session.width, Math.ceil(maxX + radius)) - x;
    const height = Math.min(session.height, Math.ceil(maxY + radius)) - y;
    let patch: MaskPatch;
    let coverage: Float64Array;
    try {
        patch = savePatch(session, { x, y, width, height });
        coverage = new Float64Array(width);
    }
    catch { return { ok: false, code: "resource-limit" }; }
    const inner = radius * (1 - softness);
    const radiusSquared = radius * radius;
    let changed = false;
    for (let row = y; row < y + height; row++) {
        const cy = row + 0.5;
        coverage.fill(Infinity);
        for (let point = 0; point < path.length; point++) {
            const a = path[point];
            const b = path[point + 1] ?? a;
            if (cy < Math.min(a.y, b.y) - radius || cy > Math.max(a.y, b.y) + radius) continue;
            const left = Math.max(x, Math.floor(Math.min(a.x, b.x) - radius));
            const right = Math.min(x + width, Math.ceil(Math.max(a.x, b.x) + radius));
            for (let col = left; col < right; col++) {
                coverage[col - x] = Math.min(coverage[col - x], distanceSquared(col + 0.5, cy, a, b));
            }
        }
        for (let col = x; col < x + width; col++) {
            const distance = coverage[col - x];
            if (distance > radiusSquared) continue;
            const weight = distance <= inner * inner ? 1 : (radius - Math.sqrt(distance)) / (radius - inner);
            const index = row * session.width + col;
            const before = session.current[index];
            const target = mode === "erase" ? 0 : mode === "restore-auto" ? session.base[index] : 255;
            const after = Math.round(before + (target - before) * weight);
            session.current[index] = after;
            changed ||= after !== before;
        }
    }
    return changed ? committed(session, patch) : { ok: true, value: null };
}

export function undoMaskPatch(session: MaskSession, patch: MaskPatch): ImageResult<null> {
    if (owner.get(patch) !== session || patch.before.length !== patch.width * patch.height
        || patch.x < 0 || patch.y < 0 || patch.x + patch.width > session.width || patch.y + patch.height > session.height) {
        return { ok: false, code: "invalid-option" };
    }
    for (let row = 0; row < patch.height; row++) {
        session.current.set(patch.before.subarray(row * patch.width, (row + 1) * patch.width), (patch.y + row) * session.width + patch.x);
    }
    owner.delete(patch);
    session.revision += 1;
    return { ok: true, value: null };
}

function* featherRows(session: MaskSession, radius: number): Generator<void, ImageResult<MaskPatch | null>> {
    if (!Number.isInteger(radius) || radius < 0 || radius > 8) return { ok: false, code: "invalid-option" };
    if (!radius) return { ok: true, value: null };
    const { width, height, current } = session;
    const span = 2 * radius + 1;
    let output: Uint8Array;
    let sums: Int32Array;
    try {
        output = new Uint8Array(current.length);
        sums = new Int32Array(width);
    } catch {
        return { ok: false, code: "resource-limit" };
    }
    const clampX = (x: number) => Math.min(width - 1, Math.max(0, x));
    function accumulate(row: number, sign: number) {
        const offset = Math.min(height - 1, Math.max(0, row)) * width;
        let sum = 0;
        for (let x = -radius; x <= radius; x++) sum += current[offset + clampX(x)];
        for (let x = 0; x < width; x++) {
            sums[x] += sign * sum;
            sum += current[offset + clampX(x + radius + 1)] - current[offset + clampX(x - radius)];
        }
    }
    for (let y = -radius; y <= radius; y++) accumulate(y, 1);
    let changed = false;
    for (let y = 0; y < height; y++) {
        if (y % 128 === 0) yield;
        for (let x = 0; x < width; x++) {
            const index = y * width + x;
            output[index] = Math.round(sums[x] / (span * span));
            changed ||= output[index] !== current[index];
        }
        accumulate(y - radius, -1);
        accumulate(y + radius + 1, 1);
    }
    if (!changed) return { ok: true, value: null };
    let patch: MaskPatch;
    try { patch = savePatch(session, { x: 0, y: 0, width, height }); }
    catch { return { ok: false, code: "resource-limit" }; }
    current.set(output);
    return committed(session, patch);
}

export function featherMask(session: MaskSession, radius: number): ImageResult<MaskPatch | null> {
    const rows = featherRows(session, radius);
    for (;;) {
        const row = rows.next();
        if (row.done) return row.value;
    }
}

export async function featherMaskWithSignal(session: MaskSession, radius: number, signal: AbortSignal): Promise<ImageResult<MaskPatch | null>> {
    const rows = featherRows(session, radius);
    for (;;) {
        if (signal.aborted) {
            rows.return({ ok: false, code: "cancelled" });
            return { ok: false, code: "cancelled" };
        }
        const row = rows.next();
        if (row.done) return row.value;
        await yieldBackgroundRemovalTask();
    }
}

export function subjectBounds(session: MaskSession): MaskRectangle | null {
    let left = session.width, top = session.height, right = -1, bottom = -1;
    for (let y = 0; y < session.height; y++) {
        for (let x = 0; x < session.width; x++) {
            const i = y * session.width + x;
            if (session.sourceRgba[i * 4 + 3] * session.current[i] < 127.5) continue;
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x);
            bottom = y;
        }
    }
    return right < left ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

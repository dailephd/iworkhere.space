import { expect, it, vi } from "vitest";
import { planByteTargetCandidates, searchOrderedByteCandidates, type ByteTargetRequest } from "./imageByteTarget";

const dimensions = { width: 400, height: 200 };
const request: ByteTargetRequest = { dimensions, format: "jpeg", maxBytes: 100, qualityFloor: 80, allowResize: false };
const byteLength = (bytes: number) => bytes;
const checkpoint = () => {};

it("I04-T01 stops at q85 on a nonmonotonic trace and never invokes q80", async () => {
    const steps = [140, 95, 110].map(bytes => vi.fn(async () => bytes));
    expect(await searchOrderedByteCandidates({ maxBytes: 100, steps, byteLength, checkpoint }))
        .toEqual({ match: 95, smallest: 95, attempts: 2 });
    expect(steps[2]).not.toHaveBeenCalled();
});

it("I04-T02 only tries the legal full-size floor-90 range and exhausts it if too large", async () => {
    const plan = planByteTargetCandidates({ ...request, qualityFloor: 90 });
    if (!plan.ok) throw Error(plan.code);
    expect(plan.value.map(row => row.quality)).toEqual([100, 95, 90]);
    const tried: (number | null)[] = [];
    const outcome = await searchOrderedByteCandidates({ maxBytes: 100, byteLength, checkpoint,
        steps: plan.value.map(({ quality }) => async () => { tried.push(quality); return 140; }) });
    expect(tried).toEqual([100, 95, 90]);
    expect(outcome).toEqual({ match: null, smallest: 140, attempts: 3 });
});

it("I04-T03 keeps exact format and geometry, rejects invalid settings and plans PNG with no quality", () => {
    const plan = planByteTargetCandidates({ ...request, format: "webp" });
    expect(plan.ok && plan.value).toEqual([100, 95, 90, 85, 80].map(quality => ({ format: "webp", dimensions, quality })));
    expect(planByteTargetCandidates({ ...request, format: "png", qualityFloor: null }))
        .toEqual({ ok: true, value: [{ format: "png", dimensions, quality: null }] });
    for (const bad of [{ qualityFloor: 81 }, { qualityFloor: null }, { maxBytes: NaN }, { maxBytes: 0 },
        { dimensions: { width: 1.5, height: 2 } }, { format: "png" as const }]) {
        expect(planByteTargetCandidates({ ...request, ...bad })).toMatchObject({ ok: false });
    }
    expect(planByteTargetCandidates({ ...request, dimensions: { width: 6001, height: 5000 } }))
        .toMatchObject({ code: "resource-limit" });
});

it("I04-T04 tries all legal qualities before smaller geometry and deduplicates 1×1", () => {
    const plan = planByteTargetCandidates({ ...request, qualityFloor: 95, allowResize: true });
    if (!plan.ok) throw Error(plan.code);
    expect(plan.value.map(({ dimensions: d, quality }) => [d.width, d.height, quality])).toEqual(
        [[400, 200], [300, 150], [200, 100], [140, 70], [100, 50]].flatMap(([w, h]) => [[w, h, 100], [w, h, 95]]));
    expect(planByteTargetCandidates({ ...request, format: "png", qualityFloor: null, dimensions: { width: 1, height: 1 }, allowResize: true }))
        .toEqual({ ok: true, value: [{ format: "png", dimensions: { width: 1, height: 1 }, quality: null }] });
});

it("I04-T05 treats 100 as inclusive, 101 as too large, and retains the first smallest tie", async () => {
    const initial = { size: 101, id: "original" }, tie = { size: 101, id: "tie" };
    const measured = (x: typeof initial) => x.size;
    expect(await searchOrderedByteCandidates({ maxBytes: 100, initial, steps: [async () => tie], byteLength: measured, checkpoint }))
        .toEqual({ match: null, smallest: initial, attempts: 1 });
    const next = vi.fn(async () => 999);
    expect(await searchOrderedByteCandidates({ maxBytes: 100, initial: 100, steps: [next], byteLength, checkpoint }))
        .toEqual({ match: 100, smallest: 100, attempts: 0 });
    expect(next).not.toHaveBeenCalled();
    for (const invalid of [NaN, 0, -1, 0.5, Infinity]) {
        await expect(searchOrderedByteCandidates({ maxBytes: invalid, steps: [], byteLength, checkpoint })).rejects.toBeInstanceOf(RangeError);
        await expect(searchOrderedByteCandidates({ maxBytes: 100, steps: [async () => invalid], byteLength, checkpoint }))
            .rejects.toBeInstanceOf(RangeError);
    }
    expect(await searchOrderedByteCandidates({ maxBytes: 100, steps: [], byteLength, checkpoint }))
        .toEqual({ match: null, smallest: null, attempts: 0 });
});

it("I04-T06 preserves abort/rejection identity and closes the iterator before requesting another step", async () => {
    const pending = Promise.withResolvers<number>();
    const sentinel = Error("cancelled");
    const closed = vi.fn();
    const asked = vi.fn();
    let cancelled = false;
    function* generate() {
        try { yield () => pending.promise; asked(); yield async () => 99; }
        finally { closed(); }
    }
    const operation = searchOrderedByteCandidates({ maxBytes: 100, steps: generate(), byteLength,
        checkpoint: () => { if (cancelled) throw sentinel; } });
    cancelled = true;
    pending.resolve(50);
    await expect(operation).rejects.toBe(sentinel);
    expect(closed).toHaveBeenCalledOnce();
    expect(asked).not.toHaveBeenCalled();
    await expect(searchOrderedByteCandidates({ maxBytes: 100, steps: [async () => { throw sentinel; }], byteLength, checkpoint }))
        .rejects.toBe(sentinel);
});

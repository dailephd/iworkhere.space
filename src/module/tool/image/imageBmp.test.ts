import { describe, expect, it } from "vitest";
import { decodeBmpPixels, encodeBmpPixels, inspectBmpHeader } from "./imageBmp";

const top = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255];
const bottom = [255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 0, 255];

function fixture(topDown: boolean) {
    const bytes = Uint8Array.of(66, 77, 78, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0, 40, 0, 0, 0,
        3, 0, 0, 0, 2, 0, 0, 0, 1, 0, 24, 0, 0, 0, 0, 0, 24, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        0, 0, 255, 0, 255, 0, 255, 0, 0, 0, 0, 0, 255, 255, 255, 0, 0, 0, 0, 255, 255, 0, 0, 0);
    if (topDown) new DataView(bytes.buffer).setInt32(22, -2, true);
    else {
        const first = bytes.slice(54, 66);
        bytes.copyWithin(54, 66);
        bytes.set(first, 66);
    }
    return bytes;
}

describe("I06 BMP binary layout", () => {
    it.each([false, true])("decodes the independently specified RGB24 rows (topDown=%s)", topDown => {
        const source = fixture(topDown);
        expect(inspectBmpHeader(source)).toMatchObject({ ok: true, value: { rowStride: 12, topDown, pixelOffset: 54 } });
        expect(decodeBmpPixels(source)).toMatchObject({ ok: true, value: { rgba: new Uint8ClampedArray([...top, ...bottom]) } });
    });

    it("writes V4 masks, bottom-up layout, exact partial alpha and opaque white or black flatten", () => {
        const frame = { width: 3, height: 1, rgba: Uint8ClampedArray.of(255, 0, 0, 128, 12, 24, 48, 0, 5, 6, 7, 255),
            color: "srgb-8bit", orientation: "normalized" } as const;
        const alpha = encodeBmpPixels(frame, "rgba32");
        if (!alpha.ok) throw new Error(alpha.code);
        const bytes = Buffer.from(alpha.value);
        expect(bytes.readUInt32LE(14)).toBe(108);
        expect(bytes.readUInt32LE(30)).toBe(3);
        expect([54, 58, 62, 66, 70].map(offset => bytes.readUInt32LE(offset))).toEqual([0xff0000, 0xff00, 0xff, 0xff000000, 0x73524742]);
        expect([...bytes.subarray(122)]).toEqual([0, 0, 255, 128, 48, 24, 12, 0, 7, 6, 5, 255]);
        expect(decodeBmpPixels(alpha.value)).toMatchObject({ ok: true, value: { rgba: frame.rgba } });
        for (const [background, pixel] of [[255, [127, 127, 255]], [0, [0, 0, 128]]] as const) {
            const opaque = encodeBmpPixels(frame, "rgb24", { r: background, g: background, b: background });
            if (!opaque.ok) throw new Error(opaque.code);
            expect([...opaque.value.slice(54, 57)]).toEqual(pixel);
            expect([...opaque.value.slice(-3)]).toEqual([0, 0, 0]);
        }
        bytes.writeUInt32LE(0, 66);
        expect(inspectBmpHeader(bytes)).toMatchObject({ ok: false, code: "unsupported-representation" });
        bytes.writeUInt32LE(0, 30);
        expect(inspectBmpHeader(bytes)).toMatchObject({ ok: false, code: "unsupported-representation" });
    });

    it("rejects invalid offsets, declared file length, unsupported header and oversized geometry", () => {
        expect(inspectBmpHeader(fixture(true).subarray(0, 77)).ok).toBe(false);
        for (const [offset, value] of [[10, 53], [14, 12], [22, 0], [26, 2], [30, 1], [34, 3]]) {
            const bytes = fixture(true);
            new DataView(bytes.buffer).setUint32(offset, value, true);
            expect(inspectBmpHeader(bytes).ok).toBe(false);
        }
        const bytes = fixture(true);
        const view = new DataView(bytes.buffer);
        view.setInt32(18, 30_000_001, true);
        view.setInt32(22, 1, true);
        expect(inspectBmpHeader(bytes)).toMatchObject({ ok: false, code: "resource-limit" });
    });
});

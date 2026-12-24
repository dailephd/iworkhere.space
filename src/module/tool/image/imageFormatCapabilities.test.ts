import { describe, expect, expectTypeOf, it } from "vitest";
import { getImageCapability, type CapabilityDecision, type ExtendedFormat, type ImageOperation, type RepresentationKind } from "./imageFormatCapabilities";
import type { ImageFileFormat } from "./imageFile";
import { imageConverterOutputOptions } from "./imageConverter";

const formats: readonly ExtendedFormat[] = ["jpeg", "png", "webp", "svg", "ico", "bmp", "avif"];
const operations: readonly ImageOperation[] = [
    "converter-raster", "converter-trace", "converter-icon", "converter-extract-frame", "resize", "compress", "heic-convert", "cutout",
];
const kinds: readonly RepresentationKind[] = [
    "still-raster", "vector-document", "image-collection", "animation", "multipage-document", "auxiliary-image", "unknown",
];
const sourceKind: Record<ExtendedFormat, RepresentationKind> = {
    jpeg: "still-raster", png: "still-raster", webp: "still-raster", svg: "vector-document",
    ico: "image-collection", bmp: "still-raster", avif: "still-raster",
};

interface CapabilityFixture {
    allowed?: Partial<Record<ExtendedFormat, readonly ExtendedFormat[]>>;
    pending?: Partial<Record<ExtendedFormat, readonly ExtendedFormat[]>>;
}

const expected: Record<ImageOperation, CapabilityFixture> = {
    "converter-raster": {
        allowed: {
            jpeg: ["png", "webp", "bmp", "avif"], png: ["jpeg", "webp", "bmp", "avif"], webp: ["jpeg", "png", "bmp", "avif"],
            svg: ["jpeg", "png", "webp"], bmp: ["jpeg", "png", "webp"], avif: ["jpeg", "png", "webp"],
        },
    },
    "converter-trace": { allowed: { jpeg: ["svg"], png: ["svg"] } },
    "converter-icon": { allowed: { jpeg: ["ico"], png: ["ico"], webp: ["ico"], svg: ["ico"] } },
    "converter-extract-frame": { allowed: { ico: ["jpeg", "png", "webp"] } },
    resize: { allowed: { jpeg: ["jpeg"], png: ["png"], webp: ["webp"] } },
    compress: {
        allowed: { jpeg: ["jpeg", "webp", "avif"], png: ["jpeg", "png", "webp", "avif"], webp: ["jpeg", "webp", "avif"] },
    },
    "heic-convert": {},
    cutout: { allowed: { jpeg: ["png"], png: ["png"], webp: ["png"] } },
};

describe("I01-T01 capability matrix", () => {
    it.each(operations)("checks every source, target, representation and selection for %s", operation => {
        for (const source of formats) {
            for (const target of formats) {
                for (const kind of kinds) {
                    for (const selectedItem of [false, true]) {
                        let decision: CapabilityDecision = "unsupported";
                        if (kind === sourceKind[source]) {
                            if (expected[operation].allowed?.[source]?.includes(target)) {
                                decision = operation === "converter-extract-frame" && !selectedItem ? "requires-item-selection" : "allowed-by-contract";
                            }
                            if (expected[operation].pending?.[source]?.includes(target)) {
                                decision = operation === "converter-extract-frame" && !selectedItem
                                    ? "requires-item-selection" : "qualification-pending";
                            }
                        }
                        const query = { operation, source, target, kind, selectedItem };
                        expect(getImageCapability(query), JSON.stringify(query)).toBe(decision);
                    }
                }
            }
        }
    });
});

describe("I01-T08 legacy compatibility", () => {
    it("preserves the exact legacy format type and six distinct native conversion directions", () => {
        expectTypeOf<ImageFileFormat>().toEqualTypeOf<"jpeg" | "png" | "webp">();
        expect(imageConverterOutputOptions("jpeg")).toEqual(["png", "webp"]);
        expect(imageConverterOutputOptions("png")).toEqual(["jpeg", "webp"]);
        expect(imageConverterOutputOptions("webp")).toEqual(["jpeg", "png"]);
    });
});

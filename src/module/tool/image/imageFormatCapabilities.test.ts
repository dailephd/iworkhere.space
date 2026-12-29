import { describe, expect, expectTypeOf, it } from "vitest";
import { getImageCapability, type CapabilityDecision, type ExtendedFormat, type ImageOperation, type RepresentationKind } from "./imageFormatCapabilities";
import type { ImageFileFormat } from "./imageFile";
import { imageConverterOutputOptions } from "./imageConverter";

const formats: readonly ExtendedFormat[] = ["jpeg", "png", "webp", "svg", "ico", "bmp", "avif", "gif", "tiff"];
const operations: readonly ImageOperation[] = [
    "converter-raster", "converter-trace", "converter-icon", "converter-extract-frame", "converter-extract-pages",
    "converter-create-tiff", "converter-extract-animation", "converter-create-gif",
    "resize", "compress", "heic-convert", "cutout",
];
const kinds: readonly RepresentationKind[] = [
    "still-raster", "vector-document", "image-collection", "animation", "multipage-document", "auxiliary-image", "unknown",
];
const sourceKind: Record<ExtendedFormat, RepresentationKind> = {
    jpeg: "still-raster", png: "still-raster", webp: "still-raster", svg: "vector-document",
    ico: "image-collection", bmp: "still-raster", avif: "still-raster", gif: "animation", tiff: "multipage-document",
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
    "converter-extract-pages": { allowed: { tiff: ["png", "jpeg", "webp"] } },
    "converter-create-tiff": { allowed: { jpeg: ["tiff"], png: ["tiff"], webp: ["tiff"] } },
    "converter-extract-animation": { allowed: { gif: ["png"] } },
    "converter-create-gif": { allowed: { jpeg: ["gif", "webp"], png: ["gif", "webp"], webp: ["gif", "webp"], gif: ["gif", "webp"] } },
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
                                decision = (operation === "converter-extract-frame" || operation === "converter-extract-pages" || operation === "converter-extract-animation") && !selectedItem
                                    ? "requires-item-selection" : "allowed-by-contract";
                            }
                            if (expected[operation].pending?.[source]?.includes(target)) {
                                decision = operation === "converter-extract-frame" && !selectedItem
                                    ? "requires-item-selection" : "qualification-pending";
                            }
                        }
                        if (kind === "animation" && (source === "png" || source === "webp")) {
                            if (operation === "converter-extract-animation" && target === "png") {
                                decision = selectedItem ? "allowed-by-contract" : "requires-item-selection";
                            }
                            if (operation === "converter-create-gif" && (target === "gif" || target === "webp")) decision = "allowed-by-contract";
                        }
                        const query = { operation, source, target, kind, selectedItem };
                        expect(getImageCapability(query), JSON.stringify(query)).toBe(decision);
                    }
                }
            }
        }
    });
});

describe("B4 APNG output capability", () => {
    it.each(["gif", "png", "webp"] as const)("admits %s animations for APNG output only in Animation", source => {
        expect(getImageCapability({ operation: "converter-create-gif", source, target: "apng", kind: "animation", selectedItem: true })).toBe("allowed-by-contract");
        expect(getImageCapability({ operation: "converter-raster", source, target: "apng", kind: "animation", selectedItem: true })).toBe("unsupported");
    });

    it.each(["jpeg", "png", "webp"] as const)("admits ordered %s stills for APNG", source => {
        expect(getImageCapability({ operation: "converter-create-gif", source, target: "apng", kind: "still-raster", selectedItem: true })).toBe("allowed-by-contract");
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

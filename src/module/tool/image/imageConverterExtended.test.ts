import { expect, it } from "vitest";
import { extendedConverterTargets } from "./imageConverterExtended";
import type { SourceDescriptor } from "./imageSourceAdmission.client";

it("publishes only the authorized direction order and requires the actual selected ICO item", () => {
    const source = { sourceId: "source", kind: "still-raster", byteLength: 1, orientation: "normalized", alpha: "unknown", warnings: [] } as const;
    const targets = (format: SourceDescriptor["format"], kind: SourceDescriptor["kind"] = "still-raster") =>
        extendedConverterTargets({ ...source, format, kind }, undefined);
    expect(targets("jpeg")).toEqual(["png", "webp", "svg", "ico", "bmp"]);
    expect(targets("png")).toEqual(["jpeg", "webp", "svg", "ico", "bmp"]);
    expect(targets("webp")).toEqual(["jpeg", "png", "ico", "bmp"]);
    expect(targets("svg", "vector-document")).toEqual(["png", "jpeg", "webp", "ico"]);
    expect(targets("bmp")).toEqual(["png", "jpeg", "webp"]);
    expect(targets("avif")).toEqual(["png", "jpeg", "webp"]);
    const png = { ...source, format: "png", dimensions: { width: 1920, height: 1080 } } as const;
    expect(extendedConverterTargets(png, undefined, true)).toEqual(["jpeg", "webp", "svg", "ico", "bmp", "avif"]);
    expect(extendedConverterTargets({ ...png, dimensions: { width: 1921, height: 1080 } }, undefined, true)).not.toContain("avif");
    expect(targets("png", "animation")).toEqual([]);
    const icon = { ...source, format: "ico", kind: "image-collection",
        items: [{ itemId: "ico-frame-2", width: 16, height: 16, role: "unknown" }] } as const;
    expect(extendedConverterTargets(icon, undefined)).toEqual([]);
    expect(extendedConverterTargets(icon, "ico-frame-0")).toEqual([]);
    expect(extendedConverterTargets(icon, "ico-frame-2")).toEqual(["png", "jpeg", "webp"]);
});

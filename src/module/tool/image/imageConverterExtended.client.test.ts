import { expect, it } from "vitest";
import { convertExtendedImage, inspectExtendedConverterSource, previewExtendedConverterSource } from "./imageConverterExtended.client";

const bytes = Uint8Array.of(66, 77, 58, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0, 40, 0, 0, 0,
    1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 24, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0);

it("binds source by signature and exact file identity before using a supported pair", async () => {
    const signal = new AbortController().signal;
    const file = new File([bytes], "wrong.svg", { type: "image/svg+xml" });
    const inspected = await inspectExtendedConverterSource(file, "test", signal);
    if (!inspected.ok) throw new Error(inspected.code);
    expect(inspected.value).toMatchObject({ format: "bmp", kind: "still-raster", dimensions: { width: 1, height: 1 } });
    const replacement = new File([bytes], file.name, { type: file.type });
    const request = { file, descriptor: inspected.value, sourceId: "test", artifactId: "output", signal, settings: { target: "png" } } as const;
    expect(await convertExtendedImage({ ...request, file: replacement })).toMatchObject({ ok: false, code: "invalid-source" });
    expect(await convertExtendedImage({ ...request, sourceId: "old" })).toMatchObject({ ok: false, code: "invalid-source" });
    expect(await previewExtendedConverterSource(replacement, inspected.value, undefined, signal)).toMatchObject({ ok: false, code: "invalid-source" });
    expect(await convertExtendedImage({ ...request, settings: { target: "ico", sizes: [16] } })).toMatchObject({ ok: false, code: "invalid-option" });
});

it("rejects an animated PNG marker before attempting native decode", async () => {
    const buffer = Buffer.alloc(8 + 25 + 20 + 12);
    buffer.set([137, 80, 78, 71, 13, 10, 26, 10]);
    buffer.writeUInt32BE(13, 8); buffer.write("IHDR", 12);
    buffer.writeUInt32BE(8, 33); buffer.write("acTL", 37);
    buffer.write("IEND", 57);
    expect(await inspectExtendedConverterSource(new File([buffer], "animated.png"), "animation", new AbortController().signal))
        .toMatchObject({ ok: false, code: "unsupported-representation" });
});

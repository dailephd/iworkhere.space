import { afterEach, expect, it, vi } from "vitest";
import { allocateArchiveNames, packageImageArchive } from "./imageArchive.client";

const signal = () => new AbortController().signal;
afterEach(() => vi.restoreAllMocks());

it("I03-T03 reserves names, normalizes UTF-8 and checks the portable name boundary", () => {
    expect(allocateArchiveNames(["photo.png", "PHOTO.PNG", "photo-2.png", "relative/cafe\u0301.png"])).toEqual({
        ok: true, value: ["photo.png", "PHOTO-3.PNG", "photo-2.png", "café.png"],
    });
    for (const name of ["", "../file", "a/./file", "a/../file", "C:file", "/root", "\\\\host\\share",
        "file.", "file ", "\u0001a", "x\ud800", "COM1.png", "aux.jpg", "lpt².png", "é".repeat(128)]) {
        expect(allocateArchiveNames([name])).toMatchObject({ ok: false, code: "invalid-option" });
    }
    expect(allocateArchiveNames(["é".repeat(125) + "a.png"])).toMatchObject({ ok: true });
});

it("I03-T04 writes deterministic little-endian STORE and uncompressed bytes", async () => {
    const result = await packageImageArchive([{ name: "café.png", blob: new Blob(["abc"]) }], signal());
    if (!result.ok) throw Error(result.code);
    const bytes = Buffer.from(await result.value.blob.arrayBuffer());
    expect(result.value.blob.type).toBe("application/zip");
    expect(bytes.length).toBe(22 + 76 + 2 * 9 + 3);
    expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
    expect(bytes.readUInt32LE(14)).toBe(0x352441c2);
    expect(bytes.subarray(39, 42).toString()).toBe("abc");
    expect(bytes.readUInt32LE(42)).toBe(0x02014b50);
    expect(result.value.entries[0]).toEqual({ name: "café.png", byteLength: 3,
        sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" });
    const again = await packageImageArchive([{ name: "café.png", blob: new Blob(["abc"]) }], signal());
    if (!again.ok) throw Error(again.code);
    expect(Buffer.from(await again.value.blob.arrayBuffer())).toEqual(bytes);
});

it("I03-T02 publishes no ZIP when a digest completes after abort", async () => {
    const digest = Promise.withResolvers<ArrayBuffer>();
    const spy = vi.spyOn(crypto.subtle, "digest").mockReturnValue(digest.promise);
    const controller = new AbortController();
    const entry = [{ name: "file.png", blob: new Blob(["abc"]) }];
    const pending = packageImageArchive(entry, controller.signal);
    await vi.waitFor(() => expect(spy).toHaveBeenCalledOnce());
    controller.abort();
    digest.resolve(new ArrayBuffer(32));
    expect(await pending).toMatchObject({ ok: false, code: "cancelled" });
    expect(await packageImageArchive(entry, controller.signal)).toMatchObject({ ok: false, code: "cancelled" });
    expect(spy).toHaveBeenCalledOnce();
});

it("I03-T05 rejects unsafe duplicates, 21 entries and 25 MiB + 1 before reading", async () => {
    const blob = new Blob([new Uint8Array(26_214_401)]);
    const reader = vi.spyOn(blob, "arrayBuffer");
    expect(await packageImageArchive([{ name: "over.png", blob }], signal())).toMatchObject({ ok: false, code: "resource-limit" });
    const tiny = new Blob(["a"]);
    expect(await packageImageArchive(Array.from({ length: 21 }, (_, n) => ({ name: n + ".png", blob: tiny })), signal()))
        .toMatchObject({ ok: false, code: "resource-limit" });
    expect(await packageImageArchive([{ name: "A.png", blob: tiny }, { name: "a.png", blob: tiny }], signal()))
        .toMatchObject({ ok: false, code: "invalid-option" });
    expect(reader).not.toHaveBeenCalled();
});

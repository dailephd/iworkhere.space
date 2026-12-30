import { expect, it } from "vitest";
import { packageImageArchive } from "./imageArchive.client";
import { readImageArchiveOutput } from "./imageArchiveReadback.client";
import { verifyImageOutput } from "./imageOutputVerification.client";

const signal = new AbortController().signal;
async function fixture() {
    const result = await packageImageArchive([{ name: "a.png", blob: new Blob(["abc"]) }, { name: "b.png", blob: new Blob(["def"]) }], signal);
    if (!result.ok) throw Error(result.code);
    return result.value;
}

it("I03-T04 independently reads archive format and the expected member digests", async () => {
    const { blob, entries } = await fixture();
    expect(await readImageArchiveOutput(blob, signal)).toEqual({ ok: true, value: {
        kind: "archive", format: "zip", entries: [
            { name: "a.png", byteLength: 3, sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" },
            { name: "b.png", byteLength: 3, sha256: "cb8379ac2098aa165029e3938a51da0bcecfc008fd6795f401178647f96c5b34" },
        ],
    } });
    const verified = await verifyImageOutput({ artifactId: "zip", sourceId: "source", blob, filename: "output.zip",
        expected: { kind: "archive", format: "zip", entries }, losses: [], signal }, readImageArchiveOutput);
    expect(verified.ok && verified.value.blob).toBe(blob);
    expect(await verifyImageOutput({ artifactId: "zip", sourceId: "source", blob, filename: "output.zip",
        expected: { kind: "archive", format: "zip", entries: entries.slice(0, 1) }, losses: [], signal }, readImageArchiveOutput))
        .toMatchObject({ ok: false, code: "verification-failed" });
    expect(await verifyImageOutput({ artifactId: "zip", sourceId: "source", blob, filename: "output.zip",
        expected: { kind: "archive", format: "zip", entries: [...entries].reverse() }, losses: [], signal }, readImageArchiveOutput))
        .toMatchObject({ ok: false, code: "verification-failed" });
    const truncated = blob.slice(0, -1, "application/zip");
    expect(await verifyImageOutput({ artifactId: "zip", sourceId: "source", blob: truncated, filename: "output.zip",
        expected: { kind: "archive", format: "zip", entries }, losses: [], signal }, readImageArchiveOutput))
        .toMatchObject({ ok: false, code: "verification-failed" });
});

it("I03-T04 rejects corruption, duplicate names, offsets, flags, trailing bytes and wrong MIME", async () => {
    const { blob } = await fixture();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    for (const offset of [6, 14, 30, 35, 76 + 8, 76 + 42, bytes.length - 12]) {
        const changed = bytes.slice();
        changed[offset] ^= 1;
        expect(await readImageArchiveOutput(new Blob([changed], { type: "application/zip" }), signal))
            .toMatchObject({ ok: false, code: "verification-failed" });
    }
    const duplicate = bytes.slice();
    duplicate[38 + 30] = 97;
    duplicate[76 + 51 + 46] = 97;
    expect(await readImageArchiveOutput(new Blob([duplicate], { type: "application/zip" }), signal)).toMatchObject({ ok: false });
    expect(await readImageArchiveOutput(new Blob([bytes, "x"], { type: "application/zip" }), signal)).toMatchObject({ ok: false });
    expect(await readImageArchiveOutput(new Blob([bytes], { type: "image/png" }), signal)).toMatchObject({ ok: false });
    const abort = new AbortController();
    abort.abort();
    expect(await readImageArchiveOutput(blob, abort.signal)).toMatchObject({ ok: false, code: "cancelled" });
});

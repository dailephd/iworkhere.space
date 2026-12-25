import { expect, it } from "vitest";
import { isHeicPhotoRequest, readHeicPhotoReply, type HeicPhotoRequest } from "./heicConverter.workerType";

const request: HeicPhotoRequest = {
    protocol: "heic-photo-r9", id: 1, sourceId: "photo-1", operation: "convert-photo",
    file: new File(["photo"], "source.heic"), selection: "decoder-default", expectedWidth: 480, expectedHeight: 320,
    options: { target: "webp", quality: 90 },
};
const reply = {
    protocol: request.protocol, id: request.id, sourceId: request.sourceId, status: "converted",
    selection: request.selection, sourceWidth: 480, sourceHeight: 320, blob: new Blob(["encoded"], { type: "image/webp" }),
};

it("admits only the bounded photo request", () => {
    expect(isHeicPhotoRequest(request)).toBe(true);
    for (const changes of [
        { id: 0 }, { id: Infinity }, { sourceId: " " }, { protocol: "legacy" }, { operation: "convert" },
        { selection: "primary" }, { extra: true }, { expectedWidth: 0 }, { expectedHeight: 62_501 },
        { file: new Blob(["data"]) }, { file: new File([], "empty.heic") },
        { options: { target: "webp", quality: 91 } }, { options: { target: "png", quality: 90 } },
        { options: { target: "heic" } },
    ]) expect(isHeicPhotoRequest({ ...request, ...changes })).toBe(false);
});

it("binds success to the exact photo identity, dimensions and requested MIME", () => {
    expect(readHeicPhotoReply(reply, request)).toEqual(reply);
    for (const changes of [
        { id: 2 }, { sourceId: "photo-2" }, { protocol: "legacy" }, { selection: "primary" },
        { sourceWidth: 481 }, { status: "inspected" }, { diagnostics: "private" },
        { blob: new Blob(["encoded"], { type: "image/png" }) }, { blob: new Blob([], { type: "image/webp" }) },
    ]) expect(readHeicPhotoReply({ ...reply, ...changes }, request)).toBeNull();
});

it("accepts only bounded error replies", () => {
    const failure = { protocol: request.protocol, id: request.id, sourceId: request.sourceId, status: "error", category: "decode-failed" };
    expect(readHeicPhotoReply(failure, request)).toEqual(failure);
    expect(readHeicPhotoReply({ ...failure, category: "unexpected" }, request)).toBeNull();
    expect(readHeicPhotoReply({ ...failure, message: "private" }, request)).toBeNull();
});

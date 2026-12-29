import { describe, expect, it, vi } from "vitest";
import { readImageArchiveOutput } from "@/module/tool/image/imageArchiveReadback.client";
import { prepareSlideArchive, slideArchiveLimit } from "./slideArchive.client";
import type { WorkflowArtifact } from "./type";

vi.mock("@/module/tool/image/imageArchiveReadback.client", { spy: true });

const signal = () => new AbortController().signal;

function slide(name: string, mimeType = "image/png", blob = new Blob([new Uint8Array([1, 2, 3])], { type: mimeType })): WorkflowArtifact {
    return { name, mimeType, blob, sizeBytes: blob.size };
}

describe("slide ZIP packaging", () => {
    it("preserves order and unique names and resolves duplicates by output position", async () => {
        const output = [
            slide("slide.png"), slide("other.jpg", "image/jpeg"), slide("SLIDE.png"), slide("slide-3.png"),
        ];
        const prepared = await prepareSlideArchive(output, signal());
        if (prepared.status !== "ready") throw new Error("Expected a verified ZIP");
        expect(prepared.blob.type).toBe("application/zip");
        const readback = await readImageArchiveOutput(prepared.blob, signal());
        expect(readback).toMatchObject({ ok: true, value: { entries: [
            { name: "slide.png" }, { name: "other.jpg" }, { name: "SLIDE-3-2.png" }, { name: "slide-3.png" },
        ] } });
    });

    it("rejects unsafe names and malformed readback facts", async () => {
        expect(await prepareSlideArchive([slide("../slide.png")], signal())).toEqual({ status: "failed" });
        vi.mocked(readImageArchiveOutput).mockResolvedValueOnce({
            ok: true, value: { kind: "archive", format: "zip", entries: [] },
        });
        expect(await prepareSlideArchive([slide("slide.png")], signal())).toEqual({ status: "failed" });
    });

    it("enforces member, payload and final ZIP limits independently", async () => {
        const tooMany = Array.from({ length: 21 }, (_, index) => slide(`slide-${index}.png`));
        expect(slideArchiveLimit(tooMany)).toMatch(/20 slide images/);
        expect(await prepareSlideArchive(tooMany, signal())).toEqual({ status: "unavailable" });

        const bytes = new Uint8Array(25 * 1024 * 1024);
        const atLimit = slide("large.png", "image/png", new Blob([bytes], { type: "image/png" }));
        expect(slideArchiveLimit([atLimit, slide("second.png")])).toMatch(/25 MiB/);
        expect(slideArchiveLimit([atLimit])).toBeNull();
        expect(await prepareSlideArchive([atLimit], signal())).toEqual({ status: "unavailable" });
    }, 20_000);

    it("withholds the ZIP when the operation is cancelled during readback", async () => {
        const controller = new AbortController();
        vi.mocked(readImageArchiveOutput).mockImplementationOnce(async () => {
            controller.abort();
            return { ok: false, code: "cancelled" };
        });
        expect(await prepareSlideArchive([slide("slide.png")], controller.signal)).toEqual({ status: "cancelled" });
    });
});

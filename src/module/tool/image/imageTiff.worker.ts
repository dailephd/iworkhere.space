import { multipageFailure } from "./imageMultipage";
import { inspectTiff } from "./imageTiff";
import { decodeTiffPage } from "./imageTiffDecode";
import { validTiffRequest, type TiffRequest, type TiffResponse } from "./imageTiff.workerType";

async function run(request: TiffRequest): Promise<TiffResponse> {
    const { sourceId, requestId, operation, file } = request;
    const identity = { sourceId, requestId };
    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const inspection = inspectTiff(bytes, sourceId);
        if (operation === "inspect") return { ...identity, operation,
            result: inspection.ok ? { ok: true, value: inspection.value.inventory } : inspection };
        const { ordinal, pageId } = request;
        const reference = inspection.ok ? inspection.value.decoder[ordinal] : undefined;
        const result = reference?.page.id === pageId
            ? await decodeTiffPage(bytes, sourceId, reference, operation === "thumbnail", new AbortController().signal)
            : multipageFailure("protocol-failed", "decode");
        return { ...identity, operation, ordinal, pageId, result };
    } catch {
        const result = multipageFailure(operation === "inspect" ? "invalid-source" : "decode-failed",
            operation === "inspect" ? "admit" : "decode");
        return operation === "inspect" ? { ...identity, operation, result }
            : { ...identity, operation, pageId: request.pageId, ordinal: request.ordinal, result };
    }
}

self.onmessage = async ({ data }: MessageEvent<unknown>) => {
    if (!validTiffRequest(data)) throw new Error("Invalid TIFF worker request");
    const response = await run(data);
    const transfer = response.operation !== "inspect" && response.result.ok ? [response.result.value.raster.rgba.buffer] : [];
    self.postMessage(response, { transfer });
};

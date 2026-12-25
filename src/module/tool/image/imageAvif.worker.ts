import makeAvifEncoder, { type AVIFModule } from "@jsquash/avif/codec/enc/avif_enc.js";
import { MAX_SOURCE_BYTES } from "./imageFile";
import { inspectAvifWorkerRequest, positiveInteger, type AvifWorkerRequest, type AvifWorkerResponse } from "./imageAvif.workerType";

const scope = self as unknown as {
    onmessage: ((event: MessageEvent<unknown>) => void) | null;
    postMessage: (response: AvifWorkerResponse, transfer?: Transferable[]) => void;
};

scope.onmessage = async ({ data }) => {
    scope.onmessage = null;
    const request = data as AvifWorkerRequest;
    const id = request?.id;
    if (!positiveInteger(id)) {
        scope.postMessage({ id: 1, type: "failed", code: "protocol-failed" });
        return;
    }
    const invalid = inspectAvifWorkerRequest(data);
    if (invalid) {
        scope.postMessage({ id, type: "failed", code: invalid });
        return;
    }

    let codec: AVIFModule;
    try {
        codec = await makeAvifEncoder();
    } catch {
        scope.postMessage({ id, type: "failed", code: "runtime-unavailable" });
        return;
    }
    try {
        const output = codec.encode(new Uint8Array(request.rgba), request.width, request.height, {
            quality: request.quality, qualityAlpha: 100, denoiseLevel: 0, tileRowsLog2: 0, tileColsLog2: 0,
            speed: 6, subsample: 3, chromaDeltaQ: false, sharpness: 0, tune: 0, enableSharpYUV: false, bitDepth: 8,
        });
        if (!output?.length || output.length > MAX_SOURCE_BYTES) {
            scope.postMessage({ id, type: "failed", code: output?.length ? "resource-limit" : "encode-failed" });
            return;
        }
        const bytes = output.slice().buffer;
        scope.postMessage({ id, type: "result", bytes }, [bytes]);
    } catch (error) {
        scope.postMessage({ id, type: "failed", code: error instanceof RangeError ? "resource-limit" : "encode-failed" });
    }
};

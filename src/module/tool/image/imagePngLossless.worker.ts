import upng from "@pdf-lib/upng";
import { inspectPngLosslessRequest, PNG_LOSSLESS_PROTOCOL, validPngJobId,
    type PngLosslessRequest, type PngLosslessResponse } from "./imagePngLossless.workerType";

const scope = self as unknown as {
    onmessage: ((event: MessageEvent<unknown>) => void) | null;
    postMessage(response: PngLosslessResponse): void;
};

scope.onmessage = ({ data }) => {
    scope.onmessage = null;
    const request = data as PngLosslessRequest;
    const id = validPngJobId(request?.id) ? request.id : 1;
    const envelope = { protocol: PNG_LOSSLESS_PROTOCOL, id } as const;
    const invalid = inspectPngLosslessRequest(data);
    if (invalid) {
        scope.postMessage({ ...envelope, type: "failed", code: invalid });
        return;
    }
    if (typeof upng?.encode !== "function") {
        scope.postMessage({ ...envelope, type: "failed", code: "runtime-unavailable" });
        return;
    }
    try {
        const bytes = upng.encode([request.rgba], request.width, request.height, 0);
        if (!(bytes instanceof ArrayBuffer) || !bytes.byteLength) {
            scope.postMessage({ ...envelope, type: "failed", code: "encode-failed" });
            return;
        }
        scope.postMessage({ ...envelope, type: "result", png: new Blob([bytes], { type: "image/png" }) });
    } catch (error) {
        scope.postMessage({ ...envelope, type: "failed", code: error instanceof RangeError ? "resource-limit" : "encode-failed" });
    }
};

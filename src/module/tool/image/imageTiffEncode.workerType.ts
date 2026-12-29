import { multipageLimit, validTiffCreationCount, validTiffCreationPages, validTiffDimensions, validTiffSourceId,
    type TiffCreationCompression, type TiffCreationOperation, type TiffCreationPage } from "./imageMultipage";

export interface TiffEncodeIdentity {
    readonly id: number;
    readonly sourceId: string;
    readonly revision: number;
}

export interface TiffEncodeSequence {
    readonly operation: TiffCreationOperation;
    readonly compression: TiffCreationCompression;
    readonly pages: readonly TiffCreationPage[];
}

export type TiffEncodeRequest = TiffEncodeIdentity & (
    { readonly type: "start"; readonly sequence: TiffEncodeSequence } |
    { readonly type: "page"; readonly page: TiffCreationPage; readonly rgba: ArrayBuffer }
);

export type TiffEncodeFailure = "protocol-failed" | "encode-failed" | "resource-limit" | "runtime-unavailable";

export type TiffEncodeResponse = TiffEncodeIdentity & (
    { readonly type: "ready" } |
    { readonly type: "accepted"; readonly page: TiffCreationPage } |
    { readonly type: "encoded"; readonly page: TiffCreationPage; readonly blob: Blob; readonly byteLength: number } |
    { readonly type: "failed"; readonly code: TiffEncodeFailure }
);

function validIdentity(value: TiffEncodeIdentity) {
    return Number.isSafeInteger(value.id) && value.id > 0 && validTiffSourceId(value.sourceId) &&
        Number.isSafeInteger(value.revision) && value.revision >= 0;
}

export function sameTiffEncodeIdentity(a: TiffEncodeIdentity, b: TiffEncodeIdentity) {
    return a.id === b.id && a.sourceId === b.sourceId && a.revision === b.revision;
}

export function sameTiffEncodePage(a: TiffCreationPage | undefined, b: TiffCreationPage) {
    return !!a && a.id === b.id && a.ordinal === b.ordinal && a.width === b.width && a.height === b.height;
}

export function validTiffEncodeRequest(value: unknown): value is TiffEncodeRequest {
    if (!value || typeof value !== "object") return false;
    const request = value as TiffEncodeRequest;
    if (!validIdentity(request)) return false;
    if (request.type === "start") {
        const sequence = request.sequence;
        return !!sequence && (sequence.compression === 1 || sequence.compression === 8) && validTiffCreationPages(sequence.pages) &&
            validTiffCreationCount(sequence.operation, sequence.pages.length);
    }
    if (request.type !== "page" || !request.page || !(request.rgba instanceof ArrayBuffer)) return false;
    const { id, ordinal, width, height } = request.page;
    return validTiffSourceId(id) && Number.isSafeInteger(ordinal) && ordinal >= 0 && ordinal < multipageLimit.pages &&
        validTiffDimensions(width, height) && request.rgba.byteLength === width * height * 4;
}

export function validTiffEncodeResponse(value: unknown, identity: TiffEncodeIdentity, sequence: TiffEncodeSequence,
    expected?: TiffCreationPage): value is TiffEncodeResponse {
    if (!value || typeof value !== "object") return false;
    const response = value as TiffEncodeResponse;
    if (!sameTiffEncodeIdentity(response, identity)) return false;
    if (response.type === "failed") return ["protocol-failed", "encode-failed", "resource-limit", "runtime-unavailable"].includes(response.code);
    if (!expected) return response.type === "ready";
    if (response.type !== "accepted" && response.type !== "encoded") return false;
    if (!sameTiffEncodePage(response.page, expected)) return false;
    if (expected.ordinal !== sequence.pages.length - 1) return response.type === "accepted";
    return response.type === "encoded" && response.blob instanceof Blob && response.blob.type === "image/tiff" &&
        response.byteLength === response.blob.size && response.byteLength >= 8 && response.byteLength <= multipageLimit.retained;
}

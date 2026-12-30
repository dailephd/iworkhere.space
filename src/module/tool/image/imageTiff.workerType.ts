import type { ImageResult } from "./imageFormatCapabilities";
import {
    multipageLimit, tiffPageId, validTiffSourceId, type DecodedMultipagePage, type MultipageInventory,
} from "./imageMultipage";

interface TiffIdentity {
    readonly requestId: string;
    readonly sourceId: string;
}

export type TiffRequest = TiffIdentity & { readonly file: Blob } & (
    | { readonly operation: "inspect" }
    | { readonly operation: "decode" | "thumbnail"; readonly pageId: string; readonly ordinal: number }
);

export type TiffResponse = TiffIdentity & (
    | { readonly operation: "inspect"; readonly result: ImageResult<MultipageInventory> }
    | { readonly operation: "decode" | "thumbnail"; readonly pageId: string; readonly ordinal: number;
        readonly result: ImageResult<DecodedMultipagePage> }
);

export function validTiffRequest(value: unknown): value is TiffRequest {
    if (!value || typeof value !== "object") return false;
    const request = value as TiffRequest;
    if (!validTiffSourceId(request.sourceId) || typeof request.requestId !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(request.requestId) || !(request.file instanceof Blob) ||
        request.file.size <= 0 || request.file.size > multipageLimit.source) return false;
    return request.operation === "inspect" ||
        ((request.operation === "decode" || request.operation === "thumbnail") && Number.isInteger(request.ordinal) &&
            request.ordinal >= 0 && request.ordinal < multipageLimit.pages &&
            request.pageId === tiffPageId(request.sourceId, request.ordinal));
}

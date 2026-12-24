import { MAX_SOURCE_BYTES } from "./imageFile";
import { EXIF_FIELD_LABEL, isExifOrientation, ownExifValue, validateExifDimension,
    type ExifErrorCode, type ExifInspection, type ExifRetention, type InspectionFamily, type MetadataField,
} from "./exifMetadata";

export interface ExifWorkerRequest { id: number; operation: "inspect" | "remove"; bytes: ArrayBuffer }
export type ExifWorkerResponse = { id: number; status: "inspected"; inspection: ExifInspection } |
    { id: number; status: "removed"; mime: "image/jpeg"; bytes: ArrayBuffer; retention: ExifRetention } |
    { id: number; status: "failed"; code: ExifErrorCode };

const errorCode: ReadonlySet<ExifErrorCode> = new Set([
    "empty", "size", "not-jpeg", "read", "dimensions", "structure", "segment-limit", "unsupported-coding",
    "unsupported-app", "mpf", "trailing-data", "orientation", "icc", "color-transform", "start", "runtime", "protocol",
    "deadline", "output",
]);

function exact(value: unknown, key: readonly string[]): boolean {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
    const own = Reflect.ownKeys(value);
    return own.length === key.length && key.every(name => {
        const property = Object.getOwnPropertyDescriptor(value, name);
        return property !== undefined && "value" in property;
    });
}

export function readExifPacketId(data: unknown): number | null {
    const id = ownExifValue(data, "id");
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}

function boundedBytes(bytes: unknown): bytes is ArrayBuffer {
    return bytes instanceof ArrayBuffer && bytes.byteLength > 0 && bytes.byteLength <= MAX_SOURCE_BYTES;
}

function fieldFamily(value: unknown): value is InspectionFamily {
    return typeof value === "string" && Object.hasOwn(EXIF_FIELD_LABEL, value);
}

function boundedText(value: unknown): value is string {
    if (typeof value !== "string" || value.length === 0 || value.length > 1024) return false;
    let points = 0;
    for (const point of value) {
        if (point && ++points > 512) return false;
    }
    return true;
}

function validField(value: unknown): value is MetadataField {
    if (!exact(value, ["family", "label", "value"])) return false;
    const family = ownExifValue(value, "family");
    const label = ownExifValue(value, "label");
    return fieldFamily(family) && typeof label === "string" &&
        (EXIF_FIELD_LABEL[family] as readonly string[]).includes(label) && boundedText(ownExifValue(value, "value"));
}

function checkedArray<T>(value: unknown, cap: number, valid: (item: unknown) => item is T): value is T[] {
    if (!Array.isArray(value) || value.length > cap || Reflect.ownKeys(value).length !== value.length + 1) return false;
    for (let index = 0; index < value.length; index++) {
        if (!valid(ownExifValue(value, String(index)))) return false;
    }
    return true;
}

function validInspection(value: unknown): value is ExifInspection {
    const booleans = ["hasValidatedIcc", "hasJfifThumbnail", "hasJfxxThumbnail", "hasComment"];
    if (!exact(value, ["width", "height", "orientation", "presentFamily", "fields", "status", ...booleans])) return false;
    const width = ownExifValue(value, "width");
    const height = ownExifValue(value, "height");
    const family = ownExifValue(value, "presentFamily");
    const fields = ownExifValue(value, "fields");
    const status = ownExifValue(value, "status");
    return typeof width === "number" && typeof height === "number" && width <= 65_535 && height <= 65_535 &&
        validateExifDimension(width, height).ok && isExifOrientation(ownExifValue(value, "orientation")) &&
        checkedArray(family, 4, fieldFamily) && new Set(family).size === family.length &&
        checkedArray(fields, 48, validField) && fields.every(field => family.includes(field.family)) &&
        (status === "read" || status === "partial" || status === "unreadable") &&
        booleans.every(key => typeof ownExifValue(value, key) === "boolean");
}

function validRetention(value: unknown): value is ExifRetention {
    if (!exact(value, ["orientation", "icc", "jfif", "adobeApp14"])) return false;
    const orientation = ownExifValue(value, "orientation");
    return (orientation === null || (isExifOrientation(orientation) && orientation !== 1)) &&
        ["icc", "jfif", "adobeApp14"].every(key => typeof ownExifValue(value, key) === "boolean");
}

export function readExifWorkerRequest(data: unknown): ExifWorkerRequest | null {
    if (!exact(data, ["id", "operation", "bytes"])) return null;
    const id = readExifPacketId(data);
    const operation = ownExifValue(data, "operation");
    const bytes = ownExifValue(data, "bytes");
    return id !== null && (operation === "inspect" || operation === "remove") && boundedBytes(bytes)
        ? { id, operation, bytes }
        : null;
}

export function readExifWorkerResponse(data: unknown): ExifWorkerResponse | null {
    const id = readExifPacketId(data);
    if (id === null) return null;
    const status = ownExifValue(data, "status");
    if (status === "inspected" && exact(data, ["id", "status", "inspection"])) {
        const inspection = ownExifValue(data, "inspection");
        return validInspection(inspection) ? { id, status, inspection } : null;
    }
    if (status === "removed" && exact(data, ["id", "status", "mime", "bytes", "retention"])) {
        const mime = ownExifValue(data, "mime");
        const bytes = ownExifValue(data, "bytes");
        const retention = ownExifValue(data, "retention");
        return mime === "image/jpeg" && boundedBytes(bytes) && validRetention(retention)
            ? { id, status, mime, bytes, retention }
            : null;
    }
    if (status === "failed" && exact(data, ["id", "status", "code"])) {
        const code = ownExifValue(data, "code") as ExifErrorCode;
        if (errorCode.has(code)) return { id, status, code };
    }
    return null;
}

/** Distinguish an invalid image payload from an unrelated packet envelope. */
export function invalidExifOutputPayload(data: unknown): boolean {
    return exact(data, ["id", "status", "mime", "bytes", "retention"]) &&
        ownExifValue(data, "status") === "removed" && validRetention(ownExifValue(data, "retention")) &&
        (ownExifValue(data, "mime") !== "image/jpeg" || !boundedBytes(ownExifValue(data, "bytes")));
}

import { parse } from "exifr";
import {
    admitExifJpeg, assembleExifOutput, hasExifGpsDirectory, normalizeExifInspection, planExifRemoval, verifyExifOutput,
    type ExifAdmission, type ExifInspection, type ExifParserPacket,
} from "./exifMetadata";
import { readExifPacketId, readExifWorkerRequest, type ExifWorkerResponse } from "./exifMetadata.workerType";

export async function inspectExifMetadata(bytes: Uint8Array, admission: ExifAdmission,
    parseMetadata: typeof parse): Promise<ExifInspection> {
    const kinds = new Set(admission.walk.token.flatMap(token => token.kind === "marker" ? [token.marker.classification] : []));
    const packet: ExifParserPacket[] = [];
    const families: ExifParserPacket["family"][] = [];
    if (kinds.has("exif")) families.push("tiff");
    if (kinds.has("xmp") || kinds.has("xmp-extension")) families.push("xmp");
    if (kinds.has("photoshop")) families.push("iptc");
    for (const family of families) {
        try {
            const value: unknown = await parseMetadata(bytes, {
                tiff: family === "tiff", exif: family === "tiff", gps: family === "tiff",
                xmp: family === "xmp", iptc: family === "iptc", ifd1: false, interop: false, makerNote: false,
                userComment: false, jfif: false, icc: false, ihdr: false, mergeOutput: false, multiSegment: true,
                translateKeys: true, translateValues: false, reviveValues: false, sanitize: true,
            });
            packet.push({ family, status: "parsed", value });
        } catch {
            packet.push({ family, status: "failed" });
        }
    }
    const inspection = normalizeExifInspection(admission, packet);
    if (inspection.presentFamily.includes("GPS (EXIF)") || !hasExifGpsDirectory(bytes, admission)) return inspection;
    // The pinned parser can silently omit a GPS directory whose offset is invalid.
    // The bounded IFD0 check reads only its tag ID and never follows that pointer.
    const presentFamily = [...inspection.presentFamily];
    presentFamily.splice(presentFamily.indexOf("EXIF") + 1, 0, "GPS (EXIF)");
    return { ...inspection, presentFamily, status: inspection.fields.length > 0 ? "partial" : "unreadable" };
}

export async function handleExifWorkerRequest(data: unknown, parseMetadata: typeof parse): Promise<ExifWorkerResponse | null> {
    const id = readExifPacketId(data);
    if (id === null) return null;
    try {
        const request = readExifWorkerRequest(data);
        if (!request) return { id, status: "failed", code: "protocol" };
        const bytes = new Uint8Array(request.bytes);
        const admission = admitExifJpeg(bytes);
        if (!admission.ok) return { id, status: "failed", code: admission.code };
        if (request.operation === "inspect") {
            const inspection = await inspectExifMetadata(bytes, admission.value, parseMetadata);
            return { id, status: "inspected", inspection };
        }
        const plan = planExifRemoval(bytes, admission.value);
        if (!plan.ok) return { id, status: "failed", code: plan.code };
        const output = assembleExifOutput(plan.value);
        if (!output.ok) return { id, status: "failed", code: output.code };
        const verified = verifyExifOutput(bytes, output.value);
        if (!verified.ok) return { id, status: "failed", code: "output" };
        return { id, status: "removed", mime: "image/jpeg", bytes: output.value.buffer, retention: verified.value };
    } catch {
        return { id, status: "failed", code: "runtime" };
    }
}

interface ExifWorkerScope {
    onmessage: ((event: MessageEvent<unknown>) => void) | null;
    postMessage(message: ExifWorkerResponse, transfer?: Transferable[]): void;
}

export function attachExifWorker(scope: ExifWorkerScope, parseMetadata: typeof parse = parse): void {
    let consumed = false;
    scope.onmessage = event => {
        if (consumed || readExifPacketId(event.data) === null) return;
        consumed = true;
        scope.onmessage = null;
        void handleExifWorkerRequest(event.data, parseMetadata).then(response => {
            if (!response) return;
            if (response.status === "removed") scope.postMessage(response, [response.bytes]);
            else scope.postMessage(response);
        });
    };
}

if (typeof self !== "undefined" && typeof document === "undefined" && typeof self.postMessage === "function") {
    attachExifWorker(self as unknown as ExifWorkerScope);
}

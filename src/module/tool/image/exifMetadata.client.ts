import { ImageFileError, readImageFileFormat } from "./imageFile.client";
import { validateImageFileSize } from "./imageFile";
import { detectExifJpeg, type ExifErrorCode, type ExifInspection, type ExifRetention } from "./exifMetadata";
import {
    invalidExifOutputPayload, readExifPacketId, readExifWorkerResponse, type ExifWorkerRequest,
} from "./exifMetadata.workerType";

const EXIF_DEADLINE_MS = 30_000;

export interface ExifClientOperation { cancel(): void; promise: Promise<ExifClientOutcome> }
export type ExifClientOutcome = { status: "inspected"; inspection: ExifInspection } |
    { status: "removed"; blob: Blob; retention: ExifRetention } |
    { status: "failed"; code: ExifErrorCode } | { status: "cancelled" };

interface ExifClientInput {
    readonly id: number;
    readonly operation: ExifWorkerRequest["operation"];
    readonly file: File;
}

function plausibleOutput(buffer: ArrayBuffer, originalSize: number): boolean {
    const bytes = new Uint8Array(buffer);
    return bytes.length >= 4 && bytes.length <= originalSize && detectExifJpeg(bytes).ok &&
        bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
}

export function startExifOperation({ id, operation, file }: ExifClientInput): ExifClientOperation {
    const started = performance.now();
    let reader: FileReader | null = null;
    let worker: Worker | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    let resolveOutcome!: (outcome: ExifClientOutcome) => void;
    const promise = new Promise<ExifClientOutcome>(resolve => { resolveOutcome = resolve; });
    const originalSize = file.size;

    function settle(outcome: ExifClientOutcome) {
        if (settled) return;
        settled = true;
        if (timer !== null) clearTimeout(timer);
        timer = null;
        if (worker) {
            worker.onmessage = null;
            worker.onerror = null;
            worker.onmessageerror = null;
            worker.terminate();
            worker = null;
        }
        if (reader) {
            reader.onload = null;
            reader.onerror = null;
            reader.onabort = null;
            if (reader.readyState === 1) reader.abort();
            reader = null;
        }
        resolveOutcome(outcome);
    }

    function fail(code: ExifErrorCode) {
        settle({ status: "failed", code });
    }

    function current(): boolean {
        if (settled) return false;
        if (performance.now() - started < EXIF_DEADLINE_MS) return true;
        fail("deadline");
        return false;
    }

    function launch(bytes: ArrayBuffer) {
        try {
            worker = new Worker(new URL("./exifMetadata.worker.ts", import.meta.url), { type: "module" });
        } catch {
            fail("start");
            return;
        }
        const executing = worker;
        executing.onmessage = event => {
            if (!current() || worker !== executing) return;
            const packetId = readExifPacketId(event.data);
            if (packetId !== null && packetId !== id) return;
            const response = readExifWorkerResponse(event.data);
            if (!response) {
                fail(packetId === id && operation === "remove" && invalidExifOutputPayload(event.data) ? "output" : "protocol");
                return;
            }
            if (response.status === "failed") {
                fail(response.code);
            } else if (operation === "inspect" && response.status === "inspected") {
                settle({ status: "inspected", inspection: response.inspection });
            } else if (operation === "remove" && response.status === "removed") {
                if (!plausibleOutput(response.bytes, originalSize)) {
                    fail("output");
                    return;
                }
                try {
                    const blob = new Blob([response.bytes], { type: "image/jpeg" });
                    if (current()) settle({ status: "removed", blob, retention: response.retention });
                } catch {
                    fail("output");
                }
            } else {
                fail("protocol");
            }
        };
        executing.onerror = event => {
            event.preventDefault();
            if (current() && worker === executing) fail("runtime");
        };
        executing.onmessageerror = () => {
            if (current() && worker === executing) fail("runtime");
        };
        try {
            if (current()) executing.postMessage({ id, operation, bytes } satisfies ExifWorkerRequest, [bytes]);
        } catch {
            fail("runtime");
        }
    }

    function fullRead() {
        try {
            const active = new FileReader();
            reader = active;
            active.onerror = active.onabort = () => { if (current() && reader === active) fail("read"); };
            active.onload = () => {
                if (!current() || reader !== active) return;
                const bytes = active.result;
                active.onload = null;
                active.onerror = null;
                active.onabort = null;
                reader = null;
                if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== originalSize) {
                    fail("read");
                    return;
                }
                launch(bytes);
            };
            active.readAsArrayBuffer(file);
        } catch {
            fail("read");
        }
    }

    if (!Number.isSafeInteger(id) || id <= 0 || (operation !== "inspect" && operation !== "remove")) {
        fail("protocol");
    } else if (validateImageFileSize(originalSize) !== null || !Number.isSafeInteger(originalSize)) {
        fail(originalSize > 0 ? "size" : "empty");
    } else {
        timer = setTimeout(() => fail("deadline"), EXIF_DEADLINE_MS);
        void readImageFileFormat(file).then(format => {
            if (!current()) return;
            if (format !== "jpeg") fail("not-jpeg");
            else fullRead();
        }, (error: unknown) => {
            if (current()) fail(error instanceof ImageFileError ? "not-jpeg" : "read");
        });
    }
    return { cancel: () => settle({ status: "cancelled" }), promise };
}

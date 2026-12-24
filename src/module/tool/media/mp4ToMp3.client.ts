import {
    checkMp4Lead, inspectMp3, MP4_DEADLINE_MS, normalizeMp3Progress, predictMp3Limit, selectFirstAudio, selectMp3Encoding,
    validateMp4Size, verifyMp3Duration, type Mp3Encoding, type Mp4FailureCode, type Mp4Result,
} from "./mp4ToMp3";
import { isMp4ProgressPacket, readMp4PacketId, readMp4WorkerResponse, type Mp4WorkerRequest } from "./mp4ToMp3.workerType";

interface Mp4Download { blob: Blob; encoding: Mp3Encoding }
export interface Mp4Operation { promise: Promise<Mp4Result<Mp4Download>>; cancel(): void }
export interface Mp4ClientInput {
    file: File;
    id: number;
    onProgress(fraction: number): void;
    onAdmitted?(): void;
}
export interface Mp4ClientEnvironment { reader(): FileReader; worker(): Worker; now(): number }

const browser: Mp4ClientEnvironment = {
    reader: () => new FileReader(),
    worker: () => new Worker(new URL("./mp4ToMp3.worker.ts", import.meta.url), { type: "module" }),
    now: () => performance.now(),
};

export function startMp4Operation(input: Mp4ClientInput, environment = browser): Mp4Operation {
    const deadline = environment.now() + MP4_DEADLINE_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let worker: Worker | undefined;
    let stopRead: (() => void) | undefined;
    let settled = false;
    let cancel: () => void = () => undefined;

    const promise = new Promise<Mp4Result<Mp4Download>>((resolve, reject) => {
        function dispose() {
            settled = true;
            clearTimeout(timer);
            stopRead?.();
            stopRead = undefined;
            if (worker) {
                worker.onmessage = worker.onerror = worker.onmessageerror = null;
                worker.terminate();
                worker = undefined;
            }
        }
        function finish(result: Mp4Result<Mp4Download>) {
            if (settled) return;
            dispose();
            resolve(result);
        }
        const fail = (code: Mp4FailureCode) => finish({ ok: false, code });
        function current() {
            if (settled) return false;
            if (environment.now() < deadline) return true;
            fail("timeout");
            return false;
        }
        function watchDeadline() {
            if (current()) timer = setTimeout(watchDeadline, Math.max(1, Math.ceil(deadline - environment.now())));
        }
        cancel = () => {
            if (!current()) return;
            dispose();
            reject(new DOMException("Conversion cancelled.", "AbortError"));
        };

        function read(blob: Blob): Promise<ArrayBuffer> {
            return new Promise((accept, refuse) => {
                const reader = environment.reader();
                function finishRead() {
                    reader.onload = reader.onerror = reader.onabort = null;
                    stopRead = undefined;
                }
                function failedRead() {
                    finishRead();
                    refuse(new Error("read-input"));
                }
                stopRead = () => {
                    failedRead();
                    if (reader.readyState === 1) reader.abort();
                };
                reader.onerror = reader.onabort = failedRead;
                reader.onload = () => {
                    const { result } = reader;
                    finishRead();
                    if (result instanceof ArrayBuffer && result.byteLength === blob.size) accept(result);
                    else refuse(new Error("read-input"));
                };
                try { reader.readAsArrayBuffer(blob); }
                catch { failedRead(); }
            });
        }

        async function start() {
            const valid = validateMp4Size(input.file.size);
            if (!valid.ok) return fail(valid.code);
            if (!Number.isSafeInteger(input.id) || input.id < 1) return fail("protocol");
            watchDeadline();
            if (!current()) return;
            const prefix = new Uint8Array(await read(input.file.slice(0, 32)));
            if (!current()) return;
            if (prefix.byteLength !== Math.min(32, valid.value)) return fail("read-input");
            const lead = checkMp4Lead(prefix, valid.value);
            if (!lead.ok) return fail(lead.code);
            const bytes = await read(input.file);
            if (!current()) return;
            if (bytes.byteLength !== valid.value) return fail("read-input");
            const audio = selectFirstAudio(new Uint8Array(bytes));
            if (!current()) return;
            if (!audio.ok) return fail(audio.code);
            const expectedEncoding = selectMp3Encoding(audio.value);
            if (predictMp3Limit(audio.value).ok) {
                try { input.onAdmitted?.(); } catch { /* Measurement cannot interrupt processing. */ }
            }
            try { worker = environment.worker(); }
            catch { return fail("engine-load"); }
            if (!current()) return;
            let progress: number | null = null;
            worker.onerror = () => { if (current()) fail("engine-load"); };
            worker.onmessageerror = () => { if (current()) fail("protocol"); };
            worker.onmessage = event => {
                if (!current()) return;
                const id = readMp4PacketId(event.data);
                if (id !== null && id !== input.id) return;
                const response = readMp4WorkerResponse(event.data);
                if (!response) {
                    if (id === input.id && isMp4ProgressPacket(event.data)) return;
                    return fail("protocol");
                }
                if (response.status === "progress") {
                    const next = normalizeMp3Progress(progress, response.fraction);
                    if (next !== null && next !== progress) {
                        progress = next;
                        input.onProgress(next);
                    }
                    return;
                }
                if (response.status === "error") return fail(response.code);
                if (response.encoding.channels !== expectedEncoding.channels) return fail("invalid-output");
                const proof = inspectMp3(new Uint8Array(response.output), expectedEncoding);
                if (!current()) return;
                if (!proof.ok || !verifyMp3Duration(proof.value, audio.value, response.proof).ok) return fail("invalid-output");
                try {
                    const blob = new Blob([response.output], { type: "audio/mpeg" });
                    if (current()) finish({ ok: true, value: { blob, encoding: expectedEncoding } });
                } catch { if (current()) fail("download-unavailable"); }
            };
            const request: Mp4WorkerRequest = { operation: "convert", id: input.id, input: bytes };
            try { worker.postMessage(request, [bytes]); }
            catch { if (current()) fail("protocol"); }
        }
        void start().catch(() => { if (current()) fail("read-input"); });
    });
    return { promise, cancel };
}

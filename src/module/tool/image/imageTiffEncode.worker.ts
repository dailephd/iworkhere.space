import { createTiffWriter, TiffDeflateUnavailableError, TiffOutputLimitError } from "./imageTiffEncode";
import { sameTiffEncodeIdentity, sameTiffEncodePage, validTiffEncodeRequest, type TiffEncodeIdentity,
    type TiffEncodeSequence, type TiffEncodeResponse } from "./imageTiffEncode.workerType";

interface Session {
    readonly identity: TiffEncodeIdentity;
    readonly sequence: TiffEncodeSequence;
    readonly writer: ReturnType<typeof createTiffWriter>;
    ordinal: number;
    busy: boolean;
}

let session: Session | undefined;
let started = false;
const send = (response: TiffEncodeResponse) => self.postMessage(response);

self.onmessage = async ({ data }: MessageEvent<unknown>) => {
    if (!validTiffEncodeRequest(data)) throw new Error("Invalid TIFF encode request");
    const { id, sourceId, revision } = data;
    const identity = { id, sourceId, revision };
    if (data.type === "start" && !started) {
        started = true;
        if (data.sequence.compression === 8 && (typeof CompressionStream !== "function" || typeof DecompressionStream !== "function")) {
            send({ ...identity, type: "failed", code: "runtime-unavailable" });
            return;
        }
        session = { identity, sequence: data.sequence, writer: createTiffWriter(data.sequence.pages, data.sequence.compression),
            ordinal: 0, busy: false };
        send({ ...identity, type: "ready" });
        return;
    }
    const active = session;
    if (!active || active.busy || data.type !== "page" || !sameTiffEncodeIdentity(active.identity, identity) ||
        !sameTiffEncodePage(active.sequence.pages[active.ordinal], data.page)) {
        session = undefined;
        send({ ...identity, type: "failed", code: "protocol-failed" });
        return;
    }
    active.busy = true;
    try {
        await active.writer.append(data.page, new Uint8ClampedArray(data.rgba), new AbortController().signal);
        if (active !== session) return;
        active.ordinal++;
        if (active.ordinal === active.sequence.pages.length) {
            session = undefined;
            const blob = active.writer.finish();
            send({ ...identity, type: "encoded", page: data.page, blob, byteLength: blob.size });
        } else {
            active.busy = false;
            send({ ...identity, type: "accepted", page: data.page });
        }
    } catch (error) {
        session = undefined;
        send({ ...identity, type: "failed", code: error instanceof TiffOutputLimitError ? "resource-limit"
            : error instanceof TiffDeflateUnavailableError ? "runtime-unavailable" : "encode-failed" });
    }
};

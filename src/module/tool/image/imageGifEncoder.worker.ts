import { GifOutputLimit, openGifEncoder } from "./imageGifEncoder";
import { isGifEncodeFrame, isGifEncodeIdentity, isGifEncodeStart, type GifEncodeIdentity, type GifEncodeResponse } from "./imageGifEncoder.workerType";
import type { EditableGifSequence } from "./imageAnimation";

interface ActiveEncode {
    identity: GifEncodeIdentity;
    sequence: EditableGifSequence;
    encoder: ReturnType<typeof openGifEncoder>;
    next: number;
    pending: boolean;
}

let active: ActiveEncode | undefined;
let started = false;

function respond(response: GifEncodeResponse, transfer: Transferable[] = []) {
    self.postMessage(response, { transfer });
}

self.addEventListener("message", async ({ data }: MessageEvent<unknown>) => {
    if (!isGifEncodeIdentity(data)) return;
    const { id, sourceId, revision } = data;
    const identity = { id, sourceId, revision };
    try {
        if (!started && isGifEncodeStart(data)) {
            started = true;
            active = { identity, sequence: data.sequence, encoder: openGifEncoder(data.sequence), next: 0, pending: false };
            respond({ ...identity, type: "ready" });
            return;
        }
        const run = active;
        if (!run || run.pending || !isGifEncodeFrame(data, run.identity, run.sequence, run.sequence.frames[run.next])) {
            active = undefined;
            respond({ ...identity, type: "failed", code: "protocol-failed" });
            return;
        }
        run.pending = true;
        await run.encoder.write(new Uint8Array(data.rgba));
        if (active !== run) return;
        const { ordinal, id: frameId } = data.frame;
        run.pending = false;
        if (++run.next < run.sequence.frames.length) respond({ ...identity, type: "accepted", ordinal, frameId });
        else {
            const { bytes, evidence } = run.encoder.finish();
            active = undefined;
            respond({ ...identity, type: "encoded", ordinal, frameId, bytes, evidence }, [bytes]);
        }
    } catch (error) {
        active = undefined;
        respond({ ...identity, type: "failed", code: error instanceof GifOutputLimit ? "resource-limit" : "encode-failed" });
    }
});

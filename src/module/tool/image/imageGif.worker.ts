import { animationLimit, frameId } from "./imageAnimation";
import { composeGif, GifFailure, gifInventory, inspectGif } from "./imageGif";
import { isGifRequest, sameGifIdentity, type GifIdentity, type GifResponse, type GifWorkerFailure } from "./imageGif.workerType";
import { readGifOutputFacts } from "./imageOutputVerification.client";

interface FrameRun {
    identity: GifIdentity;
    frames: ReturnType<typeof composeGif>;
    next: number;
    last: number;
    width: number;
    height: number;
}

let started = false;
let active: FrameRun | undefined;

function respond(message: GifResponse, transfer: Transferable[] = []) {
    self.postMessage(message, { transfer });
}

function sendFrame(run: FrameRun, requested = run.next) {
    while (run.next < requested) {
        run.frames.next();
        run.next++;
    }
    const frame = run.frames.next();
    if (frame.done || frame.value.ordinal !== run.next) {
        respond({ ...run.identity, type: "failed", code: "protocol-failed" });
        active = undefined;
        return;
    }
    const { ordinal, data } = frame.value;
    const rgba = data.buffer;
    respond({ ...run.identity, type: "frame", ordinal, frameId: frameId(ordinal), width: run.width, height: run.height, rgba }, [rgba]);
    if (ordinal === run.last) {
        run.frames.return();
        active = undefined;
    } else run.next++;
}

self.addEventListener("message", async (event: MessageEvent<unknown>) => {
    const request = event.data;
    if (!isGifRequest(request)) return;
    const { id, sourceId, operation } = request;
    const identity = { id, sourceId, operation };
    try {
        if (request.type === "next") {
            if (active && sameGifIdentity(identity, active.identity) && request.ordinal <= active.last &&
                (operation === "sequence" ? request.ordinal >= active.next : request.ordinal === active.next)) {
                sendFrame(active, request.ordinal);
                return;
            }
            respond({ ...identity, type: "failed", code: "protocol-failed" });
            return;
        }
        if (started) {
            respond({ ...identity, type: "failed", code: "protocol-failed" });
            return;
        }
        started = true;
        if (request.type === "verify") {
            const facts = await readGifOutputFacts(request.file, inspectGif, composeGif);
            respond({ ...identity, type: "verified", facts });
            return;
        }
        if (request.file.size === 0) {
            respond({ ...identity, type: "failed", code: "invalid-source" });
            return;
        }
        if (request.file.size > animationLimit.source) {
            respond({ ...identity, type: "failed", code: "resource-limit" });
            return;
        }
        const bytes = new Uint8Array(await request.file.arrayBuffer());
        const gif = inspectGif(bytes);
        if (operation === "inspect") {
            respond({ ...identity, type: "inventory", inventory: gifInventory(sourceId, gif) });
        } else if (request.last >= gif.frames.length) {
            respond({ ...identity, type: "failed", code: "protocol-failed" });
        } else {
            active = { identity, frames: composeGif(bytes, gif, request.first, request.last), next: request.first,
                last: request.last, width: gif.width, height: gif.height };
            sendFrame(active);
        }
    } catch (error) {
        active = undefined;
        if (operation === "verify") {
            respond({ ...identity, type: "failed", code: "verification-failed" });
            return;
        }
        const failure = error instanceof GifFailure ? error.code : undefined;
        const code: GifWorkerFailure = failure === "malformed" ? "invalid-source" : failure === "limit" ? "resource-limit" :
            failure === "unsupported" || failure === "static" ? "unsupported-representation" : "decode-failed";
        respond({ ...identity, type: "failed", code, ...(failure === "static" && { reason: "static" }) });
    }
});

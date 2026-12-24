import tracer from "imagetracerjs";
import { readSvgTraceRequest, SVG_TRACE_MAX_BYTES, type SvgTraceReply } from "./imageSvgTrace.workerType";

self.addEventListener("message", (event: MessageEvent<unknown>) => {
    const request = readSvgTraceRequest(event.data);
    if (!request) return;
    const { id, width, height, rgba, options } = request;
    const detail = { high: 0.5, balanced: 1, low: 2 }[options.detail];
    const pathomit = { off: 0, low: 8, high: 20 }[options.noise];
    const blurradius = { off: 0, low: 2, high: 5 }[options.smoothing];
    let reply: SvgTraceReply;
    try {
        const pixels = new ImageData(new Uint8ClampedArray(rgba.buffer as ArrayBuffer, rgba.byteOffset, rgba.length), width, height);
        // v1.2.6 always adds this root description, even with path descriptions disabled.
        const svg = tracer.imagedataToSVG(pixels, {
            ltres: detail, qtres: detail, pathomit, blurradius, blurdelta: 20,
            colorsampling: 2, numberofcolors: options.colors, mincolorratio: 0, colorquantcycles: 3,
            rightangleenhance: true, layering: 0, scale: 1, roundcoords: 2, viewbox: true, desc: false,
            strokewidth: 0, linefilter: false, lcpr: 0, qcpr: 0, corsenabled: false,
        }).replace(' desc="Created with imagetracer.js version 1.2.6"', "");
        reply = svg.length > SVG_TRACE_MAX_BYTES ? { id, kind: "failed", code: "resource-limit" } : { id, kind: "traced", svg };
    } catch (error) {
        reply = { id, kind: "failed", code: error instanceof RangeError ? "resource-limit" : "encode-failed" };
    }
    self.postMessage(reply);
});

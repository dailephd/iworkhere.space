import { expect, it } from "vitest";
import { readMp4PacketId, readMp4WorkerRequest, readMp4WorkerResponse } from "./mp4ToMp3.workerType";

const request = { id: 2, operation: "convert", input: new ArrayBuffer(16) };
const success = {
    id: 2, status: "success", output: new ArrayBuffer(626), encoding: { channels: 2, hz: 44100, kbps: 192 },
    proof: { ticks: BigInt(5000), timeScale: BigInt(1000), encodedSamples: BigInt(220500) },
};

it("D-T12-08 D-T12-09 accepts exact own-fields and hands through ordinary byte ownership", () => {
    expect(readMp4WorkerRequest(request)).toEqual(request);
    expect(readMp4WorkerRequest(request)?.input).toBe(request.input);
    expect(readMp4WorkerResponse(success)).toEqual(success);
    expect(readMp4WorkerResponse({ id: 2, status: "progress", fraction: 0 })).toEqual({ id: 2, status: "progress", fraction: 0 });
    expect(readMp4WorkerResponse({ id: 2, status: "error", code: "engine-run" })).toEqual({ id: 2, status: "error", code: "engine-run" });
});

it.each([
    null, [], { ...request, id: "2" }, { ...request, id: -2 }, { ...request, id: 1.5 },
    { ...request, id: 2 ** 53 }, { ...request, operation: "probe" }, { ...request, input: null },
    { ...request, input: new SharedArrayBuffer(16) }, { ...request, input: new ArrayBuffer(0) },
    { ...request, input: new ArrayBuffer(26_214_401) }, { ...request, file: "name.mp4" },
    Object.create(request), Object.defineProperty({ ...request }, "id", { get: () => { throw new Error("getter"); } }),
])("D-T12-09 rejects input packet partition %#", value => {
    expect(readMp4WorkerRequest(value)).toBeNull();
});

it.each([
    null, { id: NaN, status: "error", code: "engine-run" }, { id: 2, status: "unknown" },
    { id: 2, status: "error", code: "engine-run", detail: "private" },
    { id: 2, status: "error", code: "diagnostic text" }, { id: 2, status: "progress", fraction: Infinity },
    { id: 2, status: "progress", fraction: 1 }, { id: 2, status: "progress", fraction: -0.5 },
    { ...success, output: null }, { ...success, output: new SharedArrayBuffer(626) },
    { ...success, output: new ArrayBuffer(33_554_433) }, { ...success, output: new ArrayBuffer(0) },
    { ...success, encoding: { ...success.encoding, channels: 6 } },
    { ...success, encoding: { ...success.encoding, hz: 48000 } },
    { ...success, encoding: { ...success.encoding, kbps: 160 } },
    { ...success, proof: { ...success.proof, ticks: 5000 } },
    { ...success, proof: { ...success.proof, encodedSamples: BigInt(0) } },
    { ...success, proof: { ...success.proof, timeScale: BigInt(0) } },
    { ...success, proof: { ...success.proof, ticks: BigInt(1200001) } },
    { ...success, proof: { ...success.proof, raw: "diagnostic" } },
    { ...success, download: true },
])("D-T12-09 D-T12-11 rejects response packet partition %#", value => {
    expect(readMp4WorkerResponse(value)).toBeNull();
});

it("D-T10-07 D-T12-10 separates valid foreign identity from malformed payload", () => {
    const foreign = { id: 35, status: "unknown", diagnostic: "private" };
    expect(readMp4PacketId(foreign)).toBe(35);
    expect(readMp4WorkerResponse(foreign)).toBeNull();
    expect(readMp4PacketId(Object.create(foreign))).toBeNull();
});

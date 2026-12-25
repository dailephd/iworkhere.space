// src/module/tool/image/imageFile.ts
function detectImageFileFormat(bytes) {
  if (bytes.length >= 2 && bytes[0] === 255 && bytes[1] === 216) return "jpeg";
  const png = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length >= png.length && png.every((byte, index) => bytes[index] === byte)) return "png";
  if (bytes.length >= 12 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80) return "webp";
  return null;
}

// src/module/tool/image/backgroundRemoval.ts
var BACKGROUND_REMOVAL_ENVELOPE = Object.freeze({
  maxSourceBytes: 26214400,
  maxPixels: 12e6,
  maxSide: 8192,
  maxOutputBytes: 52428800,
  deadlineMs: 12e4
});
var BACKGROUND_REMOVAL_MASK_POLICY = Object.freeze({
  minimumRange: 1e-6,
  minimumRawMaximum: 0.5
});
var BACKGROUND_REMOVAL_DECODE_OPTIONS = {
  premultiplyAlpha: "none",
  colorSpaceConversion: "none"
};
var MODEL_SIDE = 320;
var MAX_IDAT_BYTES = 1048576;
var MODEL_PIXELS = MODEL_SIDE * MODEL_SIDE;
var PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
var PNG_IHDR = new Uint8Array([8, 6, 0, 0, 0]);
var PNG_FIXED_BYTES = 8 + 25 + 12;
function validateBackgroundRemovalSource(dimension, rgbaByteLength, envelope) {
  const { width, height } = dimension;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > envelope.maxSide || height > envelope.maxSide || width > Math.floor(envelope.maxPixels / height)) {
    return { kind: "failure", code: "dimension" };
  }
  if (rgbaByteLength !== null && rgbaByteLength !== width * height * 4) {
    return { kind: "failure", code: "source-alpha" };
  }
  return { kind: "source", dimension };
}
function sameBackgroundRemovalDimension(a, b) {
  return a.width === b.width && a.height === b.height;
}
function ascii(bytes, at, text) {
  if (at < 0 || text.length > bytes.length - at) return false;
  for (let i = 0; i < text.length; i++) if (bytes[at + i] !== text.charCodeAt(i)) return false;
  return true;
}
var CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let c = index;
  for (let bit = 0; bit < 8; bit++) c = c >>> 1 ^ (c & 1 ? 3988292384 : 0);
  return c;
});
function crc32(...parts) {
  let crc = 4294967295;
  for (const part of parts) for (const byte of part) crc = CRC_TABLE[(crc ^ byte) & 255] ^ crc >>> 8;
  return (crc ^ 4294967295) >>> 0;
}
function readExifOrientation(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.byteLength < 8) return null;
  const little = data.getUint16(0) === 18761;
  if (!little && data.getUint16(0) !== 19789 || data.getUint16(2, little) !== 42) return null;
  const start = data.getUint32(4, little);
  if (start < 8 || start > data.byteLength - 2) return null;
  const count = data.getUint16(start, little);
  if (count > Math.floor((data.byteLength - start - 2) / 12)) return null;
  let orientation;
  for (let i = 0; i < count; i++) {
    const at = start + 2 + i * 12;
    if (data.getUint16(at, little) !== 274) continue;
    if (orientation !== void 0 || data.getUint16(at + 2, little) !== 3 || data.getUint32(at + 4, little) !== 1) return null;
    orientation = data.getUint16(at + 8, little);
    if (orientation < 1 || orientation > 8) return null;
  }
  return orientation ?? 1;
}
function readJpegDimension(bytes, data) {
  const sof = [192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207];
  let dimension;
  let orientation;
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at++] !== 255) return null;
    while (bytes[at] === 255) at++;
    const marker = bytes[at++];
    if (!marker || marker === 216 || marker === 217 || marker >= 208 && marker <= 215) return null;
    if (marker === 1) continue;
    if (at > bytes.length - 2) return null;
    const length = data.getUint16(at);
    if (length < 2 || length > bytes.length - at) return null;
    const start = at + 2;
    if (marker === 218) {
      if (!dimension || length < 6) return null;
      return (orientation ?? 1) >= 5 ? { width: dimension.height, height: dimension.width } : dimension;
    }
    if (sof.includes(marker)) {
      if (dimension || length < 8 || bytes[start + 5] < 1 || length !== 8 + 3 * bytes[start + 5]) return null;
      dimension = { width: data.getUint16(start + 3), height: data.getUint16(start + 1) };
    }
    if (marker === 225 && length >= 8 && ascii(bytes, start, "Exif\0\0")) {
      if (orientation !== void 0) return null;
      const parsed = readExifOrientation(bytes.subarray(start + 6, at + length));
      if (parsed === null) return null;
      orientation = parsed;
    }
    at += length;
  }
  return null;
}
function readPngDimension(bytes, data) {
  if (bytes.length < 45 || data.getUint32(8) !== 13 || !ascii(bytes, 12, "IHDR") || crc32(bytes.subarray(12, 29)) !== data.getUint32(29)) return null;
  const depth = bytes[24];
  const color = bytes[25];
  const legalDepths = {
    0: [1, 2, 4, 8, 16],
    2: [8, 16],
    3: [1, 2, 4, 8],
    4: [8, 16],
    6: [8, 16]
  };
  if (!legalDepths[color]?.includes(depth) || bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] > 1) return null;
  let sawImageData = false;
  for (let at = 33; at <= bytes.length - 12; ) {
    const size = data.getUint32(at);
    const type = at + 4;
    if (size > bytes.length - at - 12 || ascii(bytes, type, "IHDR") || ascii(bytes, type, "acTL") || ascii(bytes, type, "fcTL") || ascii(bytes, type, "fdAT")) return null;
    if (ascii(bytes, type, "IDAT") && size > 0) sawImageData = true;
    if (ascii(bytes, type, "IEND")) {
      return size === 0 && sawImageData && at + 12 === bytes.length && data.getUint32(at + 8) === 2923585666 ? { width: data.getUint32(16), height: data.getUint32(20) } : null;
    }
    at += 12 + size;
  }
  return null;
}
function readWebpDimension(bytes, data) {
  if (data.getUint32(4, true) !== bytes.length - 8) return null;
  let extended;
  let primary;
  let at = 12;
  for (; at <= bytes.length - 8; ) {
    const size = data.getUint32(at + 4, true);
    const start = at + 8;
    if (size + size % 2 > bytes.length - start || size % 2 && bytes[start + size] !== 0) return null;
    if (ascii(bytes, at, "ANIM") || ascii(bytes, at, "ANMF")) return null;
    if (ascii(bytes, at, "VP8X")) {
      if (at !== 12 || size !== 10 || bytes[start] & 195 || bytes[start + 1] || bytes[start + 2] || bytes[start + 3]) return null;
      extended = {
        width: 1 + data.getUint16(start + 4, true) + bytes[start + 6] * 65536,
        height: 1 + data.getUint16(start + 7, true) + bytes[start + 9] * 65536
      };
    } else if (ascii(bytes, at, "VP8L")) {
      if (primary || size < 5 || bytes[start] !== 47) return null;
      const packed = data.getUint32(start + 1, true);
      if (packed >>> 29) return null;
      primary = { width: 1 + (packed & 16383), height: 1 + (packed >>> 14 & 16383) };
    } else if (ascii(bytes, at, "VP8 ")) {
      if (primary || size < 10 || bytes[start] & 1 || bytes[start + 3] !== 157 || bytes[start + 4] !== 1 || bytes[start + 5] !== 42) return null;
      primary = { width: data.getUint16(start + 6, true) & 16383, height: data.getUint16(start + 8, true) & 16383 };
    }
    at = start + size + size % 2;
  }
  if (at !== bytes.length || !primary || extended && !sameBackgroundRemovalDimension(extended, primary)) return null;
  return primary;
}
async function readBackgroundRemovalHeader(source, envelope, signal, sniff) {
  if (source.size < 1) return { kind: "failure", code: "empty" };
  if (source.size > envelope.maxSourceBytes) return { kind: "failure", code: "source-limit" };
  try {
    signal.throwIfAborted();
    const format = sniff && source instanceof File ? await sniff(source) : detectImageFileFormat(new Uint8Array(await source.slice(0, 12).arrayBuffer()));
    signal.throwIfAborted();
    if (!format) return { kind: "failure", code: "format" };
    const bytes = new Uint8Array(await source.arrayBuffer());
    signal.throwIfAborted();
    if (detectImageFileFormat(bytes) !== format) return { kind: "failure", code: "format" };
    const data = new DataView(bytes.buffer);
    const dimension = format === "jpeg" ? readJpegDimension(bytes, data) : format === "png" ? readPngDimension(bytes, data) : readWebpDimension(bytes, data);
    if (!dimension) return { kind: "failure", code: "format" };
    if (validateBackgroundRemovalSource(dimension, null, envelope).kind === "failure") return { kind: "failure", code: "dimension" };
    return { kind: "header", format, dimension };
  } catch {
    return { kind: "failure", code: "format" };
  }
}
function makeU2netpTensor(rgba320) {
  if (!(rgba320 instanceof Uint8ClampedArray) || rgba320.length !== 4 * MODEL_PIXELS) return { kind: "failure", code: "source-alpha" };
  let max = 0;
  for (let i = 0; i < rgba320.length; i += 4) max = Math.max(max, rgba320[i], rgba320[i + 1], rgba320[i + 2]);
  const denominator = Math.max(max, 1e-6);
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  const data = new Float32Array(3 * MODEL_PIXELS);
  for (let channel = 0; channel < 3; channel++) {
    for (let pixel = 0; pixel < MODEL_PIXELS; pixel++) {
      data[channel * MODEL_PIXELS + pixel] = (rgba320[pixel * 4 + channel] / denominator - mean[channel]) / std[channel];
    }
  }
  return { kind: "tensor", data };
}
function validProbability(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}
function readU2netpMask(value, policy) {
  const tensor = value;
  const dims = tensor?.dims;
  if (!tensor || tensor.type !== "float32" || !Array.isArray(dims) || dims.length !== 4 || ![1, 1, MODEL_SIDE, MODEL_SIDE].every((n, index) => n === dims[index]) || !(tensor.data instanceof Float32Array) || tensor.data.length !== MODEL_PIXELS || !validBackgroundRemovalMaskPolicy(policy)) {
    return { kind: "failure", code: "mask-invalid" };
  }
  let min = Infinity;
  let max = -Infinity;
  for (const sample of tensor.data) {
    if (!validProbability(sample)) return { kind: "failure", code: "mask-invalid" };
    min = Math.min(min, sample);
    max = Math.max(max, sample);
  }
  const range = max - min;
  if (max < policy.minimumRawMaximum || range <= policy.minimumRange) return { kind: "no-object" };
  const data = Float32Array.from(tensor.data, (sample) => (sample - min) / range);
  return { kind: "mask", mask: { width: MODEL_SIDE, height: MODEL_SIDE, data } };
}
function validBackgroundRemovalMaskPolicy(policy) {
  return !!policy && validProbability(policy.minimumRange) && validProbability(policy.minimumRawMaximum);
}
function samplePosition(index, origin, destination) {
  return Math.min(origin - 1, Math.max(0, (index + 0.5) * origin / destination - 0.5));
}
function prepareComposition(rgba, dimension, mask, envelope) {
  const failure = { kind: "failure", code: "source-alpha" };
  if (!(rgba instanceof Uint8ClampedArray)) return failure;
  const source = validateBackgroundRemovalSource(dimension, rgba.length, envelope);
  if (source.kind === "failure") return source;
  const interpolate = prepareMaskInterpolation(dimension, mask);
  if (!interpolate) return { kind: "failure", code: "mask-invalid" };
  return {
    kind: "composition",
    applyRow(y) {
      interpolate(y, (x, opacity) => {
        const i = (y * dimension.width + x) * 4 + 3;
        rgba[i] = Math.round(rgba[i] * opacity);
      });
    }
  };
}
function prepareMaskInterpolation(dimension, mask) {
  if (!Number.isSafeInteger(mask.width) || !Number.isSafeInteger(mask.height) || mask.width < 1 || mask.height < 1 || mask.width > MODEL_SIDE || mask.height > MODEL_SIDE || !(mask.data instanceof Float32Array) || mask.data.length !== mask.width * mask.height || !mask.data.every(validProbability)) {
    return null;
  }
  const { width, height } = dimension;
  const left = new Uint16Array(width);
  const right = new Uint16Array(width);
  const fraction = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const sample = samplePosition(x, mask.width, width);
    left[x] = Math.floor(sample);
    right[x] = Math.min(left[x] + 1, mask.width - 1);
    fraction[x] = sample - left[x];
  }
  return (y, setOpacity) => {
    const sample = samplePosition(y, mask.height, height);
    const top = Math.floor(sample) * mask.width;
    const bottom = Math.min(Math.floor(sample) + 1, mask.height - 1) * mask.width;
    const fractionY = sample - Math.floor(sample);
    for (let x = 0; x < width; x++) {
      const a = mask.data[top + left[x]];
      const b = mask.data[bottom + left[x]];
      const upper = a + (mask.data[top + right[x]] - a) * fraction[x];
      const lower = b + (mask.data[bottom + right[x]] - b) * fraction[x];
      const opacity = Math.min(1, Math.max(0, upper + (lower - upper) * fractionY));
      setOpacity(x, opacity);
    }
  };
}
async function quantizeBackgroundRemovalMask(mask, dimension, envelope, signal) {
  signal.throwIfAborted();
  const validated = validateBackgroundRemovalSource(dimension, null, envelope);
  if (validated.kind === "failure") return validated;
  const interpolate = prepareMaskInterpolation(dimension, mask);
  if (!interpolate) return { kind: "failure", code: "mask-invalid" };
  const output = new Uint8Array(dimension.width * dimension.height);
  for (let y = 0; y < dimension.height; y++) {
    if (y % 128 === 0) {
      if (y !== 0) await yieldBackgroundRemovalTask();
      signal.throwIfAborted();
    }
    interpolate(y, (x, opacity) => {
      output[y * dimension.width + x] = Math.round(255 * opacity);
    });
  }
  return { kind: "quantized", mask: output };
}
async function composeBackgroundRemovalAlphaInWorker(rgba, dimension, mask, envelope, signal) {
  const ready = prepareComposition(rgba, dimension, mask, envelope);
  if (ready.kind === "failure") return ready;
  for (let y = 0; y < dimension.height; y++) {
    if (y % 128 === 0) {
      if (y !== 0) await yieldBackgroundRemovalTask();
      signal.throwIfAborted();
    }
    ready.applyRow(y);
  }
  return { kind: "source", dimension };
}
function yieldBackgroundRemovalTask() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
function pngChunk(type, input) {
  const chunk = new Uint8Array(12 + input.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, input.length);
  for (let i = 0; i < 4; i++) chunk[i + 4] = type.charCodeAt(i);
  chunk.set(input, 8);
  view.setUint32(8 + input.length, crc32(chunk.subarray(4, 8), input));
  return chunk;
}
function pngHeader({ width, height }) {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  data.set(PNG_IHDR, 8);
  return data;
}
async function encodeBackgroundRemovalPng(rgba, dimension, envelope, makeDeflate, signal) {
  if (!(rgba instanceof Uint8ClampedArray) || validateBackgroundRemovalSource(dimension, rgba.length, envelope).kind === "failure" || signal.aborted) return { kind: "failure", code: "encode" };
  if (envelope.maxOutputBytes < PNG_FIXED_BYTES + 13) return { kind: "failure", code: "output-limit" };
  let reader;
  let writer;
  let status = "encode";
  let stopping;
  function stop() {
    stopping ??= Promise.allSettled([reader?.cancel(), writer?.abort()]);
    return stopping;
  }
  try {
    const deflate = makeDeflate();
    reader = deflate.readable.getReader();
    writer = deflate.writable.getWriter();
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) throw new Error();
    const output = [PNG_SIGNATURE, pngChunk("IHDR", pngHeader(dimension))];
    const { width, height } = dimension;
    const scanline = width * 4 + 1;
    const batchRows = Math.max(1, Math.floor(4194304 / scanline));
    const readDeflate = async (stream) => {
      let collected = 0;
      const chunk = new Uint8Array(MAX_IDAT_BYTES);
      while (true) {
        const packet2 = await stream.read();
        signal.throwIfAborted();
        if (packet2.done) break;
        const nextSize = collected + packet2.value.byteLength;
        if (PNG_FIXED_BYTES + nextSize + 12 * Math.ceil(nextSize / MAX_IDAT_BYTES) > envelope.maxOutputBytes) {
          status = "output-limit";
          throw new Error();
        }
        for (let at = 0; at < packet2.value.length; ) {
          const offset = collected % MAX_IDAT_BYTES;
          const count = Math.min(packet2.value.length - at, MAX_IDAT_BYTES - offset);
          chunk.set(packet2.value.subarray(at, at + count), offset);
          at += count;
          collected += count;
          if (collected % MAX_IDAT_BYTES === 0) output.push(pngChunk("IDAT", chunk));
        }
      }
      if (!collected) throw new Error();
      if (collected % MAX_IDAT_BYTES) output.push(pngChunk("IDAT", chunk.subarray(0, collected % MAX_IDAT_BYTES)));
    };
    const writeDeflate = async (stream) => {
      for (let y = 0; y < height; y += batchRows) {
        signal.throwIfAborted();
        const rows = Math.min(batchRows, height - y);
        const bytes = new Uint8Array(rows * scanline);
        for (let row = 0; row < rows; row++) {
          const start = (y + row) * width * 4;
          bytes.set(rgba.subarray(start, start + width * 4), row * scanline + 1);
        }
        await stream.write(bytes);
      }
      signal.throwIfAborted();
      await stream.close();
    };
    const sides = [readDeflate(reader), writeDeflate(writer)];
    try {
      await Promise.all(sides);
    } catch {
      await Promise.allSettled([stop(), ...sides]);
      return { kind: "failure", code: status };
    }
    signal.throwIfAborted();
    output.push(pngChunk("IEND", new Uint8Array(0)));
    return { kind: "png", blob: new Blob(output, { type: "image/png" }) };
  } catch {
    await stop();
    return { kind: "failure", code: status };
  } finally {
    signal.removeEventListener("abort", stop);
    reader?.releaseLock();
    writer?.releaseLock();
  }
}
async function verifyBackgroundRemovalPng(blob, dimension, envelope, signal) {
  const fail = { kind: "failure", code: "output-invalid" };
  if (blob.type !== "image/png" || blob.size < PNG_FIXED_BYTES + 13 || blob.size > envelope.maxOutputBytes || validateBackgroundRemovalSource(dimension, null, envelope).kind === "failure") return fail;
  try {
    const read = async (at, length) => {
      signal.throwIfAborted();
      const bytes = new Uint8Array(await blob.slice(at, at + length).arrayBuffer());
      signal.throwIfAborted();
      return bytes;
    };
    const signature = await read(0, 8);
    if (signature.length !== 8 || !PNG_SIGNATURE.every((byte, index) => signature[index] === byte)) return fail;
    let seenIdat = false;
    for (let at = 8; at <= blob.size - 12; ) {
      const prefix = await read(at, 8);
      const length = new DataView(prefix.buffer).getUint32(0);
      const first = at === 8;
      const last = ascii(prefix, 4, "IEND");
      if (length > blob.size - at - 12 || (first ? !ascii(prefix, 4, "IHDR") || length !== 13 : last ? !seenIdat || length !== 0 || at + 12 !== blob.size : !ascii(prefix, 4, "IDAT") || length < 1 || length > MAX_IDAT_BYTES)) return fail;
      const payload = await read(at + 8, length + 4);
      const raw = payload.subarray(0, length);
      if (crc32(prefix.subarray(4), raw) !== new DataView(payload.buffer).getUint32(length)) return fail;
      if (first && !pngHeader(dimension).every((byte, index) => raw[index] === byte)) return fail;
      if (last) return { kind: "png", blob };
      if (!first) seenIdat = true;
      at += length + 12;
    }
  } catch {
    return fail;
  }
  return fail;
}

// src/module/tool/image/backgroundRemoval.workerType.ts
function validBackgroundRemovalSourceId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}
function readBackgroundRemovalEditableRequest(value) {
  try {
    const input = packet(value);
    const id = readBackgroundRemovalPacketId(input);
    if (!input || id === null || input.type !== "run-editable" || !exact(input, ["id", "type", "source", "sourceId"]) || !(input.source instanceof File) || input.source.size < 1 || !validBackgroundRemovalSourceId(input.sourceId)) return null;
    return { id, type: "run-editable", source: input.source, sourceId: input.sourceId };
  } catch {
    return null;
  }
}
function packet(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).some((key) => typeof key !== "string" || !descriptors[key].enumerable || !("value" in descriptors[key]))) return null;
  return value;
}
function exact(value, keys) {
  return Reflect.ownKeys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
function readBackgroundRemovalPacketId(value) {
  try {
    if (typeof value !== "object" || value === null || !Object.hasOwn(value, "id")) return null;
    const descriptor = Object.getOwnPropertyDescriptor(value, "id");
    const id = descriptor?.value;
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}
function readBackgroundRemovalWorkerRequest(value) {
  try {
    const input = packet(value);
    const id = readBackgroundRemovalPacketId(input);
    if (!input || id === null) return null;
    if (input.type === "cancel" && exact(input, ["id", "type"])) return { id, type: "cancel" };
    if (input.type === "run" && exact(input, ["id", "type", "source"]) && typeof File !== "undefined" && input.source instanceof File) return { id, type: "run", source: input.source };
    return null;
  } catch {
    return null;
  }
}

// src/module/tool/image/backgroundRemoval.worker.ts
var ORT_VERSION = "1.31.1";
var ORT_BASE = "/vendor/npm/onnxruntime-web@1.31.1/dist/";
var MODEL_PATH = "/vendor/assets/u2netp/rembg-v0.0.0/u2netp.onnx";
var MODEL_BYTES = 4574861;
var MODEL_SHA256 = "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8";
var INPUT_NAME = "input.1";
var OUTPUT_NAME = "1959";
var INPUT_SHAPE = [1, 3, MODEL_SIDE, MODEL_SIDE];
var OUTPUT_SHAPE = [1, 1, MODEL_SIDE, MODEL_SIDE];
var BackgroundRemovalWorkerFault = class extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
};
async function trustedSha256(bytes) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (byte) => byte.toString(16).padStart(2, "0")
  ).join("");
}
async function fetchBackgroundRemovalModel(url, signal, dependencies) {
  let response;
  try {
    response = await dependencies.fetchAsset(url, { method: "GET", mode: "same-origin", redirect: "error", signal });
  } catch {
    throw new BackgroundRemovalWorkerFault("model-fetch");
  }
  if (!response.ok || response.redirected || !response.body) {
    await response.body?.cancel().catch(() => void 0);
    throw new BackgroundRemovalWorkerFault("model-fetch");
  }
  const declared = response.headers.get("content-length");
  if (declared !== null && declared !== String(MODEL_BYTES)) {
    await response.body.cancel().catch(() => void 0);
    throw new BackgroundRemovalWorkerFault("model-integrity");
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(MODEL_BYTES);
  let count = 0;
  const stop = () => {
    void reader.cancel().catch(() => void 0);
  };
  signal.addEventListener("abort", stop, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const next = await reader.read();
      signal.throwIfAborted();
      if (next.done) break;
      if (next.value.byteLength > MODEL_BYTES - count) throw new BackgroundRemovalWorkerFault("model-integrity");
      bytes.set(next.value, count);
      count += next.value.byteLength;
    }
  } catch (error) {
    await reader.cancel().catch(() => void 0);
    if (error instanceof BackgroundRemovalWorkerFault) throw error;
    throw new BackgroundRemovalWorkerFault("model-fetch");
  } finally {
    signal.removeEventListener("abort", stop);
    reader.releaseLock();
  }
  if (count !== MODEL_BYTES || await dependencies.sha256(bytes) !== MODEL_SHA256) {
    throw new BackgroundRemovalWorkerFault("model-integrity");
  }
  return bytes;
}
function hasMetadata(items, name, shape) {
  const expected = items.find((item) => item.name === name);
  return expected?.isTensor === true && expected.type === "float32" && expected.shape.length === shape.length && shape.every((number, index) => expected.shape[index] === number);
}
async function loadAdmittedBackgroundRemovalEngine(origin, dependencies = {
  importOrt: async (url) => await import(
    /* webpackIgnore: true */
    /* turbopackIgnore: true */
    url
  ),
  fetchAsset: (...args) => fetch(...args),
  sha256: trustedSha256
}) {
  if (!/^https?:$/.test(new URL(origin).protocol) || new URL(origin).origin !== origin) {
    throw new BackgroundRemovalWorkerFault("unsupported-runtime");
  }
  const absolute = (path) => new URL(path, origin).href;
  let ort;
  try {
    ort = await dependencies.importOrt(absolute(ORT_BASE + "ort.wasm.min.mjs"));
  } catch {
    throw new BackgroundRemovalWorkerFault("runtime-load");
  }
  if (ort.env?.versions?.web !== ORT_VERSION) throw new BackgroundRemovalWorkerFault("model-interface");
  try {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = {
      mjs: absolute(ORT_BASE + "ort-wasm-simd-threaded.mjs"),
      wasm: absolute(ORT_BASE + "ort-wasm-simd-threaded.wasm")
    };
    ort.env.logLevel = "warning";
  } catch {
    throw new BackgroundRemovalWorkerFault("runtime-load");
  }
  return {
    async createSession(signal) {
      const model = await fetchBackgroundRemovalModel(absolute(MODEL_PATH), signal, dependencies);
      signal.throwIfAborted();
      const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
      try {
        if (session.inputNames.length !== 1 || session.inputNames[0] !== INPUT_NAME || session.outputNames[0] !== OUTPUT_NAME || !hasMetadata(session.inputMetadata, INPUT_NAME, INPUT_SHAPE) || !hasMetadata(session.outputMetadata, OUTPUT_NAME, OUTPUT_SHAPE)) {
          throw new Error();
        }
      } catch {
        try {
          await session.release();
        } catch {
          throw new BackgroundRemovalWorkerFault("cleanup");
        }
        throw new BackgroundRemovalWorkerFault("model-interface");
      }
      return {
        release: () => session.release(),
        async infer(input, signal2) {
          signal2.throwIfAborted();
          const tensor = new ort.Tensor("float32", input, INPUT_SHAPE.slice());
          let primary;
          let outputsClean = false;
          try {
            const returned = await session.run({ [INPUT_NAME]: tensor }, [OUTPUT_NAME]);
            primary = Object.hasOwn(returned, OUTPUT_NAME) ? returned[OUTPUT_NAME] : void 0;
            let cleanupFailed = false;
            for (const other of new Set(Object.values(returned))) {
              if (other === primary || other === tensor) continue;
              try {
                other.dispose();
              } catch {
                cleanupFailed = true;
              }
            }
            if (cleanupFailed) throw new BackgroundRemovalWorkerFault("cleanup");
            outputsClean = true;
          } finally {
            let cleanupFailed = false;
            try {
              tensor.dispose();
            } catch {
              cleanupFailed = true;
            }
            if (primary && primary !== tensor && (!outputsClean || cleanupFailed || signal2.aborted)) {
              try {
                primary.dispose();
              } catch {
                cleanupFailed = true;
              }
            }
            if (cleanupFailed) throw new BackgroundRemovalWorkerFault("cleanup");
          }
          signal2.throwIfAborted();
          if (!primary || primary === tensor) throw new BackgroundRemovalWorkerFault("mask-invalid");
          return primary;
        }
      };
    }
  };
}
function failed(id, code) {
  return { id, type: "failed", code, cleanupAttested: code !== "cleanup" };
}
function closeCanvas(canvas) {
  canvas.width = 0;
  canvas.height = 0;
}
async function executeBackgroundRemoval(request, dependencies, envelope, maskPolicy, signal) {
  const { id, source } = request;
  const drained = { id, type: "drained", cleanupAttested: true };
  const postPhase = (phase) => {
    signal.throwIfAborted();
    if (phase === "mask") dependencies.post({ id, type: "phase", phase });
    else dependencies.post({ id, type: "phase", phase });
  };
  let bitmap;
  let large;
  let small;
  let session;
  let tensor;
  let code = "decode";
  let result;
  async function run() {
    if (!validBackgroundRemovalMaskPolicy(maskPolicy)) return failed(id, "unsupported-runtime");
    const header = await readBackgroundRemovalHeader(source, envelope, signal);
    signal.throwIfAborted();
    if (header.kind === "failure") return failed(id, header.code === "dimension" ? "dimension" : "decode");
    postPhase("decode");
    bitmap = await dependencies.decode(source);
    signal.throwIfAborted();
    const dimension = { width: bitmap.width, height: bitmap.height };
    if (!sameBackgroundRemovalDimension(dimension, header.dimension) || validateBackgroundRemovalSource(dimension, null, envelope).kind === "failure") return failed(id, "dimension");
    code = "canvas";
    large = dependencies.createCanvas(dimension.width, dimension.height);
    const full = large.getContext("2d", { willReadFrequently: true });
    if (!full) return failed(id, "canvas");
    full.drawImage(bitmap, 0, 0);
    const rgba = full.getImageData(0, 0, dimension.width, dimension.height).data;
    if (!(rgba instanceof Uint8ClampedArray) || rgba.length !== dimension.width * dimension.height * 4) return failed(id, "source-alpha");
    small = dependencies.createCanvas(MODEL_SIDE, MODEL_SIDE);
    const preprocess = small.getContext("2d", { willReadFrequently: true });
    if (!preprocess) return failed(id, "canvas");
    preprocess.imageSmoothingEnabled = true;
    preprocess.imageSmoothingQuality = "high";
    preprocess.drawImage(bitmap, 0, 0, MODEL_SIDE, MODEL_SIDE);
    const input = makeU2netpTensor(preprocess.getImageData(0, 0, MODEL_SIDE, MODEL_SIDE).data);
    if (input.kind === "failure") return failed(id, input.code);
    const closing = [bitmap, large, small];
    bitmap = large = small = void 0;
    let cleanupFailed2 = false;
    for (const item of closing) {
      try {
        if ("close" in item) item.close();
        else closeCanvas(item);
      } catch {
        cleanupFailed2 = true;
      }
    }
    if (cleanupFailed2) return failed(id, "cleanup");
    code = "runtime-load";
    postPhase("initialize");
    const engine = await dependencies.loadEngine();
    signal.throwIfAborted();
    code = "initialize";
    session = await engine.createSession(signal);
    signal.throwIfAborted();
    code = "infer";
    postPhase("infer");
    tensor = await session.infer(input.data, signal);
    await yieldBackgroundRemovalTask();
    signal.throwIfAborted();
    code = "mask-invalid";
    const mask = readU2netpMask(tensor, maskPolicy);
    if (mask.kind === "failure") return failed(id, mask.code);
    if (mask.kind === "no-object") return { id, type: "no-object", cleanupAttested: true };
    if (request.type === "run-editable") {
      postPhase("mask");
      const quantized = await quantizeBackgroundRemovalMask(mask.mask, dimension, envelope, signal);
      if (quantized.kind === "failure") return failed(id, quantized.code);
      return {
        id,
        type: "editable-result",
        sourceId: request.sourceId,
        ...dimension,
        sourceRgba: rgba,
        baseMask: quantized.mask,
        cleanupAttested: true
      };
    }
    const composed = await composeBackgroundRemovalAlphaInWorker(rgba, dimension, mask.mask, envelope, signal);
    if (composed.kind === "failure") return failed(id, composed.code);
    code = "encode";
    postPhase("encode");
    const png = await encodeBackgroundRemovalPng(rgba, dimension, envelope, dependencies.makeDeflate, signal);
    signal.throwIfAborted();
    if (png.kind === "failure") return failed(id, png.code);
    const verified = await verifyBackgroundRemovalPng(png.blob, dimension, envelope, signal);
    signal.throwIfAborted();
    if (verified.kind === "failure") return failed(id, verified.code);
    return { id, type: "result", png: verified.blob, ...dimension, cleanupAttested: true };
  }
  try {
    result = await run();
  } catch (error) {
    const cause = error instanceof BackgroundRemovalWorkerFault ? error.code : code;
    result = signal.aborted && cause !== "cleanup" ? drained : failed(id, cause);
  }
  let cleanupFailed = false;
  for (const cleanup of [
    () => bitmap?.close(),
    () => large && closeCanvas(large),
    () => small && closeCanvas(small),
    () => tensor?.dispose()
  ]) {
    try {
      cleanup();
    } catch {
      cleanupFailed = true;
    }
  }
  try {
    await session?.release();
  } catch {
    cleanupFailed = true;
  }
  if (cleanupFailed || !result.cleanupAttested) return failed(id, "cleanup");
  return signal.aborted ? drained : result;
}
function serveBackgroundRemovalWorker(dependencies, envelope, maskPolicy) {
  let active;
  let used = false;
  return (packet2) => {
    const request = readBackgroundRemovalWorkerRequest(packet2) ?? readBackgroundRemovalEditableRequest(packet2);
    if (request?.type === "cancel") {
      if (active?.id === request.id) active.controller.abort();
      return;
    }
    if (used) return;
    if (!request) {
      const id = readBackgroundRemovalPacketId(packet2);
      if (id !== null) {
        used = true;
        dependencies.post(failed(id, "protocol"));
      }
      return;
    }
    used = true;
    const controller = new AbortController();
    active = { id: request.id, controller };
    void executeBackgroundRemoval(request, dependencies, envelope, maskPolicy, controller.signal).then((reply) => {
      active = void 0;
      if (reply.type === "editable-result") dependencies.post(reply, [reply.sourceRgba.buffer, reply.baseMask.buffer]);
      else dependencies.post(reply);
    });
  };
}
function supportsBackgroundRemovalRuntime() {
  const simd = new Uint8Array([
    0,
    97,
    115,
    109,
    1,
    0,
    0,
    0,
    1,
    4,
    1,
    96,
    0,
    0,
    3,
    2,
    1,
    0,
    10,
    23,
    1,
    21,
    0,
    253,
    12,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    26,
    11
  ]);
  return typeof WebAssembly === "object" && WebAssembly.validate(simd) && !!globalThis.crypto?.subtle && typeof CompressionStream === "function";
}
if (typeof self !== "undefined" && typeof document === "undefined" && typeof self.postMessage === "function") {
  const scope = self;
  const receive = serveBackgroundRemovalWorker({
    decode: (source) => createImageBitmap(source, BACKGROUND_REMOVAL_DECODE_OPTIONS),
    createCanvas: (width, height) => new OffscreenCanvas(width, height),
    loadEngine: () => {
      if (!supportsBackgroundRemovalRuntime()) {
        throw new BackgroundRemovalWorkerFault("unsupported-runtime");
      }
      return loadAdmittedBackgroundRemovalEngine(scope.location.origin);
    },
    makeDeflate: () => new CompressionStream("deflate"),
    post: (packet2, transfer = []) => scope.postMessage(packet2, transfer)
  }, BACKGROUND_REMOVAL_ENVELOPE, BACKGROUND_REMOVAL_MASK_POLICY);
  scope.onmessage = (event) => receive(event.data);
}
export {
  executeBackgroundRemoval,
  loadAdmittedBackgroundRemovalEngine,
  serveBackgroundRemovalWorker,
  supportsBackgroundRemovalRuntime
};

import { GifReader } from "omggif";

import { animationLimit as gifLimit, frameId, type AnimationInventory } from "./imageAnimation";

export class GifFailure extends Error {
  constructor(readonly code: "malformed" | "unsupported" | "limit" | "static") {
    super(code);
  }
}

interface GifRectangle { x: number; y: number; width: number; height: number }
interface GifControl { delay: number; disposal: 0 | 1 | 2 | 3; transparent: number | null }
interface GifFrame extends GifControl {
  rectangle: GifRectangle;
  interlaced: boolean;
  local: boolean;
  colors: number;
  paletteStart: number;
  minimum: number;
  dataStart: number;
  dataEnd: number;
}

function requireGif(condition: unknown, code: GifFailure["code"] = "malformed"): asserts condition {
  if (!condition) throw new GifFailure(code);
}

// Validate dictionary structure, palette indices and exact expansion length before
// invoking the codec. Each dictionary entry is formed from already valid entries.
function validateLzw(bytes: Uint8Array, frame: GifFrame, lengths: Uint16Array) {
  const clear = 1 << frame.minimum;
  const end = clear + 1;
  const count = frame.rectangle.width * frame.rectangle.height;
  let next = end + 1;
  let width = frame.minimum + 1;
  let previous = 0;
  let output = 0;
  let bits = 0;
  let value = 0;
  let position = frame.dataStart;
  let remaining = 0;
  let first = true;
  while (true) {
    while (bits < width) {
      if (remaining === 0) {
        requireGif(position < frame.dataEnd - 1);
        remaining = bytes[position++];
      }
      value |= bytes[position++] << bits;
      bits += 8;
      remaining--;
    }
    const code = value & ((1 << width) - 1);
    value >>>= width;
    bits -= width;
    if (first) {
      requireGif(code === clear);
      first = false;
    }
    if (code === clear) {
      next = end + 1;
      width = frame.minimum + 1;
      previous = 0;
      continue;
    }
    if (code === end) {
      requireGif(output === count && remaining === 0 && position === frame.dataEnd - 1);
      return;
    }
    requireGif(code <= next && (code < next || previous > 0));
    let length = 1;
    if (code < clear) requireGif(code < frame.colors);
    else length = code === next ? previous + 1 : lengths[code];
    output += length;
    requireGif(output <= count);
    if (previous && next < 4096) {
      lengths[next++] = previous + 1;
      if (next === 1 << width && width < 12) width++;
    }
    previous = length;
  }
}

export function inspectGif(bytes: Uint8Array, representation: "animation-source" | "gif-output" = "animation-source") {
  requireGif(bytes.length <= gifLimit.source, "limit");
  let position = 0;
  function take(length: number) {
    const start = position;
    position += length;
    requireGif(position <= bytes.length);
    return start;
  }
  const byte = () => bytes[take(1)];
  const word = () => { const start = take(2); return bytes[start] | bytes[start + 1] << 8; };
  const text = (length: number) => String.fromCharCode(...bytes.subarray(take(length), position));
  function skipBlocks() {
    let length = byte();
    while (length) {
      take(length);
      length = byte();
    }
  }
  const header = text(6);
  requireGif(header === "GIF87a" || header === "GIF89a");
  const width = word();
  const height = word();
  const area = width * height;
  requireGif(width && height);
  requireGif(width <= gifLimit.axis && height <= gifLimit.axis && area <= gifLimit.area, "limit");
  const flags = byte();
  const background = byte();
  requireGif(byte() === 0, "unsupported"); // Square pixels only.
  const globalColors = flags & 128 ? 2 << (flags & 7) : 0;
  const globalStart = take(globalColors * 3);
  requireGif(!globalColors || background < globalColors);
  const frames: GifFrame[] = [];
  let duration = 0;
  let loop: number | null = null;
  let control: GifControl | undefined;
  const defaults: GifControl = { delay: 0, disposal: 0, transparent: null };
  while (true) {
    const marker = byte();
    if (marker === 0x3b) {
      requireGif(position === bytes.length && !control);
      break;
    }
    if (marker === 0x21) {
      switch (byte()) {
        case 0xf9: {
          requireGif(!control && byte() === 4);
          const packed = byte();
          const disposal = packed >> 2;
          requireGif((packed & 0xe2) === 0 && disposal <= 3, "unsupported");
          const delay = word();
          const index = byte();
          requireGif(byte() === 0);
          control = { delay, disposal: disposal as GifControl["disposal"], transparent: packed & 1 ? index : null };
          break;
        }
        case 0xff: {
          requireGif(byte() === 11);
          const application = text(11);
          requireGif(application === "NETSCAPE2.0", "unsupported");
          requireGif(loop === null && byte() === 3 && byte() === 1);
          loop = word();
          requireGif(byte() === 0);
          break;
        }
        case 0xfe:
          skipBlocks();
          break;
        default:
          throw new GifFailure("unsupported");
      }
      continue;
    }
    requireGif(marker === 0x2c);
    requireGif(frames.length < gifLimit.frames && area * (frames.length + 1) <= gifLimit.displayed, "limit");
    const rectangle = { x: word(), y: word(), width: word(), height: word() };
    requireGif(rectangle.width && rectangle.height &&
      rectangle.x + rectangle.width <= width && rectangle.y + rectangle.height <= height);
    const packed = byte();
    requireGif((packed & 0x18) === 0);
    const local = Boolean(packed & 128);
    const colors = local ? 2 << (packed & 7) : globalColors;
    requireGif(colors);
    const paletteStart = local ? take(colors * 3) : globalStart;
    const { delay, disposal, transparent } = control ?? defaults;
    requireGif(transparent === null || transparent < colors);
    duration += delay * 10;
    requireGif(duration <= gifLimit.duration, "limit");
    const minimum = byte();
    requireGif(minimum >= 2 && minimum <= 8);
    const dataStart = position;
    skipBlocks();
    frames.push({ rectangle, delay, disposal, transparent, interlaced: Boolean(packed & 64), local, colors, paletteStart,
      minimum, dataStart, dataEnd: position });
    control = undefined;
  }
  requireGif(frames.length >= (representation === "animation-source" ? 2 : 1), "static");
  const lengths = new Uint16Array(4096);
  for (const frame of frames) validateLzw(bytes, frame, lengths);
  const globalBackground = globalColors ? [...bytes.subarray(globalStart + background * 3, globalStart + background * 3 + 3), 255] : [0, 0, 0, 0];
  return { width, height, frames, duration, loop, background, globalBackground, globalColors };
}

export function* composeGif(bytes: Uint8Array, gif: ReturnType<typeof inspectGif>, first: number, last: number) {
  const reader = new GifReader(bytes);
  requireGif(reader.width === gif.width && reader.height === gif.height &&
    reader.numFrames() === gif.frames.length && reader.loopCount() === gif.loop);
  const stride = gif.width * 4;
  const canvas = new Uint8ClampedArray(stride * gif.height);
  const transparent = [0, 0, 0, 0];
  const backgroundFor = (frame: GifFrame) =>
    !frame.local && frame.transparent === gif.background ? transparent : gif.globalBackground;
  const fill = (rectangle: GifRectangle, color: number[]) => {
    for (let y = rectangle.y; y < rectangle.y + rectangle.height; y++) {
      const begin = y * stride + rectangle.x * 4;
      const end = begin + rectangle.width * 4;
      if (color[3] === 0) canvas.fill(0, begin, end);
      else for (let offset = begin; offset < end; offset += 4) canvas.set(color, offset);
    }
  };
  fill({ x: 0, y: 0, width: gif.width, height: gif.height }, backgroundFor(gif.frames[0]));
  let restore: Uint8ClampedArray | undefined;
  let scratch: Uint8ClampedArray | undefined;
  for (let ordinal = 0; ordinal <= last; ordinal++) {
    const frame = gif.frames[ordinal];
    const previous = gif.frames[ordinal - 1];
    if (previous?.disposal === 2) fill(previous.rectangle, backgroundFor(previous));
    if (previous?.disposal === 3 && restore) canvas.set(restore);
    if (frame.disposal === 3 && ordinal < last) {
      restore ??= new Uint8ClampedArray(canvas.length);
      restore.set(canvas);
    }
    const info = reader.frameInfo(ordinal);
    const { rectangle } = frame;
    requireGif(info.x === rectangle.x && info.y === rectangle.y && info.width === rectangle.width &&
      info.height === rectangle.height && info.palette_size === frame.colors && info.interlaced === frame.interlaced);
    // 1.0.10 carries graphic-control state to frames without an extension.
    info.transparent_index = frame.transparent;
    if (frame.interlaced) {
      // 1.0.10 skips at most one empty interlace pass. Decode in encoded row
      // order and place rows explicitly, including short and offset patches.
      info.interlaced = false;
      scratch ??= new Uint8ClampedArray(canvas.length);
      scratch.fill(0);
      reader.decodeAndBlitFrameRGBA(ordinal, scratch);
      const { x, y, width, height } = frame.rectangle;
      let row = y;
      for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) {
        for (let target = start; target < height; target += step) {
          let from = row++ * stride + x * 4;
          let to = (y + target) * stride + x * 4;
          for (let pixel = 0; pixel < width; pixel++, from += 4, to += 4) {
            if (scratch[from + 3] === 0) continue;
            canvas[to] = scratch[from];
            canvas[to + 1] = scratch[from + 1];
            canvas[to + 2] = scratch[from + 2];
            canvas[to + 3] = 255;
          }
        }
      }
    } else {
      reader.decodeAndBlitFrameRGBA(ordinal, canvas);
    }
    if (ordinal >= first) yield { ordinal, data: canvas.slice() };
  }
}


export function gifInventory(sourceId: string, gif: ReturnType<typeof inspectGif>): AnimationInventory {
  return {
    sourceId,
    width: gif.width,
    height: gif.height,
    duration: gif.duration,
    loop: gif.loop === null ? { kind: "single", original: null }
      : gif.loop === 0 ? { kind: "infinite", original: 0 }
        : { kind: "finite", original: gif.loop, totalPlays: gif.loop + 1 },
    frames: gif.frames.map(({ rectangle, delay, disposal, transparent }, ordinal) => ({
      id: frameId(ordinal), ordinal, rectangle, centiseconds: delay, milliseconds: delay * 10, disposal,
      blend: transparent === null ? "replace" : "transparent-over",
    })),
    warnings: gif.frames.some(frame => frame.delay === 0) ? ["zero-delay"] : [],
  };
}

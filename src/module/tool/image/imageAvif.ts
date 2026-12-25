import { MAX_SOURCE_BYTES, validateImageFileDimension } from "./imageFile";
import type { FailureCode, ImageDimensions, ImageResult } from "./imageFormatCapabilities";

export type AvifStillFacts = Readonly<{
    dimensions: ImageDimensions;
    alpha: "present" | "absent";
    bitDepth: 8;
    orientation: "normalized" | "encoded";
    rotation: 0 | 90 | 180 | 270;
    mirrored: boolean;
}>;

interface Box {
    type: string;
    start: number;
    end: number;
}

const alphaType = "urn:mpeg:mpegB:cicp:systems:auxiliary:alpha\0";

class AdmissionError extends Error {
    constructor(readonly code: FailureCode) { super(code); }
}

function requireAvif(condition: unknown, code: FailureCode = "invalid-source"): asserts condition {
    if (!condition) throw new AdmissionError(code);
}

export function inspectAvifStill(bytes: Uint8Array): ImageResult<AvifStillFacts> {
    if (bytes.byteLength > MAX_SOURCE_BYTES) return { ok: false, code: "resource-limit", detail: { stage: "admit" } };
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = (at: number) => view.getUint16(at);
    const u32 = (at: number) => view.getUint32(at);
    const codeAt = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
    const text = (start: number, end: number) => new TextDecoder().decode(bytes.subarray(start, end));

    function boxes(start: number, end: number, maximum: number): Box[] {
        const result: Box[] = [];
        for (let at = start; at < end;) {
            requireAvif(end - at >= 8 && result.length < maximum);
            const size = u32(at);
            requireAvif(size !== 0 && size !== 1, "unsupported-representation");
            requireAvif(size >= 8 && size <= end - at);
            result.push({ type: codeAt(at + 4), start: at + 8, end: at + size });
            at += size;
        }
        return result;
    }

    function fields(list: Box[], allowed: readonly string[]): Map<string, Box> {
        const result = new Map<string, Box>();
        for (const box of list) {
            requireAvif(allowed.includes(box.type), "unsupported-representation");
            requireAvif(!result.has(box.type));
            result.set(box.type, box);
        }
        return result;
    }

    function full(box: Box | undefined, minimum: number, flags = 0): Box {
        requireAvif(box && box.end - box.start >= minimum && u32(box.start) === flags);
        return box;
    }

    function supportedColor(primaries: number, transfer: number, matrix: number): boolean {
        return (primaries === 1 && transfer === 13 && matrix === 6) ||
            (primaries === 2 && transfer === 2 && (matrix === 0 || matrix === 6));
    }

    function color(box: Box | undefined, primaries: number, transfer: number, matrix: number): void {
        // Missing nclx is eligible only with checked sequence color metadata and the
        // independently witnessed Chromium SDR interpretation of unspecified color.
        if (!box) return;
        requireAvif(box.end - box.start === 11 && codeAt(box.start) === "nclx", "unsupported-representation");
        const { start } = box;
        requireAvif(u16(start + 4) === primaries && u16(start + 6) === transfer && u16(start + 8) === matrix &&
            bytes[start + 10] === 128, "unsupported-representation");
    }

    function stillItem(location: { start: number; end: number }, dimensions: ImageDimensions, config: Box, alpha: boolean,
        colorProperty?: Box): void {
        let at = location.start;
        function obu(header: number): { start: number; end: number } {
            requireAvif(at < location.end && bytes[at++] === header, "unsupported-representation");
            let size = 0;
            for (let byte = 0; byte < 4; byte++) {
                requireAvif(at < location.end);
                const part = bytes[at++];
                size += (part & 0x7f) * 128 ** byte;
                if (part < 128) {
                    requireAvif(size <= location.end - at);
                    const start = at;
                    at += size;
                    return { start, end: at };
                }
            }
            throw new AdmissionError("unsupported-representation");
        }
        if (bytes[at] === 0x12) {
            const delimiter = obu(0x12);
            requireAvif(delimiter.start === delimiter.end);
        }
        const sequence = obu(0x0a);
        const frame = obu(0x32);
        requireAvif(frame.start < frame.end && at === location.end, "unsupported-representation");

        let bit = sequence.start * 8;
        function read(count: number): number {
            requireAvif(bit + count <= sequence.end * 8);
            let value = 0;
            for (let end = bit + count; bit < end; bit++) value = 2 * value + ((bytes[bit >> 3] >> (7 - (bit & 7))) & 1);
            return value;
        }
        const profile = read(3);
        requireAvif(profile === bytes[config.start + 1] >> 5 && read(2) === 3, "unsupported-representation");
        requireAvif(read(5) === (bytes[config.start + 1] & 0x1f));
        const widthBits = read(4) + 1;
        const heightBits = read(4) + 1;
        requireAvif(read(widthBits) + 1 === dimensions.width && read(heightBits) + 1 === dimensions.height);
        // Skip the six coding-tool flags before color_config in the reduced still header.
        read(6);
        requireAvif(read(1) === 0, "unsupported-representation");
        const mono = profile === 1 ? false : read(1) === 1;
        requireAvif(mono === alpha, "unsupported-representation");
        const hasColor = read(1) === 1;
        if (alpha) {
            // The qualified auxiliary plane is monochrome with unspecified color.
            requireAvif(!hasColor, "unsupported-representation");
        } else {
            requireAvif(hasColor, "unsupported-representation");
            const primaries = read(8);
            const transfer = read(8);
            const matrix = read(8);
            requireAvif(supportedColor(primaries, transfer, matrix) && read(1) === 1, "unsupported-representation");
            color(colorProperty, primaries, transfer, matrix);
        }
    }

    function pixelProperties(properties: Map<string, Box>, alpha: boolean): ImageDimensions {
        const ispe = full(properties.get("ispe"), 12);
        requireAvif(ispe.end === ispe.start + 12);
        const dimensions = { width: u32(ispe.start + 4), height: u32(ispe.start + 8) };
        requireAvif(dimensions.width && dimensions.height);
        requireAvif(!validateImageFileDimension(dimensions), "resource-limit");

        const pixi = full(properties.get("pixi"), 5);
        const channels = alpha ? 1 : 3;
        requireAvif(pixi.end === pixi.start + 5 + channels && bytes[pixi.start + 4] === channels, "unsupported-representation");
        requireAvif(bytes.subarray(pixi.start + 5, pixi.end).every(depth => depth === 8), "unsupported-representation");

        const config = properties.get("av1C");
        requireAvif(config && config.end === config.start + 4 && bytes[config.start] === 0x81, "unsupported-representation");
        const profile = bytes[config.start + 1] >> 5;
        const layout = bytes[config.start + 2];
        requireAvif(profile <= 1 && (layout & 0xe0) === 0 && bytes[config.start + 3] === 0, "unsupported-representation");
        requireAvif(alpha ? profile === 0 && layout === 0x1c : [0, 2, 0x0c, 0x0d, 0x0e].includes(layout), "unsupported-representation");
        return dimensions;
    }

    try {
        const top = boxes(0, bytes.length, 5);
        requireAvif(top[0]?.type === "ftyp", "unsupported-format");
        const brand = top[0];
        requireAvif(brand.end - brand.start >= 8 && (brand.end - brand.start) % 4 === 0);
        let avif = codeAt(brand.start) === "avif";
        requireAvif(codeAt(brand.start) !== "avis", "unsupported-representation");
        for (let at = brand.start + 8; at < brand.end; at += 4) {
            requireAvif(codeAt(at) !== "avis", "unsupported-representation");
            avif ||= codeAt(at) === "avif";
        }
        requireAvif(avif, "unsupported-format");
        const roots = fields(top, ["ftyp", "meta", "mdat", "free"]);
        const meta = full(roots.get("meta"), 4);
        const data = roots.get("mdat");
        requireAvif(data);
        const children = fields(boxes(meta.start + 4, meta.end, 6), ["hdlr", "pitm", "iinf", "iloc", "iref", "iprp"]);
        const handler = full(children.get("hdlr"), 24);
        requireAvif(codeAt(handler.start + 8) === "pict");
        const pitm = full(children.get("pitm"), 6);
        requireAvif(pitm.end === pitm.start + 6);
        const primary = u16(pitm.start + 4);
        requireAvif(primary !== 0);

        const iinf = full(children.get("iinf"), 6);
        const count = u16(iinf.start + 4);
        requireAvif(count === 1 || count === 2, "unsupported-representation");
        const entries = boxes(iinf.start + 6, iinf.end, count);
        requireAvif(entries.length === count);
        const items = new Set<number>();
        for (const entry of entries) {
            requireAvif(entry.type === "infe");
            const { start, end } = full(entry, 13, 0x02000000);
            const id = u16(start + 4);
            requireAvif(id && !items.has(id) && u16(start + 6) === 0);
            requireAvif(codeAt(start + 8) === "av01", "unsupported-representation");
            requireAvif(bytes.indexOf(0, start + 12) === end - 1);
            items.add(id);
        }
        requireAvif(items.has(primary));
        const secondary = [...items].find(id => id !== primary);
        const iref = children.get("iref");
        if (secondary !== undefined) {
            const { start, end } = full(iref, 4);
            const references = boxes(start + 4, end, 1);
            requireAvif(references.length === 1 && references[0].type === "auxl", "unsupported-representation");
            const link = references[0];
            requireAvif(link.end - link.start === 6 && u16(link.start) === secondary &&
                u16(link.start + 2) === 1 && u16(link.start + 4) === primary);
        } else requireAvif(!iref, "unsupported-representation");

        const iloc = full(children.get("iloc"), 8);
        const widths = u16(iloc.start + 4);
        requireAvif(widths === 0x4400 || widths === 0x4440, "unsupported-representation");
        const hasBase = widths === 0x4440;
        const itemSize = hasBase ? 18 : 14;
        requireAvif(u16(iloc.start + 6) === count && iloc.end === iloc.start + 8 + count * itemSize);
        const locations = new Map<number, { start: number; end: number }>();
        for (let at = iloc.start + 8; at < iloc.end; at += itemSize) {
            const id = u16(at);
            requireAvif(items.has(id) && !locations.has(id));
            requireAvif(u16(at + 2) === 0, "unsupported-representation");
            const base = hasBase ? u32(at + 4) : 0;
            const extent = at + (hasBase ? 8 : 4);
            requireAvif(u16(extent) === 1, "unsupported-representation");
            const start = base + u32(extent + 2);
            const length = u32(extent + 6);
            requireAvif(length && start >= data.start && start <= data.end && length <= data.end - start);
            locations.set(id, { start, end: start + length });
        }
        const [first, second] = [...locations.values()].sort((a, b) => a.start - b.start);
        requireAvif(first.start === data.start && (second ? first.end === second.start && second.end === data.end : first.end === data.end));

        const iprp = children.get("iprp");
        requireAvif(iprp);
        const propertyBoxes = fields(boxes(iprp.start, iprp.end, 2), ["ipco", "ipma"]);
        const propertyContainer = propertyBoxes.get("ipco");
        requireAvif(propertyContainer);
        const properties = boxes(propertyContainer.start, propertyContainer.end, 16);
        requireAvif(properties.every(box => ["ispe", "pixi", "av1C", "colr", "auxC"].includes(box.type)), "unsupported-representation");
        const ipma = full(propertyBoxes.get("ipma"), 8);
        requireAvif(u32(ipma.start + 4) === count);
        const associations = new Map<number, Map<string, Box>>();
        const referenced = new Set<Box>();
        let at = ipma.start + 8;
        while (at < ipma.end) {
            requireAvif(ipma.end - at >= 3);
            const id = u16(at);
            const associationCount = bytes[at + 2];
            at += 3;
            requireAvif(items.has(id) && !associations.has(id) && associationCount <= ipma.end - at);
            const entry: Box[] = [];
            for (let end = at + associationCount; at < end; at++) {
                const bits = bytes[at];
                const property = properties[(bits & 0x7f) - 1];
                requireAvif(property && (property.type !== "av1C" || (bits & 0x80)));
                entry.push(property);
                referenced.add(property);
            }
            associations.set(id, fields(entry, id === primary ? ["ispe", "pixi", "av1C", "colr"] : ["ispe", "pixi", "av1C", "auxC"]));
        }
        requireAvif(associations.size === count && referenced.size === properties.length);
        const main = associations.get(primary)!;
        const dimensions = pixelProperties(main, false);
        stillItem(locations.get(primary)!, dimensions, main.get("av1C")!, false, main.get("colr"));
        if (secondary !== undefined) {
            const alpha = associations.get(secondary)!;
            const aux = full(alpha.get("auxC"), 4);
            requireAvif(aux.end - aux.start === 4 + alphaType.length && text(aux.start + 4, aux.end) === alphaType,
                "unsupported-representation");
            const alphaDimensions = pixelProperties(alpha, true);
            requireAvif(alphaDimensions.width === dimensions.width && alphaDimensions.height === dimensions.height);
            stillItem(locations.get(secondary)!, alphaDimensions, alpha.get("av1C")!, true);
        }
        return { ok: true, value: { dimensions, alpha: secondary === undefined ? "absent" : "present",
            bitDepth: 8, orientation: "normalized", rotation: 0, mirrored: false } };
    } catch (error) {
        return { ok: false, code: error instanceof AdmissionError ? error.code : "invalid-source", detail: { stage: "admit" } };
    }
}

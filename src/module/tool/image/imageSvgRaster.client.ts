import { MAX_PIXEL_AREA } from "./imageFile";
import type { FailureCode, ImageDimensions, ImageResult } from "./imageFormatCapabilities";
import type { OutputReadback } from "./imageOutputVerification.client";
import type { RasterFrame } from "./imageRasterCodec.client";
import type { FormatInspector } from "./imageSourceAdmission.client";

export type SvgGeometry = Readonly<{ viewBox: readonly [number, number, number, number]; intrinsic?: ImageDimensions }>;
export type SvgDocument = Readonly<{ blob: Blob; geometry: SvgGeometry; pathCount: number }>;

const NS = "http://www.w3.org/2000/svg";
const XMLNS = "http://www.w3.org/2000/xmlns/";
const MAX_SOURCE = 25 * 1024 * 1024;
const MAX_MARKUP_TOKENS = 40_002;
const NUMBER = "[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?";
const singleNumber = new RegExp("^(?:" + NUMBER + ")$");
const numberTokens = new RegExp(NUMBER, "g");
const numberAt = new RegExp(NUMBER, "y");
const separators = /(?:[ \t\n\r]*,[ \t\n\r]*|[ \t\n\r]+|(?=[+-]))/y;
const shape: Record<string, readonly string[]> = {
    svg: [], g: [], path: ["d"], rect: ["x", "y", "width", "height", "rx", "ry"],
    circle: ["cx", "cy", "r"], ellipse: ["cx", "cy", "rx", "ry"], line: ["x1", "y1", "x2", "y2"],
    polyline: ["points"], polygon: ["points"], title: [], desc: [],
};
const transformArity: Record<string, readonly number[]> = { matrix: [6], translate: [1, 2], scale: [1, 2], rotate: [1, 3], skewX: [1], skewY: [1] };
const pathArity: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

function fail(code: FailureCode, stage: "admit" | "decode" | "verify" = "admit"): ImageResult<never> {
    return { ok: false, code, detail: { stage } };
}

function numbers(raw: string): number[] | null {
    const value = raw.trim();
    const values: number[] = [];
    let offset = 0;
    while (offset < value.length) {
        numberAt.lastIndex = offset;
        const match = numberAt.exec(value);
        if (!match) return null;
        const number = Number(match[0]);
        if (!Number.isFinite(number)) return null;
        values.push(number);
        offset = numberAt.lastIndex;
        if (offset === value.length) break;
        separators.lastIndex = offset;
        if (!separators.exec(value) || separators.lastIndex === value.length) return null;
        offset = separators.lastIndex;
    }
    return values.length ? values : null;
}

function finite(value: string, min = -Infinity, max = Infinity): boolean {
    const n = Number(value);
    return singleNumber.test(value) && Number.isFinite(n) && n >= min && n <= max;
}

function pathData(value: string): "geometry" | "move" | null {
    const segments = new RegExp("([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)", "gy");
    let cursor = 0;
    let first = true;
    let draws = false;
    while (cursor < value.length) {
        const match = segments.exec(value);
        if (!match) return null;
        const command = match[1].toUpperCase();
        if (first && command !== "M") return null;
        first = false;
        const arity = pathArity[command];
        const raw = match[2].trim();
        if (!arity) {
            if (raw) return null;
        } else {
            const args = numbers(raw);
            if (!args || args.length % arity) return null;
            if (command === "A") {
                const literals = [...raw.matchAll(numberTokens)].map(token => token[0]);
                for (let i = 0; i < args.length; i += arity) {
                    if (args[i] < 0 || args[i + 1] < 0 ||
                        !/^[01]$/.test(literals[i + 3]) || !/^[01]$/.test(literals[i + 4])) return null;
                }
            }
            if (command !== "M" || args.length > arity) draws = true;
        }
        cursor = segments.lastIndex;
    }
    return first ? null : draws ? "geometry" : "move";
}

function validTransform(value: string): boolean {
    const calls = /([a-zA-Z]+)\s*\(([^()]*)\)/gy;
    let i = 0;
    while (i < value.length) {
        calls.lastIndex = i;
        const match = calls.exec(value);
        if (!match) return false;
        const args = numbers(match[2]);
        if (!args || !Object.hasOwn(transformArity, match[1]) || !transformArity[match[1]].includes(args.length)) return false;
        i = calls.lastIndex;
        if (i < value.length) {
            const separator = /^(?:\s*,\s*|\s+)/.exec(value.slice(i));
            if (!separator) return false;
            i += separator[0].length;
            if (i === value.length) return false;
        }
    }
    return i > 0;
}

function color(value: string): boolean {
    if (value === "none" || /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(value)) return true;
    const rgb = /^(rgb|rgba)\(([^()]*)\)$/i.exec(value);
    if (rgb) {
        const args = rgb[2].split(",").map(part => part.trim());
        return args.length === (rgb[1].toLowerCase() === "rgb" ? 3 : 4) &&
            args.every((part, i) => finite(part, 0, i === 3 ? 1 : 255));
    }
    return /^[a-z]+$/i.test(value) && !/^(?:inherit|currentcolor|initial|unset|revert)$/i.test(value) &&
        typeof CSS !== "undefined" && CSS.supports("color", value);
}

function presentation(key: string, value: string): boolean {
    switch (key) {
        case "fill": case "stroke": return color(value);
        case "opacity": case "fill-opacity": case "stroke-opacity": return finite(value, 0, 1);
        case "stroke-width": return finite(value, 0);
        case "stroke-miterlimit": return finite(value, 1);
        case "fill-rule": return value === "nonzero" || value === "evenodd";
        case "stroke-linecap": return ["butt", "round", "square"].includes(value);
        case "stroke-linejoin": return ["miter", "round", "bevel"].includes(value);
        case "transform": return validTransform(value);
        default: return false;
    }
}

function dimensions(width: number, height: number): boolean {
    return Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0;
}

function geometry(root: Element): SvgGeometry | null {
    const axis = (key: string) => {
        const text = root.getAttribute(key);
        if (text === null) return undefined;
        const raw = text.trim().replace(/px$/, "");
        return finite(raw) && Number(raw) > 0 ? Number(raw) : NaN;
    };
    const width = axis("width");
    const height = axis("height");
    if (Number.isNaN(width) || Number.isNaN(height)) return null;
    const text = root.getAttribute("viewBox");
    const box = text === null ? [0, 0, width ?? 0, height ?? 0] : numbers(text);
    if (!box || box.length !== 4 || box[2] <= 0 || box[3] <= 0) return null;
    const intrinsic = width !== undefined && height !== undefined && dimensions(width, height)
        ? { width, height } : undefined;
    return { viewBox: [box[0], box[1], box[2], box[3]], ...(intrinsic && { intrinsic }) };
}

function reconstruct(input: Document, target?: ImageDimensions): { result: SvgDocument; root: Element } | null {
    const original = input.documentElement;
    if (original.namespaceURI !== NS || original.localName !== "svg" || input.doctype) return null;
    const facts = geometry(original);
    if (!facts) return null;
    const fresh = input.implementation.createDocument(NS, "svg");
    const root = fresh.documentElement;
    const stack: { from: Element; to: Element }[] = [{ from: original, to: root }];
    let pathCount = 0;
    let shapes = 0;
    while (stack.length) {
        const { from, to } = stack.pop()!;
        const name = from.localName;
        const metadata = name === "title" || name === "desc";
        for (const attribute of Array.from(from.attributes)) {
            const key = attribute.name;
            const val = attribute.value.trim();
            if (from === original && attribute.namespaceURI === XMLNS && val === NS &&
                (key === "xmlns" || key === "xmlns:" + original.prefix)) continue;
            if (attribute.namespaceURI) return null;
            if (key === "id") continue;
            if (metadata) return null;
            if (from === original && ["width", "height", "viewBox"].includes(key)) continue;
            if (from === original && key === "version" && /^(?:1\.[01]|2\.0)$/.test(val)) continue;
            if (from === original && key === "preserveAspectRatio" && /^xMidYMid(?:\s+meet)?$/.test(val)) continue;
            if (shape[name].includes(key)) {
                if (key === "d") {
                    const path = pathData(val);
                    if (!path) return null;
                    if (path === "geometry") pathCount++;
                } else if (key === "points") {
                    const point = numbers(val);
                    if (!point || point.length < (name === "polygon" ? 6 : 4) || point.length % 2) return null;
                } else if (!finite(val, /^(?:r|rx|ry|width|height)$/.test(key) ? 0 : -Infinity)) return null;
            } else if (!presentation(key, val)) return null;
            to.setAttribute(key, val);
        }
        if (name === "path" && !from.hasAttribute("d")) return null;
        if (name !== "svg" && name !== "g" && !metadata) shapes++;
        for (const child of Array.from(from.childNodes)) {
            if (child.nodeType === 8 || ((child.nodeType === 3 || child.nodeType === 4) && (metadata || !child.nodeValue?.trim()))) continue;
            if (metadata || child.nodeType !== 1) return null;
            const element = child as Element;
            if (element.namespaceURI !== NS || element.localName === "svg" || !Object.hasOwn(shape, element.localName)) return null;
            const clean = fresh.createElementNS(NS, element.localName);
            if (element.localName !== "title" && element.localName !== "desc") {
                if (name !== "svg" && name !== "g") return null;
                to.appendChild(clean);
            }
            stack.push({ from: element, to: clean });
        }
    }
    if (!shapes) return null;
    root.setAttribute("viewBox", facts.viewBox.join(" "));
    const display = target ?? facts.intrinsic;
    if (display) {
        root.setAttribute("width", String(display.width));
        root.setAttribute("height", String(display.height));
    }
    root.setAttribute("preserveAspectRatio", "xMidYMid meet");
    return { result: { blob: new Blob([new XMLSerializer().serializeToString(root)], { type: "image/svg+xml" }), geometry: facts, pathCount }, root };
}

async function parse(input: Blob, signal: AbortSignal, target?: ImageDimensions): Promise<ImageResult<SvgDocument>> {
    if (signal.aborted) return fail("cancelled");
    if (!input.size) return fail("invalid-source");
    if (input.size > MAX_SOURCE) return fail("resource-limit");
    if (typeof DOMParser === "undefined") return fail("runtime-unavailable");
    try {
        const xml = new TextDecoder("utf-8", { fatal: true }).decode(await input.arrayBuffer());
        if (signal.aborted) return fail("cancelled");
        const withoutProlog = xml.replace(/^<\?xml\s+version=(?:"1\.[01]"|'1\.[01]')(?:\s+encoding=(?:"UTF-8"|'UTF-8'))?(?:\s+standalone=(?:"(?:yes|no)"|'(?:yes|no)'))?\s*\?>/i, "");
        const markup = withoutProlog.replace(/<!--[\s\S]*?-->/g, "");
        if (/<\?|<!\s*(?:DOCTYPE|ENTITY)/i.test(markup)) return fail("unsupported-representation");
        let tags = 0;
        for (let i = markup.indexOf("<"); i !== -1; i = markup.indexOf("<", i + 1)) {
            if (++tags > MAX_MARKUP_TOKENS) return fail("resource-limit");
        }
        const safe = reconstruct(new DOMParser().parseFromString(xml, "image/svg+xml"), target);
        return safe ? { ok: true, value: safe.result } : fail("unsupported-representation");
    } catch (error) {
        return fail(signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "invalid-source");
    }
}

export async function inspectSafeSvg(input: Blob, signal: AbortSignal): Promise<ImageResult<SvgDocument>> {
    return parse(input, signal);
}

export const inspectSvgSource: FormatInspector = async (file, signal) => {
    const source = await inspectSafeSvg(file, signal);
    if (!source.ok) return source;
    return { ok: true, value: { format: "svg", kind: "vector-document", dimensions: source.value.geometry.intrinsic,
        orientation: "normalized", alpha: "unknown", warnings: [] } };
};

export async function rasterizeSafeSvg(input: Blob, target: ImageDimensions, signal: AbortSignal): Promise<ImageResult<RasterFrame>> {
    if (signal.aborted) return fail("cancelled", "decode");
    if (!dimensions(target.width, target.height)) return fail("invalid-option", "decode");
    if (target.width > MAX_PIXEL_AREA / target.height) return fail("resource-limit", "decode");
    const safe = await parse(input, signal, target);
    if (!safe.ok) return safe;
    if (signal.aborted) return fail("cancelled", "decode");
    let canvas: HTMLCanvasElement | undefined;
    let url: string | undefined;
    const { width, height } = target;
    try {
        url = URL.createObjectURL(safe.value.blob);
        const image = new Image();
        image.src = url;
        await image.decode();
        if (signal.aborted) return fail("cancelled", "decode");
        if (image.naturalWidth !== width || image.naturalHeight !== height) return fail("decode-failed", "decode");
        canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return fail("resource-limit", "decode");
        context.fillRect(width - 1, height - 1, 1, 1);
        if (!context.getImageData(width - 1, height - 1, 1, 1).data[3]) return fail("resource-limit", "decode");
        context.clearRect(0, 0, width, height);
        context.drawImage(image, 0, 0);
        const rgba = context.getImageData(0, 0, width, height).data;
        return signal.aborted ? fail("cancelled", "decode") :
            { ok: true, value: { width, height, rgba, color: "srgb-8bit", orientation: "normalized" } };
    } catch (error) {
        return fail(signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "decode-failed", "decode");
    } finally {
        if (canvas) { canvas.width = 0; canvas.height = 0; }
        if (url) URL.revokeObjectURL(url);
    }
}

export const readTracedSvgOutput: OutputReadback = async (blob, signal) => {
    const actual = await inspectSafeSvg(blob, signal);
    if (!actual.ok) return actual;
    const { geometry: { viewBox }, pathCount } = actual.value;
    return pathCount > 0 ? { ok: true, value: { kind: "vector-document", format: "svg", viewBox, pathCount, embeddedRaster: false } } :
        fail("verification-failed", "verify");
};

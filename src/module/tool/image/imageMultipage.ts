import type { FailureCode, FailureDetail, ImageDimensions, ImageResult } from "./imageFormatCapabilities";
import type { RasterFrame } from "./imageRasterCodec.client";
import type { SourceDescriptor } from "./imageSourceAdmission.client";

export const multipageLimit = {
    source: 25 * 1024 * 1024, pages: 20, area: 12_000_000, axis: 8_192,
    documentArea: 30_000_000, retained: 25 * 1024 * 1024, members: 20, entries: 256,
    strips: 65_536, thumbnailAxis: 128,
} as const;

export type TiffCompression = 1 | 32773 | 5 | 8;
export type TiffColor = "white-is-zero" | "black-is-zero" | "rgb";
export type TiffAlpha = "opaque" | "straight";
export type TiffCreationCompression = 1 | 8;
export type TiffCreationOperation = "single" | "multipage";

export interface TiffCreationSource {
    readonly id: string;
    readonly file: File;
    readonly descriptor: SourceDescriptor;
    readonly display: ImageDimensions;
}

export interface TiffCreationSequence {
    readonly id: string;
    readonly revision: number;
    readonly operation: TiffCreationOperation;
    readonly compression: TiffCreationCompression;
    readonly pages: readonly TiffCreationSource[];
}

export interface TiffCreationPage {
    readonly id: string;
    readonly ordinal: number;
    readonly width: number;
    readonly height: number;
}

export function validTiffCreationCount(operation: TiffCreationOperation, count: number): boolean {
    return operation === "single" ? count === 1 : operation === "multipage" && count >= 2 && count <= multipageLimit.pages;
}

export function validTiffCreationPages(pages: readonly TiffCreationPage[]): boolean {
    if (!Array.isArray(pages) || pages.length < 1 || pages.length > multipageLimit.pages) return false;
    const ids = new Set<string>();
    let area = 0;
    for (const [ordinal, page] of pages.entries()) {
        if (!page || page.ordinal !== ordinal || !validTiffSourceId(page.id) || ids.has(page.id) ||
            !validTiffDimensions(page.width, page.height)) return false;
        ids.add(page.id);
        area += page.width * page.height;
    }
    return area <= multipageLimit.documentArea;
}

export function moveTiffCreationSource(pages: readonly TiffCreationSource[], id: string, direction: -1 | 1) {
    const from = pages.findIndex(page => page.id === id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= pages.length) return pages;
    const next = [...pages];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
}

export interface MultipagePage {
    readonly id: string;
    readonly ordinal: number;
    readonly original: ImageDimensions;
    readonly display: ImageDimensions;
    readonly compression: TiffCompression;
    readonly depth: 8;
    readonly color: TiffColor;
    readonly alpha: TiffAlpha;
    readonly orientation: number;
}

export interface MultipageInventory {
    readonly sourceId: string;
    readonly format: "tiff";
    readonly pages: readonly MultipagePage[];
    readonly pageCount: number;
    readonly byteLength: number;
    readonly warnings: readonly string[];
}

export interface DecodedMultipagePage {
    readonly sourceId: string;
    readonly pageId: string;
    readonly ordinal: number;
    readonly raster: RasterFrame;
    readonly normalization: readonly string[];
}

export const tiffWarnings = ["unprofiled-srgb", "metadata-omitted"] as const;

export function multipageFailure(code: FailureCode, stage: FailureDetail["stage"], reason?: string): ImageResult<never> {
    return { ok: false, code, detail: { stage, ...(reason && { reason }) } };
}

export function tiffPageId(sourceId: string, ordinal: number): string {
    return sourceId + ":page:" + (ordinal + 1);
}

export function validTiffSourceId(sourceId: unknown): sourceId is string {
    return typeof sourceId === "string" && sourceId.length > 0 && sourceId.length <= 128 && sourceId.trim() === sourceId;
}

export function displayDimensions(width: number, height: number, orientation: number): ImageDimensions {
    return orientation >= 5 ? { width: height, height: width } : { width, height };
}

export function validTiffDimensions(width: number, height: number): boolean {
    return [width, height].every(axis => Number.isInteger(axis) && axis > 0 && axis <= multipageLimit.axis) &&
        width * height <= multipageLimit.area;
}

export function tiffCompression(value: number): value is TiffCompression {
    return value === 1 || value === 32773 || value === 5 || value === 8;
}

export function validMultipageInventory(value: unknown, sourceId: string, byteLength: number): value is MultipageInventory {
    if (!value || typeof value !== "object" || !validTiffSourceId(sourceId)) return false;
    const inventory = value as MultipageInventory;
    if (inventory.sourceId !== sourceId || inventory.format !== "tiff" || inventory.byteLength !== byteLength ||
        !Number.isInteger(byteLength) || byteLength < 8 || byteLength > multipageLimit.source ||
        !Array.isArray(inventory.pages) || inventory.pages.length !== inventory.pageCount ||
        inventory.pageCount < 1 || inventory.pageCount > multipageLimit.pages ||
        !Array.isArray(inventory.warnings) || inventory.warnings.length !== tiffWarnings.length ||
        !tiffWarnings.every((warning, index) => warning === inventory.warnings[index])) return false;
    let area = 0;
    for (const [ordinal, page] of inventory.pages.entries()) {
        if (!page || !page.original || !page.display || page.id !== tiffPageId(sourceId, ordinal) || page.ordinal !== ordinal ||
            !validTiffDimensions(page.original.width, page.original.height) || !tiffCompression(page.compression) ||
            !Number.isInteger(page.orientation) || page.orientation < 1 || page.orientation > 8 ||
            page.depth !== 8 || !["white-is-zero", "black-is-zero", "rgb"].includes(page.color) ||
            (page.alpha !== "opaque" && (page.alpha !== "straight" || page.color !== "rgb"))) return false;
        const display = displayDimensions(page.original.width, page.original.height, page.orientation);
        if (page.display.width !== display.width || page.display.height !== display.height) return false;
        area += display.width * display.height;
    }
    return area <= multipageLimit.documentArea;
}

export function tiffSelection(inventory: MultipageInventory, ids: readonly string[]): ImageResult<readonly MultipagePage[]> {
    if (ids.length > multipageLimit.members || new Set(ids).size !== ids.length) return multipageFailure("invalid-option", "edit");
    const selection: MultipagePage[] = [];
    for (const id of ids) {
        const page = inventory.pages.find(page => page.id === id);
        if (!page) return multipageFailure("invalid-option", "edit");
        selection.push(page);
    }
    return { ok: true, value: selection };
}

export function toggleTiffPage(inventory: MultipageInventory, ids: readonly string[], id: string): readonly string[] {
    const next = ids.includes(id) ? ids.filter(selected => selected !== id) : [...ids, id];
    const selection = tiffSelection(inventory, next);
    if (!selection.ok) return ids;
    // Keep document order until the user explicitly moves an export page.
    return ids.some((selected, index) => index > 0 &&
        inventory.pages.findIndex(page => page.id === selected) < inventory.pages.findIndex(page => page.id === ids[index - 1]))
        ? next : inventory.pages.filter(page => next.includes(page.id)).map(page => page.id);
}

export function moveTiffPage(inventory: MultipageInventory, ids: readonly string[], id: string, direction: -1 | 1): readonly string[] {
    const from = ids.indexOf(id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ids.length || !tiffSelection(inventory, ids).ok) return ids;
    const next = [...ids];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
}

export function tiffSignature(bytes: Uint8Array): boolean {
    return bytes.length >= 4 && ((bytes[0] === 73 && bytes[1] === 73 && bytes[3] === 0 && [42, 43].includes(bytes[2])) ||
        (bytes[0] === 77 && bytes[1] === 77 && bytes[2] === 0 && [42, 43].includes(bytes[3])));
}

export function tiffRasterDimensions(page: MultipagePage, thumbnail: boolean) {
    if (!thumbnail) return page.display;
    const { width, height } = page.display;
    const scale = Math.min(1, multipageLimit.thumbnailAxis / Math.max(width, height));
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

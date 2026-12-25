export const TEXT_HTML_MAX_INPUT_BYTES = 131_072;
export const TEXT_HTML_MAX_OUTPUT_UNITS = 1_048_576;
export const TEXT_HTML_MAX_TREE_NODES = 32_768;
export const TEXT_HTML_MAX_TREE_DEPTH = 256;
export const TEXT_HTML_TIMEOUT_MS = 3_000;

export type TextHtmlDirection = "html-to-text" | "text-to-html";

export interface HtmlToTextOptions {
    preserveLineBreaks: boolean;
    collapseWhitespace: boolean;
    includeMetadata: boolean;
    includeLinkDestinations: boolean;
    includeImageAltText: boolean;
}

export interface TextToHtmlOptions {
    paragraphs: boolean;
    linkify: boolean;
    fullDocument: boolean;
}

export const DEFAULT_HTML_TO_TEXT_OPTIONS: Readonly<HtmlToTextOptions> = Object.freeze({
    preserveLineBreaks: true,
    collapseWhitespace: true,
    includeMetadata: false,
    includeLinkDestinations: false,
    includeImageAltText: false,
});

export const DEFAULT_TEXT_TO_HTML_OPTIONS: Readonly<TextToHtmlOptions> = Object.freeze({
    paragraphs: true,
    linkify: false,
    fullDocument: false,
});

type ProcessingError = "input-too-large" | "output-too-large" | "invalid-unicode" | "tree-limit" | "processing-failed";
export type TextHtmlErrorCode = ProcessingError | "worker-unavailable" | "timeout" | "cancelled" | "protocol";

export type TextHtmlResult =
    | { ok: true; value: string }
    | { ok: false; code: TextHtmlErrorCode };

export type TextHtmlWorkerRequest =
    | { id: number; direction: "html-to-text"; source: string; options: HtmlToTextOptions }
    | { id: number; direction: "text-to-html"; source: string; options: TextToHtmlOptions };

export type TextHtmlWorkerResponse =
    | { id: number; status: "success"; output: string }
    | { id: number; status: "error"; category: ProcessingError };

export function validateTextHtmlInput(source: string): "invalid-unicode" | "input-too-large" | null {
    if (!source.isWellFormed()) return "invalid-unicode";
    if (source.length > TEXT_HTML_MAX_INPUT_BYTES ||
        new TextEncoder().encode(source).length > TEXT_HTML_MAX_INPUT_BYTES) return "input-too-large";
    return null;
}

export function isTextHtmlOutputTooLarge(output: string): boolean {
    return output.length > TEXT_HTML_MAX_OUTPUT_UNITS;
}

function record(value: unknown): value is object {
    if (typeof value !== "object" || value === null) return false;
    const prototype: unknown = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function own(value: object, key: string): unknown {
    return Object.getOwnPropertyDescriptor(value, key)?.value;
}

function readOptions<T extends object>(value: unknown, defaults: T): T | null {
    const fields = Object.keys(defaults);
    if (!record(value) || Reflect.ownKeys(value).length !== fields.length) return null;
    const entries = fields.map(key => [key, own(value, key)] as const);
    if (!entries.every(([, option]) => typeof option === "boolean")) return null;
    return Object.fromEntries(entries) as T;
}

export function readTextHtmlId(value: unknown): number | null {
    const id = record(value) ? own(value, "id") : null;
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function readTextHtmlRequestFields(value: unknown): TextHtmlWorkerRequest | null {
    if (!record(value) || Reflect.ownKeys(value).length !== 4) return null;
    const id = readTextHtmlId(value);
    const source = own(value, "source");
    const direction = own(value, "direction");
    if (id === null || typeof source !== "string") return null;
    if (direction === "html-to-text") {
        const options = readOptions(own(value, "options"), DEFAULT_HTML_TO_TEXT_OPTIONS);
        return options ? { id, direction, source, options } : null;
    }
    if (direction === "text-to-html") {
        const options = readOptions(own(value, "options"), DEFAULT_TEXT_TO_HTML_OPTIONS);
        return options ? { id, direction, source, options } : null;
    }
    return null;
}

export function readTextHtmlRequest(value: unknown): TextHtmlWorkerRequest | null {
    const request = readTextHtmlRequestFields(value);
    return request && !validateTextHtmlInput(request.source) ? request : null;
}

export function isTextHtmlProcessingError(value: unknown): value is ProcessingError {
    return value === "input-too-large" || value === "output-too-large" || value === "invalid-unicode" ||
        value === "tree-limit" || value === "processing-failed";
}

export function readTextHtmlResponse(value: unknown, expectedId: number): TextHtmlWorkerResponse | null {
    if (!record(value) || Reflect.ownKeys(value).length !== 3) return null;
    const id = readTextHtmlId(value);
    if (id === null || id !== expectedId) return null;
    const status = own(value, "status");
    if (status === "success") {
        const output = own(value, "output");
        if (typeof output === "string" && output.isWellFormed() && !isTextHtmlOutputTooLarge(output)) return { id, status, output };
    }
    if (status === "error") {
        const category = own(value, "category");
        if (isTextHtmlProcessingError(category)) return { id, status, category };
    }
    return null;
}

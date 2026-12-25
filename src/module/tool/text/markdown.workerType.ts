export const MARKDOWN_MAX_INPUT_BYTES = 131_072;
export const MARKDOWN_MAX_OUTPUT_UNITS = 1_048_576;
export const MARKDOWN_TIMEOUT_MS = 3_000;

export type MarkdownErrorCode =
    | "input-too-large" | "output-too-large" | "worker-unavailable"
    | "timeout" | "cancelled" | "protocol" | "processing-failed";

export type MarkdownResult =
    | { ok: true; value: string }
    | { ok: false; code: MarkdownErrorCode };

export type MarkdownDirection = "markdown-to-html" | "html-to-markdown";

export interface MarkdownWorkerRequest {
    id: number;
    source: string;
    direction: MarkdownDirection;
}

export type MarkdownWorkerResponse =
    | { id: number; status: "success"; output: string }
    | { id: number; status: "error"; category: "input-too-large" | "output-too-large" | "processing-failed" };

export function isMarkdownInputTooLarge(source: string): boolean {
    return source.length > MARKDOWN_MAX_INPUT_BYTES ||
        new TextEncoder().encode(source).length > MARKDOWN_MAX_INPUT_BYTES;
}

export function isMarkdownOutputTooLarge(output: string): boolean {
    return output.length > MARKDOWN_MAX_OUTPUT_UNITS;
}

export function isMarkdownDirection(value: unknown): value is MarkdownDirection {
    return value === "markdown-to-html" || value === "html-to-markdown";
}

function record(value: unknown): value is object {
    if (typeof value !== "object" || value === null) return false;
    const prototype: unknown = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function own(value: object, key: string): unknown {
    return Object.getOwnPropertyDescriptor(value, key)?.value;
}

export function readMarkdownId(value: unknown): number | null {
    const id = record(value) ? own(value, "id") : null;
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function readMarkdownRequestFields(value: unknown): MarkdownWorkerRequest | null {
    if (!record(value) || Reflect.ownKeys(value).length !== 3) return null;
    const id = readMarkdownId(value);
    const source = own(value, "source");
    const direction = own(value, "direction");
    return id !== null && typeof source === "string" && isMarkdownDirection(direction) ? { id, source, direction } : null;
}

export function readMarkdownRequest(value: unknown): MarkdownWorkerRequest | null {
    const request = readMarkdownRequestFields(value);
    return request && !isMarkdownInputTooLarge(request.source) ? request : null;
}

export function readMarkdownResponse(value: unknown, expectedId: number): MarkdownWorkerResponse | null {
    if (!record(value) || Reflect.ownKeys(value).length !== 3) return null;
    const id = readMarkdownId(value);
    if (id === null || id !== expectedId) return null;
    const status = own(value, "status");

    if (status === "success") {
        const output = own(value, "output");
        if (typeof output === "string" && !isMarkdownOutputTooLarge(output)) return { id, status, output };
    }
    if (status === "error") {
        const category = own(value, "category");
        if (category === "input-too-large" || category === "output-too-large" || category === "processing-failed") {
            return { id, status, category };
        }
    }
    return null;
}

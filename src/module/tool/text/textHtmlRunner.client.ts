"use client";

import {
    TEXT_HTML_TIMEOUT_MS, readTextHtmlId, readTextHtmlRequestFields, readTextHtmlResponse,
    validateTextHtmlInput, type HtmlToTextOptions, type TextHtmlErrorCode, type TextToHtmlOptions,
} from "./textHtml.workerType";

export type TextHtmlOperationInput =
    | { direction: "html-to-text"; source: string; options: HtmlToTextOptions }
    | { direction: "text-to-html"; source: string; options: TextToHtmlOptions };


class TextHtmlOperationError extends Error {
    constructor(readonly category: TextHtmlErrorCode) {
        super("Text and HTML conversion failed.");
    }
}

interface TextHtmlOperation {
    promise: Promise<string>;
    cancel(): void;
}

let nextId = 0;

export function startTextHtmlOperation(input: TextHtmlOperationInput): TextHtmlOperation {
    const id = nextId + 1;
    const plain = typeof input === "object" && input !== null &&
        (Object.getPrototypeOf(input) === Object.prototype || Object.getPrototypeOf(input) === null);
    const descriptors = plain ? Object.getOwnPropertyDescriptors(input) : null;
    const fields = descriptors ? Reflect.ownKeys(descriptors) : null;
    const request = fields?.length === 3 && !fields.includes("id")
        ? readTextHtmlRequestFields(Object.create(null, { ...descriptors, id: { value: id } }))
        : null;
    if (!request) return { promise: Promise.reject(new TextHtmlOperationError("protocol")), cancel() {} };
    const failure = validateTextHtmlInput(request.source);
    if (failure) return { promise: Promise.reject(new TextHtmlOperationError(failure)), cancel() {} };
    nextId = id;
    const deadline = performance.now() + TEXT_HTML_TIMEOUT_MS;
    let worker: Worker;
    try {
        worker = new Worker(new URL("./textHtml.worker.ts", import.meta.url), { type: "module" });
    } catch {
        return { promise: Promise.reject(new TextHtmlOperationError("worker-unavailable")), cancel() {} };
    }

    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancel = () => {};
    const promise = new Promise<string>((resolve, reject) => {
        function finish() {
            if (settled) return false;
            settled = true;
            clearTimeout(timer);
            worker.onmessage = null;
            worker.onerror = null;
            worker.onmessageerror = null;
            worker.terminate();
            return true;
        }

        function fail(category: TextHtmlErrorCode) {
            if (finish()) reject(new TextHtmlOperationError(category));
        }

        cancel = () => {
            if (finish()) reject(new DOMException("Operation cancelled", "AbortError"));
        };

        const remaining = deadline - performance.now();
        if (remaining <= 0) {
            fail("timeout");
            return;
        }
        timer = setTimeout(() => fail("timeout"), Math.ceil(remaining));

        worker.onmessage = ({ data }) => {
            if (settled) return;
            const responseId = readTextHtmlId(data);
            if (responseId !== null && responseId !== id) return;
            if (performance.now() >= deadline) {
                fail("timeout");
                return;
            }
            const response = readTextHtmlResponse(data, id);
            if (!response) fail("protocol");
            else if (response.status === "error") fail(response.category);
            else if (finish()) resolve(response.output);
        };

        worker.onerror = event => {
            event.preventDefault();
            fail("protocol");
        };
        worker.onmessageerror = () => fail("protocol");

        try {
            worker.postMessage(request);
        } catch {
            fail("worker-unavailable");
        }
    });

    return { promise, cancel() { cancel(); } };
}

"use client";

import {
    isMarkdownDirection, isMarkdownInputTooLarge, MARKDOWN_TIMEOUT_MS, readMarkdownId, readMarkdownResponse, type MarkdownDirection, type MarkdownErrorCode,
} from "./markdown.workerType";

class MarkdownOperationError extends Error {
    constructor(readonly category: MarkdownErrorCode) {
        super("Markdown conversion failed.");
    }
}

interface MarkdownOperation {
    promise: Promise<string>;
    cancel(): void;
}

let nextId = 0;

export function startMarkdownOperation(source: string, direction: MarkdownDirection = "markdown-to-html"): MarkdownOperation {
    if (isMarkdownInputTooLarge(source)) {
        return { promise: Promise.reject(new MarkdownOperationError("input-too-large")), cancel() {} };
    }
    if (!isMarkdownDirection(direction) || nextId === Number.MAX_SAFE_INTEGER) {
        return { promise: Promise.reject(new MarkdownOperationError("protocol")), cancel() {} };
    }

    const id = ++nextId;
    const deadline = performance.now() + MARKDOWN_TIMEOUT_MS;
    let worker: Worker;
    try {
        worker = new Worker(new URL("./markdown.worker.ts", import.meta.url), { type: "module" });
    } catch {
        return { promise: Promise.reject(new MarkdownOperationError("worker-unavailable")), cancel() {} };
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

        function fail(category: MarkdownErrorCode) {
            if (finish()) reject(new MarkdownOperationError(category));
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
            const responseId = readMarkdownId(data);
            if (responseId !== null && responseId !== id) return;
            if (performance.now() >= deadline) {
                fail("timeout");
                return;
            }
            const response = readMarkdownResponse(data, id);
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
            worker.postMessage({ id, source, direction });
        } catch {
            fail("worker-unavailable");
        }
    });

    return { promise, cancel() { cancel(); } };
}

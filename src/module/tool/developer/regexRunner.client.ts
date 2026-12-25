"use client";

import {
    readRegexId, readRegexResponse, regexInputFailure, REGEX_TIMEOUT_MS,
    type RegexFailure, type RegexResult,
} from "./regex.workerType";

class RegexOperationError extends Error {
    constructor(readonly category: RegexFailure) {
        super("Regular-expression operation failed.");
    }
}

interface RegexOperation {
    promise: Promise<RegexResult>;
    cancel(): void;
}

let nextId = 0;

export function startRegexOperation(pattern: string, flags: string, text: string): RegexOperation {
    const failure = regexInputFailure(pattern, flags, text);
    if (failure) return { promise: Promise.reject(new RegexOperationError(failure)), cancel() {} };

    const id = ++nextId;
    const deadline = performance.now() + REGEX_TIMEOUT_MS;
    let worker: Worker;
    try {
        worker = new Worker(new URL("./regex.worker.ts", import.meta.url), { type: "module" });
    } catch {
        return { promise: Promise.reject(new RegexOperationError("worker-unavailable")), cancel() {} };
    }

    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancel = () => {};
    const promise = new Promise<RegexResult>((resolve, reject) => {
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

        function fail(category: RegexFailure) {
            if (finish()) reject(new RegexOperationError(category));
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
            if (performance.now() >= deadline) {
                fail("timeout");
                return;
            }
            const responseId = readRegexId(data);
            if (responseId !== null && responseId !== id) return;
            const response = readRegexResponse(data, id);
            if (!response) fail("protocol");
            else if (response.status === "error") fail(response.category === "processing-failed" ? "protocol" : response.category);
            else if (finish()) resolve({ matches: response.matches, truncated: response.truncated });
        };

        worker.onerror = event => {
            event.preventDefault();
            fail("protocol");
        };
        worker.onmessageerror = () => fail("protocol");

        try {
            worker.postMessage({ id, pattern, flags, text });
        } catch {
            fail("worker-unavailable");
        }
    });

    return { promise, cancel() { cancel(); } };
}

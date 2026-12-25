import { validateCurrencyRatesResponse, type RateSnapshot, type UsableRateFreshness } from "./currencyRates";

export type CurrencyRatesClientResult =
    | { readonly ok: true; readonly snapshot: RateSnapshot; readonly freshness: UsableRateFreshness }
    | { readonly ok: false; readonly code: "rates-unavailable" | "request-failed" | "invalid-response" | "timeout" | "cancelled" };

export interface CurrencyRatesClientDependency {
    readonly fetch: typeof fetch;
    readonly nowMs: () => number;
}

type FailureCode = Extract<CurrencyRatesClientResult, { ok: false }>["code"];

const BYTE_LIMIT = 16_384;
const DEADLINE_MS = 10_000;

function failure(code: FailureCode): CurrencyRatesClientResult {
    return { ok: false, code };
}

function discardBody(body: ReadableStream<Uint8Array> | null): void {
    if (body) void body.cancel().catch(() => {});
}

function parseResponse(bytes: Uint8Array, status: number, now: number): CurrencyRatesClientResult {
    try {
        const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
        if (typeof value !== "object" || !value || !("ok" in value) || value.ok !== (status === 200)) {
            return failure("invalid-response");
        }
        return validateCurrencyRatesResponse(value, now) ?? failure("invalid-response");
    } catch {
        return failure("invalid-response");
    }
}

export async function fetchCurrencyRates(
    signal: AbortSignal,
    dependency: CurrencyRatesClientDependency = {
        fetch: (input, init) => globalThis.fetch(input, init),
        nowMs: Date.now,
    },
): Promise<CurrencyRatesClientResult> {
    if (signal.aborted) return failure("cancelled");
    const controller = new AbortController();
    const expiry = performance.now() + DEADLINE_MS;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let readerCancelled = false;
    let stopCode: "cancelled" | "timeout" | null = null;
    let completeStop: (result: CurrencyRatesClientResult) => void = () => {};

    function cancelReader(): void {
        if (!reader || readerCancelled) return;
        readerCancelled = true;
        void reader.cancel().catch(() => {});
    }

    function stop(code: "cancelled" | "timeout"): CurrencyRatesClientResult {
        if (!stopCode) {
            stopCode = code;
            cancelReader();
            controller.abort();
            completeStop(failure(code));
        }
        return failure(stopCode);
    }

    const stopping = new Promise<CurrencyRatesClientResult>(resolve => { completeStop = resolve; });
    const cancel = () => { stop("cancelled"); };
    signal.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => stop("timeout"), DEADLINE_MS);

    async function read(): Promise<CurrencyRatesClientResult> {
        try {
            const response = await dependency.fetch("/api/currency-rates", {
                method: "GET", redirect: "error", credentials: "omit", cache: "no-store",
                headers: { Accept: "application/json" }, signal: controller.signal,
            });
            if (stopCode || performance.now() >= expiry) {
                discardBody(response.body);
                return stop(stopCode ?? "timeout");
            }
            if (response.redirected || (response.status !== 200 && response.status !== 503)) {
                discardBody(response.body);
                return failure("request-failed");
            }
            const mediaType = response.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
            if (mediaType !== "application/json") {
                discardBody(response.body);
                return failure("invalid-response");
            }
            if (!response.body) return failure("invalid-response");
            reader = response.body.getReader();
            const bytes = new Uint8Array(BYTE_LIMIT);
            let size = 0;
            for (;;) {
                const chunk = await reader.read();
                if (stopCode || performance.now() >= expiry) return stop(stopCode ?? "timeout");
                if (chunk.done) break;
                if (chunk.value.byteLength > BYTE_LIMIT - size) {
                    cancelReader();
                    controller.abort();
                    return failure("invalid-response");
                }
                bytes.set(chunk.value, size);
                size += chunk.value.byteLength;
            }
            const result = parseResponse(bytes.subarray(0, size), response.status, dependency.nowMs());
            return performance.now() >= expiry ? stop("timeout") : result;
        } catch {
            if (stopCode || performance.now() >= expiry) return stop(stopCode ?? "timeout");
            return failure("request-failed");
        } finally {
            reader?.releaseLock();
            reader = undefined;
        }
    }

    try {
        return await Promise.race([stopping, read()]);
    } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
    }
}

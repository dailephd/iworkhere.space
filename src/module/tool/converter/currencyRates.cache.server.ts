import "server-only";

import {
    classifyRateFreshness, fingerprintRates, nextPublicationDueMs, validateRateSnapshot,
    type CurrencyRatesResponse, type RateSnapshot,
} from "./currencyRates";
import type { RateAcquisitionResult } from "./currencyRates.ecb.server";

export interface CurrencyRateCacheDependency {
    readonly acquire: () => Promise<RateAcquisitionResult>;
    readonly nowMs: () => number;
}

export interface CurrencyRateCache {
    get(): Promise<CurrencyRatesResponse>;
}

interface CacheEntry {
    readonly snapshot: RateSnapshot;
    readonly fingerprint: string;
    readonly checkedAtMs: number;
}

const NORMAL_RECHECK_MS = 3_600_000;
const AWAITING_RECHECK_MS = 300_000;
const FAILURE_BACKOFF_MS = 60_000;

export function createCurrencyRateCache(dependency: CurrencyRateCacheDependency): CurrencyRateCache {
    let entry: CacheEntry | null = null;
    let inFlight: Promise<void> | null = null;
    let failureAtMs: number | null = null;

    function currentResponse(now: number): CurrencyRatesResponse {
        if (entry) {
            const { snapshot } = entry;
            const freshness = classifyRateFreshness(snapshot.rateDate, now);
            if (freshness.status !== "unavailable") return { ok: true, snapshot, freshness };
        }
        return { ok: false, code: "rates-unavailable" };
    }

    function needsRefresh(now: number): boolean {
        if (failureAtMs !== null) return now >= failureAtMs + FAILURE_BACKOFF_MS;
        if (!entry) return true;
        const { snapshot, checkedAtMs } = entry;
        const freshness = classifyRateFreshness(snapshot.rateDate, now);
        const interval = freshness.status === "latest-expected" ? NORMAL_RECHECK_MS : AWAITING_RECHECK_MS;
        const nextDue = nextPublicationDueMs(checkedAtMs) ?? Infinity;
        return now >= Math.min(checkedAtMs + interval, nextDue);
    }

    async function refresh(): Promise<void> {
        try {
            const candidate = await dependency.acquire();
            const checkedAtMs = dependency.nowMs();
            const validated = candidate.ok ? validateRateSnapshot(candidate.snapshot, checkedAtMs) : candidate;
            if (!validated.ok) {
                failureAtMs = checkedAtMs;
                return;
            }
            const { snapshot } = validated;
            const fingerprint = fingerprintRates(snapshot);
            if (!entry || snapshot.rateDate > entry.snapshot.rateDate ||
                (snapshot.rateDate === entry.snapshot.rateDate && fingerprint !== entry.fingerprint)) {
                entry = { snapshot, fingerprint, checkedAtMs };
            } else {
                entry = { ...entry, checkedAtMs };
            }
            failureAtMs = null;
        } catch {
            failureAtMs = dependency.nowMs();
        }
    }

    return {
        async get() {
            const now = dependency.nowMs();
            if (!inFlight && needsRefresh(now)) {
                // Defer invocation until the shared promise is visible to reentrant and concurrent callers.
                inFlight = Promise.resolve().then(refresh).finally(() => { inFlight = null; });
            }
            if (inFlight) {
                await inFlight;
                return currentResponse(dependency.nowMs());
            }
            return currentResponse(now);
        },
    };
}

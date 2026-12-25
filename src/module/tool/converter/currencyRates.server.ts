import "server-only";

import type { CurrencyRatesResponse } from "./currencyRates";
import { createCurrencyRateCache } from "./currencyRates.cache.server";
import { acquireEcbSnapshot } from "./currencyRates.ecb.server";

const cache = createCurrencyRateCache({
    acquire: () => acquireEcbSnapshot({ fetch: globalThis.fetch, nowMs: Date.now }),
    nowMs: () => Date.now(),
});

export function getCurrencyRates(): Promise<CurrencyRatesResponse> {
    return cache.get();
}

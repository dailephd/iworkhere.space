# Currency Converter

This unpublished v0.9.0 converter uses ECB euro reference rates. The server validates a
size-bounded UTF-8 daily XML response and keeps a per-instance snapshot cache
with a single acquisition in flight. Freshness follows the TARGET publication
calendar at 17:00 Europe/Berlin. A usable snapshot can cover up to three missed
publications. The tool discloses the source, publication date, acquisition time
and freshness.

The browser requests the shared snapshot through the fixed same-origin
endpoint `/api/currency-rates`. Amounts and selected currencies stay in the
browser. Conversion uses exact rational arithmetic through the existing
converter arithmetic owner, with exact or rounded result disclosure.

The initial and Reset selections are USD to EUR. Missing rates preserve the
selected currencies and disable conversion with a message for each affected
field. Reset clears local input and feedback while preserving the held rates
and any pending request. Swap exchanges the selected currencies, keeps the
amount and clears the old result and clipboard feedback. Refresh updates rate
availability without changing selections or automatically converting.

The server exclusively acquires `https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml`. The validated snapshot keeps rate values as exact decimal strings. Zero missed TARGET publications is `latest-expected`, one is `awaiting-update`, two or three is `stale`, and the fourth expires the snapshot. A provider failure can retain a still-usable last good snapshot. Cold or expired failure disables conversion. Cache state is process-local, and the browser has no persistent rate store. The receiver-safe fetch adapter calls `globalThis.fetch(input, init)`. The service worker bypasses the API. Rates are informational daily references.

The supported inventory is EUR, USD, JPY, CZK, DKK, GBP, HUF, PLN, RON, SEK, CHF, ISK, NOK, TRY, AUD, BRL, CAD, CNY, HKD, IDR, ILS, INR, KRW, MXN, MYR, NZD, PHP, SGD, THB and ZAR. A particular snapshot may omit a supported rate.

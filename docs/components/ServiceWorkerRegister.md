# Component: ServiceWorkerRegister

**Kind:** Component

<!-- section-id: representative-file -->
## Representative File

`src/component/layout/ServiceWorkerRegister.tsx`

This is the primary anchor file for the logical unit. It is the canonical reference for retrieval and context-pack consumers.

<!-- section-id: member-files -->
## Member Files

- `src/component/layout/ServiceWorkerRegister.tsx` [implementation]
- `src/app/sw.js/route.ts`, `src/app/sw.js/workerSource.ts` [served worker, v0.6.1 M4]

<!-- section-id: inferred-role -->
## Inferred Role

- Representative file: src/component/layout/ServiceWorkerRegister.tsx
- file-role: component
- extension: .tsx
- filename: PascalCase (ServiceWorkerRegister)
- path-segment: components
- Derived from single-file merged unit "ServiceWorkerRegister".
- Merge signals: single-file-unit

<!-- section-id: service-worker-policy -->
## Service worker policy (v0.6.1 M4, DEF-04)

`ServiceWorkerRegister` registers `/sw.js` in production only, with
`{ scope: "/", updateViaCache: "none" }`, and fails silently. It never reloads
the page, shows no update prompt and does not message the worker.

The worker is served by the route handler `src/app/sw.js/route.ts` from
`src/app/sw.js/workerSource.ts`, which owns the whole caching policy; there is
no `public/sw.js`, framework, second registration path or other cache family.

**Offline generation.** `npm run build` (`script/build.ts`) creates one random
generation per build (32 lowercase hex characters) and `next.config.ts` compiles
it into server code (`compiler.defineServer`); a production build without a valid
generation fails. It is stable across requests, restarts and replicas of one
artifact and differs between builds, including builds of identical source. The
document proxy sends it as `x-offline-generation`; `/sw.js` starts with
`var GENERATION = "<generation>";`, so each build is a byte-different worker
(`Cache-Control: no-cache`, worker CSP). The only cache is
`iworkhere-shell-g1-<generation>`.

**Lifecycle.** No `skipWaiting` and no `clients.claim`. A first visit stays
uncontrolled until its next navigation; a new deployment's worker installs and
waits while pages of the previous worker are open, and activates normally once
they are closed. Installation fetches `/` and `/discover`, verifies both, writes
an install record (`/__offline/install-record`, with a sequence one above every
recorded generation) and then the documents. A rejected installation writes and
deletes nothing. Activation deletes `app-shell-v1`, `iworkhere-shell-v*`,
malformed owned names and generation caches with a lower or missing install
sequence. It keeps newer generation caches and all unrelated names, and it keeps
everything when its own record is missing. Generations are ordered by install
sequence, never by name.

Requests are classified in this order:

1. Non-GET, cross-origin, `/api/`, Next RSC/prefetch/data (`RSC: 1`,
   `Next-Router-Prefetch`, `Next-Router-Segment-Prefetch`, `_rsc`,
   `/_next/data/`), any query-bearing URL, and `/robots.txt`, `/sitemap.xml`,
   `/ads.txt`, `/sw.js`, `/manifest.webmanifest`: network only, no cache read or
   write.
2. Same-origin HTML navigation: network first. A response is stored, keyed by
   its clean pathname, only as one coherent unit. It must be HTTP 200,
   non-redirected, `basic`, for that same path and `text/html`. Its
   `x-offline-generation` must equal the worker's. Its single CSP value must have
   exactly one `script-src` with exactly one nonce, and every body `nonce`
   attribute must equal that nonce. After a network failure only that pathname's
   stored page of this generation is replayed, re-checked, with the headers it
   was stored with; otherwise a plain-text 503 "not available offline", never
   another route or another generation's cache.
3. Allowlisted prefixes (`/_next/static/`, `/vendor/pdfjs/6.4.299/`,
   `/vendor/qpdf/12.4.2/`, `/examples/v0.4.3/`, `/examples/v0.4.4/`): cache first.
   Only complete same-origin non-HTML HTTP 200 responses are stored. These URLs
   are content-addressed or version-pathed, so one URL has one byte sequence in
   every build. A page that received another generation's document from this
   worker (bounded client-lineage map of 64 entries) uses the network only for
   its assets. Cached `turbopack-worker-` bootstrap responses are re-wrapped
   without a stored URL so warmed HEIC workers keep their own URL and fragment.
4. Everything else: network only.

Residual offline nonce reuse: a replayed document reuses the nonce it was
served with, because body and policy are one stored unit. The nonce is then
not fresh per response. It is still bound to that exact body, and only
same-origin, generation-checked documents are ever replayed.

Legacy interval: a browser that still runs the pre-M4 worker keeps that
worker's unchecked policy until the new worker activates. The new worker never
reads legacy caches and retires them on activation.

Tests: `script/serviceWorker.test.ts` (VM worker: classification, admission,
replay, install, retirement, lineage), `src/app/sw.js/route.test.ts`,
`script/build.test.ts`, `src/proxy.test.ts` (generation header, build-phase
config), `test/e2e/service-worker.spec.ts` (registration, cache keys, freshness,
offline fallback, legacy retirement, HEIC), and
`test/e2e/service-worker-transition.spec.ts` (scenarios A–K with retained real
artifacts behind a loopback router; see docs/TESTING.md). Cold-offline
operation is not guaranteed.

<!-- section-id: notes -->
## Notes

This document was generated from the Milestone 12 merged-unit ingestion pass.
It describes a logical unit that may span multiple source files. File-level detail is preserved in the member list above.
Manual review and updates are encouraged to add implementation details.

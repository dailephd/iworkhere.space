# API

This document defines the stable module contracts and extension points for this
platform.

It answers: what can safely be imported, extended, and relied upon across
boundaries.

All code must treat these definitions as contracts.
Violating them is an architectural breach.

---

## 1. What Is Public and Stable

The following are stable interfaces:

- **Tool registry contract** — the shape of a `ToolDefinition` and how tools are
  registered
- **Observability API** — `trackEvent`, `logEvent`, `captureError`
- **Storage API** — `storage.get`, `storage.set`, `storage.remove`
- **Metadata query API** — functions exported from `src/module/tool/metadata.ts`
- **SEO builder API** — `buildToolMetadata`, `buildCategoryMetadata` from
  `src/lib/seo.ts`
- **API route response contracts** — `/api/health`, `/api/log`, `/api/metric`,
  and `/api/observability/maintenance`; telemetry and persistence details are
  owned by `SCHEMA.md` and `OBSERVABILITY.md`

The following are internal and must not be imported across layers:

- Registry internals (direct `tool_definition_list` array access outside the
  registry module)
- Log provider implementations directly
- Analytics provider implementations directly

---

## 2. Tool Registry Contract

**Source:** `src/module/tool/registry.ts`

Every tool must be registered as a `ToolDefinition` with the following required
fields:

| Field | Type | Constraint |
|-------|------|------------|
| `id` | `ToolId` | Globally unique string across all tools |
| `slug` | `string` | URL-safe, lowercase, hyphen-separated; unique |
| `name` | `string` | Non-empty human-readable display name |
| `description` | `string` | One-sentence description |
| `category` | `ToolCategory` | One of the declared category values; see SCHEMA.md |
| `seo` | `ToolSeo` | Metadata for page generation; see SCHEMA.md |
| `capability` | `ToolCapability[]` | Subset of declared capability values; see SCHEMA.md |
| `Component` | `React.ComponentType<ToolComponentProp>` | The tool's React component |

Optional fields are documented in the [tool definition schema](SCHEMA.md#2-tool-definition-schema).

Rules:

- `slug` must be globally unique across `tool_definition_list`.
- `id` must be globally unique across `tool_definition_list`.
- A tool must not be registered more than once.
- `category` must be one of the declared `ToolCategory` values.
- No dynamic registration or reflection-based discovery.
- Every new tool must be explicitly imported and added to `tool_definition_list`.

---

## 3. Tool Metadata API

**Source:** `src/module/tool/metadata.ts`

This is the public query layer wrapping the registry. All consumers must use
these functions, not `registry.ts` directly.

| Function | Returns | Description |
|----------|---------|-------------|
| `getAllTool()` | `ToolDefinition[]` | All registered tools |
| `getToolSeoBySlug(slug)` | `ToolSeo \| undefined` | SEO data for a tool |
| `getAllToolSeo()` | `ToolSeo[]` | SEO data for all tools |
| `getAvailableCategory()` | `ToolCategory[]` | Distinct categories present in the registry |
| `getToolCount()` | `number` | Total registered tool count |
| `getAllTag()` | `string[]` | All distinct tags across registered tools, sorted |
| `getToolByTag(tag)` | `ToolDefinition[]` | Tools that declare the given tag |
| `getToolByPopularity()` | `ToolDefinition[]` | All tools sorted by descending `popularity` (missing popularity treated as 0) |

`getToolBySlug(slug)` and `getToolByCategory(category)` are exported by
`registry.ts` itself (see §2), not by `metadata.ts`. `metadata.ts` does not
re-export them.

Rules:

- All metadata queries must go through `metadata.ts`, not `registry.ts`
  directly, except `getToolBySlug`/`getToolByCategory` which are registry
  exports used directly by route handlers (see §5).
- No tool data may be hardcoded outside the registry.
- New query functions go in `metadata.ts`, not `registry.ts`.

---

## 4. Tool Component Interface

All tool components must implement `ToolComponentProp`:

```typescript
interface ToolComponentProp {
  toolId: ToolId;
  query?: Record<string, string>;
  setQuery?: (next: Record<string, string>) => void;
}
```

Rules:

- Tool components must declare `"use client"`.
- Tool components must be self-contained with no routing knowledge.
- Tool components must not import from `app/`.
- Tool components live in `src/module/tool/<category>/`.

The shared frame gives tools the query and URL-write callback. Individual tools
own whether to use the callback or storage. See the
[internal worker messages](SCHEMA.md#browser-local-worker-messages) for Regex
and both converters. They process content in-browser with dedicated workers.

---

## 5. Slug Routing Contract

URL structure: `/tool/[slug]`

Rules:

- `tool/[slug]/page.tsx` is a Server Component.
- It calls `getToolBySlug(slug)` and returns `notFound()` if the result is
  missing.
- It renders `ToolClientFrame` with the resolved tool definition.
- `ToolClientFrame` is responsible for mounting the tool component and syncing
  URL state.
- The page must export `generateMetadata` using `buildToolMetadata(tool.seo)`.

Category routing: `/category/[category]`

- Must call `getToolByCategory(category)` and `notFound()` if the result is
  empty.
- Must export `generateMetadata` using `buildCategoryMetadata(...)`.

No business logic or tool logic may live in `app/` pages.

---

## 6. Server vs Client Boundary Rules

| Component | Rendering |
|-----------|-----------|
| `app/**/page.tsx` | Server Component |
| `app/**/layout.tsx` | Server Component |
| `AppShell` | Server Component |
| `ToolClientFrame` | Client Component |
| All tool components | Client Component |
| `ThemeToggle` | Client Component |
| `VerticalNav` | Client Component |
| `ServiceWorkerRegister` | Client Component |

Rules:

- Pages must not be marked `"use client"`.
- Layouts must not be marked `"use client"`.
- Only Client Components may use browser APIs (`window`, `document`,
  `localStorage`).
- Client Components must be SSR-safe: no browser API access in module scope or
  in the render path.

For full layer responsibilities see `docs/architecture.md`.

---

## 7. Observability Contract

**Source:** `src/module/observability/`

Public API:

| Function | Purpose |
|----------|---------|
| `trackEvent(event, prop)` | Product metrics — tool usage events |
| `logEvent(message, meta?)` | System debugging — info-level log |
| `captureError(error, meta?, trackAsEvent?)` | Error logging with optional analytics emission |

Version 2 tool events use `{ toolId, slug }`: `tool_opened`,
`tool_interacted`, `tool_execution_attempted`, `tool_execution_succeeded`,
`tool_execution_failed`, `tool_calculation_ready`, `tool_result_copied`,
`tool_result_download_requested`, and `tool_mode_changed`. The mode value
stays out of the transport.

Version 2 workflow events use `{ workflowId }`: `workflow_opened`,
`workflow_interacted`, `workflow_execution_attempted`,
`workflow_execution_succeeded`, `workflow_execution_failed`,
`workflow_result_copied`, and `workflow_result_download_requested`.
Current workflows provide downloads as result actions.

`tool_executed` remains valid on version 1 ingress for historical clients.

Rules:

- Tools must only call `trackEvent` or `logEvent` from `@/module/observability`.
- Tools must never import from `@/module/analytics` or `@/module/log` directly.
- Error boundaries must use `captureError`.
- All observability calls must be non-blocking and must never throw.
- Adding a new event requires updating `AnalyticEventName` in
  `src/module/analytics/type.ts` first.

---

## 8. Storage Contract

**Source:** `src/lib/storage.ts`

Public API:

| Function | Signature | Description |
|----------|-----------|-------------|
| `storage.get<T>(key)` | `(key: string) => T \| null` | Read and deserialize |
| `storage.set<T>(key, value)` | `(key: string, value: T) => void` | Serialize and write |
| `storage.remove(key)` | `(key: string) => void` | Delete key |

Rules:

- No direct `localStorage` calls outside `src/lib/storage.ts`.
- All storage calls are SSR-safe: they are no-ops when `window` is undefined.
- JSON serialization is handled internally by the adapter.
- The storage backend is swappable without changing consumer code.

Declared storage keys and their value types are documented in SCHEMA.md.

---

## 9. Error Boundary and Error Capture Discipline

**Source:** `src/component/tool/ToolErrorBoundary.tsx`

- Every tool is wrapped in `ToolErrorBoundary` inside `ToolClientFrame`.
- `ToolErrorBoundary` calls `captureError(error, { toolId, componentStack })`
  automatically on render failure.
- It renders a user-friendly fallback with a "Try again" action.
- No tool component may catch and silently swallow errors.
- Explicit `try/catch` blocks at architectural boundaries must call
  `captureError`.

---

## 10. API Route Contracts

### POST /api/log

Accepts only the safe diagnostic projection sent by `RustLogProvider`. Its
sanitized logging allowlist and exact accepted response behavior are documented
in [Observability](OBSERVABILITY.md). This endpoint is diagnostic-only; it does
not write durable measurements.

### POST /api/metric

Tool and workflow lifecycle producers send version 2 events through the existing
analytics provider with canonical identity and the current activity context.
The endpoint continues accepting historical version 1 requests.

Unversioned requests retain version 1 semantics. Version 2 requires a fixed
activity context and permits canonical tool and workflow lifecycle events.
The server supplies deployment and traffic classification. A 204 response
also covers disabled persistence.

Accepts the bounded, exact discriminated measurement payload documented in
[SCHEMA.md](SCHEMA.md). It is the only durable metrics ingestion route. With
persistence disabled, it records the safe operational event and returns without
connecting to Neon.

### GET /api/observability/maintenance

Vercel Cron maintenance route. It requires `Authorization: Bearer CRON_SECRET`
and performs the schema-owned daily rollup and safe retention operation. See
[Observability](OBSERVABILITY.md) and [database ownership](../database/observability/README.md).

### POST /api/support/report

Anonymous user reporting intake (v0.4.2 Batch 1). Node.js, dynamic, never cached; the service worker bypasses all `/api/` paths, so
submissions are never cached or queued offline. The body must be `application/json`, at most 16 KiB, and use the exact versioned
contract in [SCHEMA.md](SCHEMA.md); unknown top-level fields are rejected.

| Status | Body | Meaning |
| --- | --- | --- |
| `201` | `{ schemaVersion: 1, reportId, receivedAt }` | Durably committed (or the original receipt for a repeated idempotency key). `reportId` is an opaque `SR-…` reference. Server receipt time is authoritative. |
| `400` | `{ error: "invalid_request", fieldError? }` | Malformed JSON, wrong content type, unknown or invalid fields, unregistered tool, query/hash in the pathname. Field codes only; values are never echoed. |
| `403` | `{ error: "forbidden_origin" }` | Cross-site `Sec-Fetch-Site` or foreign `Origin`. |
| `409` | `{ error: "idempotency_conflict" }` | The idempotency key was already used with different content. |
| `413` | `{ error: "payload_too_large" }` | Body exceeded 16 KiB (declared or streamed). |
| `429` | `{ error: "challenge_failed" \| "rate_limited" }` | The Turnstile token was rejected, or the global intake ceiling was reached. |
| `503` | `{ error: "unavailable" }` | Persistence, the challenge verifier or required configuration is unavailable. No report id is ever returned. |

Same-origin header checks are not authentication or rate limiting. Independent controls are server-side Turnstile verification (a
missing secret fails closed; the token is never stored or logged), the IP-free global ceiling, and the external Vercel Firewall rules
documented in [Deployment](DEPLOYMENT.md). Repeating the request with the same `idempotencyKey` and content returns the original
receipt and creates no second report or job.

### POST /api/contact

General contact intake (v0.4.3 Batch 4). Node.js, dynamic, never cached (`Cache-Control: no-store`); the service worker bypasses all
`/api/` paths. It is independent of reporting: no database, no GitHub issue and no `/api/support/*` call. Owner and full contract:
[ContactEmail](modules/ContactEmail.md). The body must be `application/json`, at most 64 KiB (counted while streaming), with only
`senderEmail`, `title` (<= 200), `message` (10-10,000) and the honeypot `companyWebsite`; unknown fields are rejected. A same-origin
`Origin` header is required.

| Status | Body | Meaning |
| --- | --- | --- |
| `200` | `{ ok: true }` | The provider accepted the message for delivery. This is not a delivery or inbox-placement guarantee. A filled honeypot also answers `200 { ok: true }` and sends nothing. |
| `400` | `{ ok: false, error: "invalid_request" }` or `{ ok: false, error: "invalid_field", field }` | Malformed JSON, wrong content type, non-object body, unknown or mistyped fields, or a field failing validation. Only the field name is returned, never its value. |
| `403` | `{ ok: false, error: "forbidden" }` | Missing, foreign or cross-site `Origin`. |
| `413` | `{ ok: false, error: "too_large" }` | Body exceeded 64 KiB (declared or streamed). |
| `502` | `{ ok: false, error: "delivery_failed" }` | The provider refused, failed or timed out. Never reported as success. |
| `503` | `{ ok: false, error: "unavailable" }` | `RESEND_API_KEY`, `CONTACT_TO_EMAIL` or `CONTACT_FROM_EMAIL` is missing (fails closed). |

Responses never contain environment-variable names, tokens, provider bodies or visitor values. The Origin check is not authentication
and not rate limiting; production activation requires a verified deployment-level rate limit (see [Deployment](DEPLOYMENT.md)).

### GET|POST /api/support/deliver

Support delivery worker. Requires `Authorization: Bearer CRON_SECRET` (timing-safe comparison); an unauthorized or unconfigured call
returns `401` and performs no work. It claims up to five due outbox jobs, delivers the private GitHub issue, operator email and
consented contact receipt, and answers `200` with counts only (`claimed`, `delivered`, `retried`, `dead`, `purged`) or an empty
`503`. `purged` is true only when `SUPPORT_RETENTION_ENABLED=true`. Vercel Cron issues `GET`; `POST` allows manual invocation. No
schedule is configured in `vercel.json` by this change; see [Deployment](DEPLOYMENT.md).

### GET /api/health

Response:
- `200 OK` — service is reachable

No response body required.

---

## 11. Service Worker Contract

**Source:** `src/app/sw.js/route.ts` and `src/app/sw.js/workerSource.ts` (v0.6.1 M4)

- The service worker is registered only in production via
  `ServiceWorkerRegister` (`scope: "/"`, `updateViaCache: "none"`).
- It must not be registered in development mode; there `/sw.js` answers 404.
- `GET /sw.js` returns `application/javascript; charset=utf-8` with
  `Cache-Control: no-cache` and the worker CSP. The body starts with
  `var GENERATION = "<32 lowercase hex>";`, the build's offline generation, which
  documents also send as `x-offline-generation`.
- Navigation requests use network-first; a document is stored and replayed only
  for its own path, generation and nonce policy.
- Allowlisted static assets use cache-first with network fallback.
- API routes (`/api/*`), RSC/prefetch/data and query-bearing requests are never
  cached.
- The SW never calls `skipWaiting` or `clients.claim`: a new generation waits
  until the previous generation's pages close, then retires older owned caches.

---

## 12. Stability and Versioning Policy

The following are treated as stable contracts:

- `ToolDefinition` field names and types
- `ToolComponentProp` interface
- Observability function signatures (`trackEvent`, `logEvent`, `captureError`)
- Storage function signatures (`storage.get`, `storage.set`, `storage.remove`)
- Analytics event names
- API route request and response shapes

Breaking changes require:

- Updating this document
- Updating SCHEMA.md
- Updating `docs/architecture.md` if layer boundaries are affected
- Explicit communication in the PR description

No silent interface changes.


## Diagnostic hotfix

POST /api/log accepts bounded redacted messages plus optional strict client ErrorDiagnostic. It returns empty 204 after structured logging and optional fail-safe diagnostic persistence; 400 for invalid/oversized body and 403 for inconsistent origin checks. Metrics ingestion stays separate. Next onRequestError invokes the same server sink without an HTTP diagnostic route.

## Browser-local processing is not an API (sitewide redesign candidate)

Tool processing and the four workflows (`/workflows/*`) run in the visitor's browser through the dispatcher in `src/module/workflow/runner.client.ts` and the existing PDF, image and HEIC processors. There is no file-upload or file-processing endpoint. The only application endpoints remain those documented above (logging, metrics, maintenance and support). The `/workflows/*` and `/guide` URLs are pages, and `/guide/<slug>` for the four legacy slugs answers with HTTP 308 to `/workflows/<slug>`.
## Private observability MCP report

The existing `observability_report` tool accepts `{ "schemaVersion": 1,
"range": "30d" }` or `{ "schemaVersion": 2, "range": "30d", "trafficFilter":
"external" }`. Ranges are `24h`, `7d`, `30d`, `90d`, `180d`, `1y`, and `all`.
Version 2 requires `external`, `internal`, `automated`, `unknown`, or `all`.
Both schemas reject extra fields and retain the 16 KiB request, 24 KiB aggregate
and 64 KiB MCP envelope limits. Version 1 preserves legacy `tool_executed`
counts. Version 2 adds filtered lifecycle counts, rankings, acquisition,
coverage, and independent analytics availability under the existing
`reporting:read` scope and enrollment requirements.

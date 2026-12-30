# TESTING

## Application integrity checks

Native tests compare the live catalog with independent acceptance inventories and check operation metadata, search, icons, guidance and Guide reachability. The CI contract ties browser journeys to existing ordinary-lane specifications. Each public operation requires an existing browser case that exercises it. Add operation coverage when adding a public capability. Browser reports provide the execution evidence for these cases.

`sitewide-guide.spec.ts`, `task-guides.spec.ts` and
`sitewide-workflow.spec.ts` exercise finder routes, destination controls and
browser-local file operations. The PDF pages for slides ZIP test compares
members with the individually downloaded PNG or JPEG files. Run production
robots and final script delivery assertions against the compiled application.
Wrapped Guide choices check the label position against the control's content edge.

## v0.11.0 integrated acceptance

At the historical private-candidate checkpoint, the sealed standalone candidate passed 73 targeted browser checks and 193 focused unit tests. Earlier evidence covered unchanged behavior. The checkpoint required a later 12 MP editable process working-set measurement; backing-buffer and undo accounting do not establish working set. This checkpoint alone does not establish the measurement outcome. The v0.11.0 release was published on 2026-12-25; see [project status](project-status.md#v0110-image-conversion-and-photo-preparation) for exact-commit hosted validation and deployment records.

The telemetry browser lane exercises the privacy preference across document
reloads and distinguishes canonical route transitions from calculator query
updates. The isolated PostgreSQL 17 observability smoke tests versioned
ingestion, traffic filters, legacy compatibility, atomic migration replay and
the existing rollup and retention invariants with synthetic data.

## v0.6.1 M6 test reliability, coverage and verification integrity

### Waits

A browser journey that types or chooses files first calls `waitForHydration`
(`test/e2e/support/hydration.ts`): server HTML already shows controls and default
results, but input made before React attaches is ignored. A journey that starts
load-dependent work waits for the application's own completion signal, bounded by
the test timeout. Do not add retries, sleeps or a larger global timeout.

Image Resizer and Images to PDF keep their file inputs disabled until their
own React controls hydrate. Use `waitForFileInput` before automating selection
on these routes because `setInputFiles` can act on a disabled input. The guide
suite holds the client scripts to verify the initial disabled state, then uses
the native file chooser to verify keyboard access, invalid-file recovery and
successful selection after hydration.

### Modifier-clicked new tabs (CI-R1, DEF-21)

Open a tool in a new tab with `openToolPopup`
(`test/e2e/support/providerNewTab.ts`). A bare `context.waitForEvent("page")`
around a Ctrl/Meta-click is unreliable with Playwright 1.63.0 and headless
Chromium: the new tab's navigation can start before its renderer has applied
Playwright's DevTools setup, and events fired in that gap are lost.

- A lost frame navigation: no `page` event, so the wait runs to the test timeout
  ([PR #76 job 149257265356](https://github.com/dailephd/iworkhere.space/actions/runs/48576203546/job/149257265356);
  the exact-commit retry passed).
- A lost request event: the intercepted stylesheet is paused and never resumed,
  the document stays `loading` with no `body`, and `DOMContentLoaded` never
  stamps the document marker
  ([PR #77 job 149380040772](https://github.com/dailephd/iworkhere.space/actions/runs/48610170502/job/149380040772)).

Both artifacts and a local protocol log show this. On the unchanged tests the
JWT Decoder journey failed 2 of 40 mobile repetitions. The application was not
at fault and the document marker was not changed.

The helper holds the browser's own navigation request until the new tab's
initial blank document, which runs context init scripts only after that setup,
requests a beacon. This waits for a signal, not a duration. Without the beacon
the navigation is aborted after 10 s and the helper fails. The native click,
single-tab, referrer, opener, document-identity and ad-free assertions are
unchanged. `new-tab gate control` covers refusal and release;
`document marker controls` also cover repeated observation, a second tab at the
same URL and reload.

The corrected journey passed 50 of 50 repetitions in each browser project
locally. That is observed stability, not proof. The gate relies on the ordering
of Playwright's tab setup, so re-run the repetitions after a Playwright upgrade.

### Windows loopback mitigation (DEF-09)

On win32, when the base URL is loopback, the global setup adds
`TcpPortRandomizationWin` to Playwright's own `--disable-features` list and
passes the merged switch to every launch. Chromium honors only the last such
switch, so appending a bare switch would discard Playwright's defaults;
`browser-launch.spec.ts` checks the effective command line. The run prints
`E2E Windows loopback mitigation: on` or `off`.
`E2E_DISABLE_TCP_PORT_RANDOMIZATION_WIN=false` runs without it for diagnosis.
Linux, macOS and non-loopback targets are unaffected. A pass with the mitigation
does not describe default Windows behavior. An `ERR_NO_BUFFER_SPACE` failure is
still a failure. Remove the mitigation when the installed Playwright disables the
feature itself (upstream 1.65.0 does; this repository is on 1.63.0).

### Hermetic unit environment (DEF-27)

Vitest sets `NODE_ENV=test` and removes application and deployment variables
inherited from the shell (`test/setup/`). A test that needs a value stubs it.
`script/ambientConfiguration.test.ts` fails when production source reads a
variable the pattern list does not cover.

### Configured browser lanes

`npm run test:e2e:lane -- <name>` removes inherited configuration, builds and
runs the lane's specifications (`script/e2eLane.ts`). It overwrites `.next`, so
run lanes one at a time and rebuild afterwards.

| Lane | Configuration | Hosted job |
| --- | --- | --- |
| ordinary (`npm run test:e2e`) | default build | E2E `e2e` |
| `support-only` | support entry enabled | E2E `e2e-support` |
| `adsense` | AdSense | E2E `e2e-provider` |
| `preview` | AdSense requested, `VERCEL_ENV=preview` | E2E `e2e-provider` |
| `support-providers` | support with AdSense requested | E2E `e2e-provider` |
| `discovery-enabled` | AdSense and telemetry transport, no persistence | E2E `e2e-provider` |
| transition (`npm run test:e2e:transition`) | v0.6.0 and three current builds | E2E `e2e-transition` |

Every lane keeps the provider isolation boundary: no live provider is contacted.
The transition command needs the v0.6.0 commit in local history and writes its
artifacts under `.my-dev-kit-workflow/transition-artifact/`. Dashboard
`test:runtime` and `test:visual` run in the Dashboard workflow.

### Acceptance inventory and contracts

`test/acceptance/inventory.ts` states by hand what the product contains (routes,
titles, utilities, categories, workflows, redirects, advertising denial, Guide
branches, value examples, appearances). Never derive it from a registry.
`test/acceptance/ownership.ts` states which lane executes each specification and
skip, and which specification drives each utility. `script/acceptanceInventory.test.ts`
and `script/ciContract.test.ts` enforce both, along with pinned actions,
read-only permissions, uniquely named uploads that run on failure, required
commands and reporters. Adding a utility, specification, skip or workflow step
means updating these files. These tests show what is configured to run; only a
hosted run shows that it passed.

## v0.6.1 M5 shared clipboard lifecycle (DEF-11) and mobile acceptance (DEF-14)

- `src/component/tool/useClipboardResult.test.tsx`: the hook with a deferred
  clipboard fake and synthetic sentinel text. It covers current success and
  failure, permission denial, a missing API, a synchronous throw, the
  synchronous native call, invalidation before settlement, unmount, remount,
  StrictMode, out-of-order attempts for one target and across targets, and
  telemetry exceptions. Telemetry, captured errors and storage are inspected
  for content.
- `src/module/tool/clipboardConsumer.test.tsx`: every one of the 13 consumers
  through its real component. Each target's exact payload is checked against an
  independent expectation. The test covers the tool's own success and failure
  feedback, the fixed failure report, and stale success and failure after each
  applicable edit, mode change, result replacement, Reset (and Html's download)
  and unmount. It also covers out-of-order attempts, remount and copy without a
  result. A table test pins the consumer set.
- Negative controls (local evidence, not committed): the 12 pre-M5 consumer
  files, restored temporarily and byte-identically, fail 69 of the consumer
  tests (every consumer fails at least one). Removing the hook's generation or
  attempt check fails 121 and 16 tests.
- `test/e2e/v061-clipboard-lifecycle.spec.ts`: the production build with real
  Chromium clipboard writes. It covers direct load, multiple result fields,
  Reset, worker-produced output, and client and tool-to-tool navigation. It
  also covers a copy still pending during navigation or reload (a pass-through
  gate delays only the settlement of the issued native write), rejection with
  only the fixed diagnostic, and warmed offline copying. Readback in the harness
  checks the exact payload. Windows stores clipboard text with CRLF, so readback
  there is compared in that representation, and the written argument is
  compared exactly.
- DEF-14 physical iPhone/Android acceptance is not automated. Viewport emulation
  (`mobile-chromium`) is supplementary evidence only.

## v0.6.1 M4 service-worker lifecycle and deployment consistency (DEF-04)

- `script/serviceWorker.test.ts`: the served worker (`buildWorkerSource`) in a VM
  with an in-memory Cache Storage whose responses keep type, URL and redirect
  flag. It covers:
  - network-only classes, document admission (generation, single nonce policy,
    body nonces, status, redirect, type, path, content type) and same-path
    same-generation replay;
  - installation that writes nothing on failure and orders install sequences;
  - retirement by install sequence (never by name) that keeps newer and
    unrelated caches;
  - foreign-page asset bypass, the lineage bound, and the bootstrap rewrap;
  - no `skipWaiting` and no `clients.claim`.
- `script/build.test.ts`, `src/app/sw.js/route.test.ts`, `src/proxy.test.ts`:
  - the generation format and a new generation per build;
  - byte-stable worker per generation, `no-cache`, and 404 without a
    generation;
  - the `x-offline-generation` document header;
  - `next.config.ts` refuses a production build without a valid generation and
    embeds it only through `compiler.defineServer`.
- `test/e2e/service-worker-transition.spec.ts` (ignored unless
  `E2E_TRANSITION_ROOT` names retained standalone artifacts `generation-a`,
  `generation-b`, `generation-c` and `legacy`):
  - Playwright starts `test/e2e/support/generationRouter.ts`, a loopback router
    on `127.0.0.1:3200` with control port 3299. It forwards only to the active
    artifact's own `node server.js`, runs at most two artifact servers, gives
    them a decoy runtime generation, and can strip `/discover`'s policy to
    produce a failed installation.
  - Scenarios A–K run with real workers, Cache Storage and tabs in one context
    per scenario. Tags select lanes: `[identity]` (A, B), `[transition]`
    (C–G, J, K), `[rollback]` (H) and `[legacy]` (I).
  - Lifecycle is viewport-independent, so the lanes run
    `--project=desktop-chromium`.
  - Generation b must be built with a temporary Calculator witness attribute
    (`data-transition-witness`) so its resources are attributable. Restore the
    source byte-identically afterwards.
- `script/containerSmoke.ts` checks that the packaged worker and documents name
  the same generation, plus `no-cache`, the worker policy, the document nonce
  policy and byte stability.

## v0.6.1 M3 catalog loading isolation (DEF-03)

- `src/module/tool/componentRegistry.client.test.ts`: independent binding parity. An
  oracle table of id, module and export proves every registered id has exactly one
  correct binding and no orphan binding exists, including a swapped binding that keeps
  the key set intact.
- `src/module/tool/toolLoadingBoundary.test.ts`: permanent architecture guard. No
  metadata-only consumer (pages other than the tool route, layout, sitemap, scripts and
  catalog modules) may reach a tool implementation or the resolver, directly or
  transitively; type-only imports are exempt. It includes negative controls.
- `src/component/tool/ToolClientFrame.binding.test.tsx`: an unbound id and a rejected
  implementation load both reach `ToolErrorBoundary`; the injected-component seam is
  kept; tool-open telemetry fires once.
- `test/e2e/catalog-loading.spec.ts`: catalog routes receive no tool implementation and a
  tool route receives only its own (module witnesses, desktop and mobile).
- `test/e2e/m3-measure.spec.ts`: measurement harness, skipped unless `M3_MEASURE_DIR` is
  set. It records resources, timing and CSP events and asserts nothing about size.
- Qualification targets (recover the 36,956-byte growth and cut median non-tool decoded
  JavaScript by 10%) are recorded in the plan, not asserted in CI.

## v0.6.1 M2-R2 provider isolation in automated E2E (DEF-28)

Automated browser acceptance never contacts a live advertising, support or
other external provider. Every Playwright test runs inside two boundaries:

- **Network boundary.** `playwright.config.ts` `globalSetup`
  (`test/e2e/support/networkBoundary.setup.ts`) starts a loopback
  deny-by-default proxy (`networkBoundary.ts`) and points every Chromium launch
  at it through the launch `proxy` option. Loopback hosts (the application and
  local fixture servers) bypass it. The proxy has no forwarding code: plain
  HTTP gets 403 with `x-e2e-network-boundary: denied`, CONNECT is refused before
  TLS, and only host, port, method and query-free path are recorded. Windows
  proxy, DNS, firewall and certificate settings are untouched. Each worker
  proves with a canary request that its browser is routed through the proxy,
  and a run fails at teardown if any non-canary request reached it
  (`test-report/e2e/<RUN_ID>/network-boundary.json`).
- **Browser boundary.** `test/e2e/support/fixture.ts` exports `isolatedTest`
  (boundary only, for specs with their own console policy) and `test` (boundary
  plus the zero console-error, page-error and hydration contract). Both install
  a context route before the first navigation. It fulfills only the lane's
  exact loader URLs with local doubles (`providerIsolation.ts`; the Turnstile
  double stays in `turnstileWidget.ts`) and aborts and records every other
  non-loopback request. A test fails on any blocked request and on any request
  that escaped to the network boundary during it.
- **Lanes.** `test/e2e/support/providerLane.ts` resolves the lane from the
  existing variables (`E2E_ADS_ENABLED`, `E2E_SUPPORT_RUN`,
  and preview from `NEXT_PUBLIC_ADSENSE_ENABLED` with a non-production
  `VERCEL_ENV`). Inconsistent combinations throw. The global setup compares the
  lane with what the server serves (CSP `script-src` and whether an eligible
  tool renders the AdSense loader) and refuses to run on a mismatch. Specs skip
  according to the provider configuration identified by `lane.id` and its
  capabilities.
- **Rules for specs.** Import `test` or `isolatedTest` from `./support/fixture`,
  never the base `@playwright/test` `test`. Make extra contexts only with the
  `createIsolatedContext` fixture. A spec's own catch-all route ends with
  `route.fallback()` for destinations it does not own, so the boundary still
  records them; `route.continue()` to a non-loopback host is refused by the
  network boundary.
- **Controls.** `test/e2e/provider-isolation.spec.ts` proves both boundaries in
  every lane: proxied worker and ad-hoc browsers, an unguarded positive control
  that reaches a local sentinel, refused HTTP, HTTPS, image and `fetch`
  attempts, an unisolated manual context, pages, popups and navigations, a
  conflicting broad `continue()` route, per-lane loader tables, lane resolution,
  and a served-identity mismatch. It checks all 45 tool routes against the
  AdSense inventory, covers the ordinary non-tool route families,
  and records rendered tool instructions and guide topics. The AdSense
  eligibility spec uses a synthetic Calculator value to verify same-document
  loader access and exercises four eligibility transitions, including an
  online service-worker navigation and same-path query and hash changes.
- **Not covered.** Requests a service worker makes itself may bypass Playwright
  context routes; they still go through the network boundary. Docker-dependent lanes
  (`test:support-e2e` database journeys, Reporting `test:permissions`) need a
  running Docker engine and use disposable PostgreSQL containers.

## v0.6.1 M2-R1 document nonces and worker policy (DEF-02)

Owners: `test/e2e/security-headers.spec.ts`, `src/proxy.test.ts` (public proxy policy
shapes and the `next.config.ts` worker policy), `src/app/layout.test.tsx`,
`dashboard/src/lib/dashboard.test.tsx`, `reporting/src/proxy.test.ts` and both
runtime smokes. The M2 rules below still apply, with these additions:

- **Nonces.** Two requests for the same document carry different 16-byte
  nonces. Every `<script>` tag in each body carries that response's nonce. A
  caller-supplied `x-nonce` or policy request header never appears in the
  response. The layout test renders the theme script with the proxy nonce, and
  without one when the value is missing or malformed.
- **Injection controls.** Injected markup (an inline script, a cross-origin
  script and an `onerror` handler in the served HTML) never runs under any
  provider policy. In builds without `'strict-dynamic'`, scripts created
  through DOM APIs with no nonce or a wrong nonce never run, while one with the
  page nonce does. In AdSense builds a separate test records that such scripts
  inherit trust (the `'strict-dynamic'` residual).
- **Worker policy.** A probe worker served with the real bootstrap's response
  headers checks the policy. Inside it, `eval` and `new Function` throw, a
  cross-origin `importScripts` and `fetch` fail without reaching the control
  server, a same-origin request works and WebAssembly compiles. Blob and data
  URL workers created by a page are refused. The real HEIC, QPDF, pdf-lib,
  PDF.js and text workers run their existing journeys.
- **Before M2-R1.** On the M2 configuration, 14 of these tests fail (lane
  `v061-M2-R1-baseline`).

## Image Converter animation and multipage regression

`test/e2e/image-converter.spec.ts` covers Basic conversion, Extended formats,
Animation and Multipage images through the existing provider-isolated fixture.
Its downloads are checked with independent frame, pixel, timing, page or
archive readers as appropriate. The image unit suites cover admitted containers,
limits, timing, sample layout and worker-message contracts. The Image Resizer
browser suite protects shared geometry and source behavior. Default-state
Observer captures document rendered structure. Interactive Playwright assertions
exercise themes, downloads and cancellation.

For local browser tests against a running development server, set
`E2E_BASE_URL` to its loopback origin and set a unique `E2E_RUN_ID` before
running the Converter and Resizer specs. The provider-isolation fixture still
applies. Production CSP, emitted assets and offline operation use separate
production-runtime checks.

`VITEST_RUN_ID` selects the public app's report directory under `test-report/`.
Vitest generates an ID when the variable is unset. The QPDF warning case records
its evidence in the same campaign under `qpdf/warning-evidence.json`.
`IWORKHERE_TEST_SCRATCH_ROOT` optionally directs temporary module copies to
a directory inside `.my-dev-kit-workflow/tmp/`. The default QPDF module copy
lives under `.my-dev-kit-workflow/tmp/test-runs/<run-id>/qpdf/`.

## v0.6.1 M2 response security headers (DEF-02)

Owners: `test/e2e/security-headers.spec.ts` (public app),
`dashboard/script/runtimeSmoke.ts` (`npm --prefix dashboard run test:runtime`) and
`reporting/script/runtimeSmoke.ts` (`npm --prefix reporting run test:runtime`). Expected values
are written independently of the `next.config.ts` files.

Run `npm run test:security` for the focused Public, Dashboard, and Reporting
security suites. Each suite writes its standard Vitest reports under its own
`test-report` directory. The separate real PostgreSQL permission checks,
runtime smoke tests, and browser isolation gates still apply.

- **Header surface.** These responses are checked:
  - pages, 404s and a 308 redirect
  - `/api/health`, robots, sitemap, manifest, `ads.txt` and `sw.js`
  - hashed JS and CSS chunks, the PDF.js worker and the QPDF WASM

  Each must carry exactly one enforced policy with no duplicate directives and
  no report-only header, plus the exact `nosniff`, `X-Frame-Options`, referrer
  and permissions values, and no application HSTS. Content types and immutable
  caching are kept.
- **Provider modes.** The expected policy follows the existing lane variables:
  `E2E_ADS_ENABLED` and `E2E_SUPPORT_RUN`. Build and runtime must use the same variables.
- **Negative controls.** These use `isolatedTest` (their own console policy), against a
  cross-origin loopback control server. The resource must be blocked by the
  browser itself, not only refused inside `page.evaluate`. A security-policy
  violation must be recorded, and the control server must never receive the
  request. The controls cover:
  - a script
  - a `fetch`
  - framing by another origin
  - `eval` and `new Function`, run from a page timer, because code run
    synchronously by DevTools is exempt
  - `<base>`
  - a form submission
  - an `<object>`

  The positive controls are a reachable control server and a same-origin
  request. An injected inline script still runs, which documents the
  `'unsafe-inline'` limitation.
- **Before M2.** All header and blocking tests fail against the pre-M2
  configuration (lane `v061-M2-baseline`).

## v0.6.1 M1 missing-resource metadata coverage (DEF-01)

Owners: `src/lib/seo.test.ts`, `src/app/layout.test.tsx`,
`src/app/not-found.test.tsx`, `src/app/category/[category]/page.test.ts`,
`src/module/content/taskGuide.test.ts` and
`test/e2e/site-title-navigation.spec.ts`.

- Unit: `buildNotFoundMetadata()` is exactly the not-found title plus
  `robots: { index: false, follow: false }` in Vercel production, generic
  production, preview, Vercel development and local development, and carries no
  canonical, description or social field. Valid tool, category and page builders
  keep the production/preview/development robots boundary. Root metadata keys
  are exactly `manifest`, `metadataBase` and `other`. The Home title stays
  protected in `src/app/page.test.tsx`.
- Browser: for `/no-such-page`, `/tool/xyz`, `/category/xyz`, `/guide/xyz` and
  `/workflows/xyz` — direct HTTP 404 with the HTML parsed in a JavaScript-
  disabled page; direct navigation and reload after hydration; actual App Router
  client navigation through `window.next.router.push` from a valid page, then
  back and forward; and client navigation from the missing resource to a valid
  page. Seven deeper and malformed paths are also covered.
- Robots evaluation uses normalized exact tokens across every robots and
  googlebot meta element and any `X-Robots-Tag` header. A missing resource must
  include `noindex` and `nofollow` and no `index`, `follow` or `all`. Negative
  controls prove rejection of `index, follow` beside `noindex, nofollow`, and
  of `noindex, follow`. A mutation recorder fails the test if any affirmative
  directive is inserted or rewritten at any point, including streamed metadata.
- Synchronization is state-based: hydration (the Themes control enables), no
  pending streamed Suspense boundary, then the expected document title.
- All 48 sitemap URLs assert the exact production robots tokens (`index`,
  `follow`), or `noindex`, `nofollow` when `VERCEL_ENV` is `preview` or
  `development` for both the build and the server.

## v0.6.0 acceptance structure and reliability (B1-F1, B4)

Canonical Playwright settings are one worker and zero retries
(`playwright.config.ts`); these were not changed.

Frontend acceptance is split by appearance. Original Light uses executable
Frontend Observer checks plus Playwright. Original Dark and One Dark use
detailed executable Playwright assertions on the selected theme. All thirteen
appearances have Playwright functional coverage. There are no dark-theme
Observer captures: Observer 0.10.1 state metadata is declarative and does not set
application state. Its candidate requirements were limited to visibility,
not-clipped, width bounds and document width (catalog-growth comparisons also use
`property-increases` for main height and footer position, with horizontal and
size protections kept). New routes used a two-stage method: a post-creation
observation, which is not a pre-edit baseline, then an executable check.
Observer observations of an empty page do not prove calculation correctness;
populated, error and long-output states are verified by Playwright.

- `v060-heavy-runtime-isolation.spec.ts`: cold routes receive no HEIC or
  Markdown / HTML engine, and real operations prove delivery in their workers.
  Reported 8/8.
- Advertising journeys in `v060-catalog-privacy.spec.ts` wait for the document
  stamp and hydration signal and re-check non-execution after network idle. The
  earlier failures (filled before hydration, identity read before
  DOMContentLoaded) are preserved in the batch evidence. The controlled lane then
  passed 10/10 three times. It uses a stub; real ad delivery is not verified.
- Merge PDF 10-file limit: one timing failure under 4 workers; three canonical
  runs passed 8/8. The precise cause was not established.

## v0.7.0 B5 integrated validation and B6 audit coverage

`src/module/tool/converter/converterBound.test.ts` (11 tests, test-only, imports
the five domain modules and no production arithmetic) converts every ordered
pair (9, 144, 100, 25 and 144 = 422) at the largest and smallest accepted input
and asserts success, at most 48 integer and 100 fractional digits and no zero
shown for a nonzero input; its limits are frozen specification values, not
production constants. `v070-catalog-privacy.spec.ts` adds the cross-tool
journey (the five converters in one context, then Length), with a lane-aware
document assertion: one document without advertising, a fresh document per
cross-path navigation in the AdSense lane. `test/telemetry/tool-open.spec.ts`
adds the matching identity-only journey. `catalog-loading.spec.ts` witnesses that
the shared arithmetic and ConverterForm are absent from catalog and unrelated
routes and present on the five converter routes, and `m3-measure.spec.ts`
records converter route weights (no matched baseline, so no regression claim).

The B6 audit re-executed ten inventory and contract suites (406 tests, RUN_ID
`2026-12-11T22-18-18-189Z-56020646`) and reused the B5 verification; it ran no
browser lane. The final AdSense lane run did not pass cleanly (see the
plan watch list), so complete provider-lane
qualification belonged to the pre-release readiness workflow, which passed the
provider lanes on candidate `639b5a66` (see [CI/CD](CI_CD.md#v070-release-gates)).
The DEF-21 watch item stays open.

## v0.7.0 B1 Temperature Converter coverage

`converterArithmetic.test.ts` and `temperatureConverter.test.ts` own the
grammar, bounds, exact and rounded display, all nine unit pairs, absolute-zero
boundaries, missing `BigInt` and an independent fraction oracle. Local mutation
controls (reversed ratio, wrong Celsius or Fahrenheit offset, removed
absolute-zero check, early rounding) each made the domain tests fail.
`TemperatureConverterTool.test.tsx` uses the real domain module.
`toolLoadingBoundary.test.ts` additionally rejects any metadata import that
reaches into a tool implementation directory, including pure domain modules.

Browser acceptance: `v070-temperature-converter.spec.ts` (journey, validation,
keyboard, exact copy, four viewports, theme change, search and Guide),
`v070-catalog-privacy.spec.ts` (catalog, privacy, advertising isolation; also in
the provider lanes) and `v070-offline.spec.ts` (warmed offline use only). Later
v0.7.0 converters extend the last two. `catalog-loading.spec.ts` witnesses that
the implementation is delivered only on its own route.

## v0.7.0 B4 Data Storage Converter coverage

`dataStorageConverter.test.ts` (384) owns the required reference vectors
(bit/byte, every decimal and binary prefix, 1 PiB = 9007199254740992 bit,
9007199254740993 bit = 1125899906842624.125 B, 1 GB = 0.931322574615478515625
GiB, fractional bits and bytes), adjacent integers beyond
`Number.MAX_SAFE_INTEGER`, every ordered pair for zero, signed zero, negative and
identity input, the largest and smallest inputs with an output-bound proof (at
most 46 integer and 77 fractional digits over all 144 pairs, within the 48/100
bounds), grammar, unknown and incorrectly cased units, missing `BigInt`, and an
independent oracle on literal bit counts with its own exact decimal writer:
exact text and `rounded: false` for all 144 pairs, and exact inverses, through
the input grammar where the shown result fits it. Local mutation controls were
each detected: a wrong bit-to-byte factor, decimal prefixes as powers of 1024,
binary prefixes as powers of 1000, a reversed ratio, exact integers through
`Number`, an omitted negative check, premature rounding to whole bits,
fractional precision lost through `Number`, long exact results marked rounded,
and case-insensitive unit folding. `DataStorageConverterTool.test.tsx` (42) runs
through `ConverterForm` with the real domain module.

Browser acceptance: `v070-data-storage-converter.spec.ts` (journey, exact
decimal/binary/fractional/large values, validation, keyboard, exact copy, four
viewports with a beyond-safe-integer, a 46-digit integer and a 77-place binary
result, theme change, search, Guide and related tools), with Data Storage
scenarios added to `v070-catalog-privacy.spec.ts`, `v070-offline.spec.ts`,
`catalog-loading.spec.ts`, `sitewide-tool-theme.spec.ts` and
`test/telemetry/tool-open.spec.ts`. That privacy spec also asserts that no
Currency Converter is advertised (at v0.7.0 it covered the then-unbuilt v0.8.0
converters too).

## v0.7.0 B3 Speed Converter coverage

`speedConverter.test.ts` (129) owns the defining reference vectors and their
inverses, every ordered pair for zero, signed zero, negative and identity input,
the smallest and largest inputs, grammar, unknown units, missing `BigInt`, and
an independent oracle on a km/h decimal-literal base with round trips and exact
inverses over all 25 pairs. Local mutation controls were each detected: a
reversed ratio, a wrong hour-to-second factor, a wrong international mile, a
wrong nautical mile, an omitted negative check and premature intermediate
rounding. `SpeedConverterTool.test.tsx` (31) runs through `ConverterForm` with
the real domain module.

Browser acceptance: `v070-speed-converter.spec.ts` (journey, validation,
keyboard, exact copy, four viewports, theme change, search, Guide and related
tools), with Speed scenarios added to `v070-catalog-privacy.spec.ts`,
`v070-offline.spec.ts`, `catalog-loading.spec.ts`,
`sitewide-tool-theme.spec.ts` and `test/telemetry/tool-open.spec.ts`.

## v0.7.0 B2 Volume and Area Converter coverage

`volumeConverter.test.ts` (351) and `areaConverter.test.ts` (256) own the
reference vectors, every ordered pair for zero, negative and identity input,
extrema, grammar, unknown units, missing `BigInt`, and independent literal
oracles with round trips. Local mutation controls were each detected: for
Volume a reversed ratio, wrong US gallon, US/Imperial gallon confusion, wrong US
and Imperial fluid-ounce subdivisions and an omitted negative check; for Area
linear instead of squared factors, a reversed ratio, wrong acre, wrong hectare
and an omitted negative check. `ConverterForm.test.tsx` covers the shared
controlled presentation; the three tool component tests run through it with
the real domain modules.

Browser acceptance: `v070-volume-converter.spec.ts` and
`v070-area-converter.spec.ts` (journey, validation, keyboard, exact copy, four
viewports, theme change, search and Guide), with Volume and Area scenarios added
to `v070-catalog-privacy.spec.ts`, `v070-offline.spec.ts`,
`catalog-loading.spec.ts`, `sitewide-tool-theme.spec.ts` and
`test/telemetry/tool-open.spec.ts`.

## v0.6.0 B3 Percentage Calculator coverage

`percentageCalculator.test.ts` checks the frozen grammar (raw 64-character
limit before trimming, ASCII sign, 15 integer and 12 fraction digits as
entered, Unicode digits, spaces and minus signs rejected), every mode and
error field, ties away from zero, near ties, values beyond
`Number.MAX_SAFE_INTEGER`, the largest products and quotients, the frozen
30-digit boundary and the `unsupported-arithmetic` path with `BigInt`
removed. Expected values come from an independent exact parser and long
division in the test, never from floating point. `PercentageCalculatorTool.test.tsx`
covers labels, direction, mode reset, per-field errors and focus, Enter,
Reset, copy success and failure, stale-copy guards, identity-only telemetry
and the absence of address or storage writes. Guide worked examples are
recomputed through `calculatePercentage` in `guideExample.test.tsx`.
Inventory tests move to 30 tools, 48 sitemap URLs, 42 title entries, 42
finder nodes (eight questions, including the Math question) and 12
explicitly ad-ineligible identities; Math becomes a two-tool category.

`v060-percentage-calculator.spec.ts` covers server render without hydration
warnings, every documented example and formula, exact arithmetic, rounding,
the boundary, relabelling, validation, Reset, keyboard order, exact copy
text, a rejected clipboard with a fixed content-free diagnostic, the guide
and related link, all thirteen appearances and detailed checks at 1280x720,
1440x900, 390x844 and 320x844. The shared `v060-catalog-privacy.spec.ts`,
`v060-offline.spec.ts` and `test/telemetry/tool-open.spec.ts` gain catalog,
search, finder, privacy, advertising, offline and identity-only telemetry
cases.

## v0.6.0 B2 Age Calculator coverage

Unit tests (`ageCalculator.test.ts`, `AgeCalculatorTool.test.tsx`) are
host-time-zone independent: the domain takes date text only, and the
component fixes a local-time `Date` and spies on local getters to prove that
"today" never comes from the UTC date. They cover worked examples, month-end
clamping, February 29, the year-9999 null birthday, every validation message,
server/client first-render parity, Use today, Reset, copy and telemetry. Guide
worked examples are recomputed through `calculateAge` in
`guideExample.test.tsx`. Inventory tests move to 29 tools, 47 sitemap URLs, 41
title entries, 40 finder nodes and 11 explicitly ad-ineligible identities.

`v060-age-calculator.spec.ts` asserts browser-local today under America/New_York
(2026-12-02) and Asia/Tokyo (2026-12-03) at 2026-12-03T02:00:00.000Z, midnight
rollover and DST days under fixed Playwright clocks, the copy text, server render
without hydration warnings, all thirteen appearances and detailed checks at
1440x900, 390x844 and 320x844. The shared `v060-catalog-privacy.spec.ts`,
`v060-offline.spec.ts` and `test/telemetry/tool-open.spec.ts` gain Age
Calculator catalog, search, finder, related-link, privacy, advertising,
offline and identity-only telemetry cases.

## v0.6.0 B1 Timestamp / Date Converter coverage

Unit tests (`calendarDate.test.ts`, `timestampDateConverter.test.ts`,
`TimestampDateConverterTool.test.tsx`) do not depend on the host time zone:
browser-local behavior is driven by spies on local `Date` getters and
`Intl.DateTimeFormat`. Guide worked examples are checked through
`convertTimestampDate` in `guideExample.test.tsx`. Registry advertising
assertions use explicit tool identities rather than list positions.

Browser acceptance uses three specs. `v060-timestamp-date-converter.spec.ts`
sets Playwright `timezoneId` (UTC, America/New_York including both 01:30
instants on 2024-11-03, Asia/Kathmandu, Europe/Paris 1900) and a fixed
Playwright clock for Use now. It covers all thirteen appearances and detailed
44 px target, focus, contrast and containment checks at 1440x900, 390x844 and
320x844. `v060-catalog-privacy.spec.ts` covers catalog, search, Guide finder
and privacy sentinels. Its advertising-isolation scenario runs only in the
controlled enabled build (`E2E_ADS_ENABLED=true` and
`NEXT_PUBLIC_ADSENSE_ENABLED=true` at build and runtime) with a stubbed
AdSense script. `v060-offline.spec.ts` covers warmed service-worker offline
use and records that a cold offline load is not supported.

## v0.5.0 acceptance evidence

The implementation checkpoint uses the four aggregate local gates in
`npm run verify` and separate desktop and mobile Chromium production
acceptance. Worker tests cover limits, timeouts, cancellation, stale
responses and inert parsing. Catalog, metadata, category, Guide and sitemap
tests check the canonical inventory. Provider tests use intercepted
delivery, a separate support-enabled lane, and an existing controlled
AdSense and telemetry lane. Keep original failures, isolated reruns and
conditional skips in the acceptance ledger with each build identity.

Testing in this project is not optional.

It enforces:

- Boundary integrity between layers
- Tool registry integrity and wiring
- Deterministic rendering and tool output
- SSR and hydration safety
- Observability and storage contract compliance
- Layout stability and responsiveness

Testing validates module boundaries, not just internal logic.

This protocol is mandatory for both human engineers and coding agents.

For the 0.4.4 production checkpoint, PR #69 passed the full validation
matrix and desktop/mobile production smoke at `7cf0837`. The dashboard and
reporting package verification commands run independently:
`npm --prefix dashboard run verify` and `npm --prefix reporting run verify`.
Older batch verdicts below describe the candidate tested at the time. See
[project status](project-status.md) for the current lifecycle and production
record.

---

## 1. Scope and Goals

### Boundary Integrity

Every layer boundary must be validated:

- `app/` may only reach `module/`, `component/`, and `lib/`
- `lib/` must not import from `module/`
- Tool components must not import from `app/`
- Observability must not be bypassed

### Registry Integrity

- All registered tools must have unique slugs and unique IDs.
- All tools must implement `ToolComponentProp`.
- No undeclared categories or capabilities.

### Determinism

- Tool logic given identical inputs must produce identical outputs.
- No `Date.now()` or unseeded `Math.random()` in tool rendering or pure logic
  functions.

### SSR and Hydration Safety

- No browser API access in Server Components.
- No hydration mismatch between server-rendered HTML and client render.
- Client-only behavior must render a stable placeholder on the server.

### Observability and Storage Contract Compliance

- Tools must not call analytics or logging providers directly.
- No direct `localStorage` access outside `src/lib/storage.ts`.
- Storage adapter must be SSR-safe.

### Layout Stability

- App shell must remain structurally stable across viewport sizes.
- Banner, nav, and content slots must render correctly on mobile and desktop.

---

## 2. Test Categories

All tests fall into one of these categories:

1. Unit Tests (Vitest)
2. Contract Tests (Vitest)
3. Integration Tests (Vitest)
4. E2E Browser Tests (Playwright)

---

## 2.1 Unit Tests (Vitest)

Unit tests verify pure logic in isolation.

Vitest discovers source tests named `*.test.ts` or `*.test.tsx` under `src/`,
and script tests named `*.test.ts` under `script/`. Keep this include contract
explicit in `vitest.config.mts`.

Run `npm run verify` for the aggregate local validation sequence. It runs
typecheck, lint, test, and build in order and preserves the shared Vitest
`RUN_ID` reports and command logs under `test-report/<RUN_ID>/`.

Examples:

- SEO builder functions (`buildToolMetadata`, `buildCategoryMetadata`)
- Storage adapter serialization and SSR safety
- `recentlyUsed` ordering, deduplication, and cap enforcement
- Analytics payload construction
- Tool output transformation functions (e.g., slugify, expression evaluation,
  unit conversion)

Rules:

- No DOM access.
- No network calls.
- No global state mutation.
- No registry dependency unless explicitly testing registry behavior.

Each unit test must:

1. Define minimal input.
2. Call the function.
3. Assert exact expected output.
4. Assert no mutation of input data.

---

## 2.2 Contract Tests (Vitest)

Contract tests verify that data conforms to the declared schemas in SCHEMA.md.

**Tool registry:**

- All entries in `tool_definition_list` have unique `id`.
- All entries have unique `slug`.
- All categories are within the declared `ToolCategory` set.
- `getToolBySlug` returns `undefined` for unknown slugs.
- `getToolBySlug` returns the correct tool for known slugs.
- Duplicate slugs or IDs must be detectable.

**Metadata:**

- `getAllTool()` returns all registered tools.
- `getAvailableCategory()` returns only categories present in the registry.
- `getToolCount()` matches `tool_definition_list.length`.

**Analytics:**

- Only declared `AnalyticEventName` values are used.
- Event payloads are JSON-serializable.
- `track()` calls the active provider without throwing.

**Logging:**

- `log.debug`, `log.info`, `log.warn`, `log.error` do not throw.
- Level filtering suppresses logs below the configured level.
- `RustLogProvider` sends a POST request with the correct body shape (see
  SCHEMA.md §4).

**Storage adapter:**

- `storage.get` returns `null` when `window` is undefined (SSR-safe).
- `storage.set` is a no-op when `window` is undefined.
- `storage.get` returns `null` for missing keys.
- `storage.get` correctly deserializes a value written by `storage.set`.

**API routes:**

- `POST /api/log` returns 204 for a valid body.
- `POST /api/log` returns 400 for a missing `level`.
- `POST /api/log` returns 400 for an unknown `level`.
- `GET /api/health` returns 200.

---

## 2.3 Integration Tests (Vitest)

Integration tests verify cross-module wiring without external network.

Required integration tests:

- Tool page data flow: `getToolBySlug(slug)` → `buildToolMetadata(seo)` produces
  valid Next.js `Metadata`.
- `recentlyUsed` integrates with the storage adapter correctly: write then read
  returns the correct order.
- Observability facade: `captureError` routes to `log.error` and optionally
  emits an analytics event.
- Analytics provider swap: `setAnalyticProvider` changes the active provider and
  new calls reach it.

Rules:

- No external API calls.
- No real browser environment.
- Integration tests must run quickly (sub-second per test).

---

## 2.4 E2E Browser Tests (Playwright)

**Status: implemented in v0.2.0 Batch 1.** `@playwright/test@1.63.0` is pinned as
an exact devDependency. `npm test` remains Vitest only; `npm run verify` remains
Typecheck → Lint → Vitest → Build. Browser validation is a separate heavier gate:

```text
npm run build
npm run test:e2e
```

`playwright.config.ts` owns a fresh production server using
`npm run start -- --hostname 127.0.0.1 --port 3100`. Existing servers are never
reused. The suite runs headless Chromium only, one worker, zero retries, with
`desktop-chromium` (1280 × 720) and `mobile-chromium` (390 × 844) projects.
Install Chromium through the pinned local Playwright CLI and keep browser
binaries in a project-contained cache configured through
`PLAYWRIGHT_BROWSERS_PATH`.

Each invocation generates a timestamp/random RUN_ID shared by its workers.
Reports live under `test-report/e2e/<RUN_ID>/`: `results.json`, `results.xml`,
`html/`, and `artifacts/`. HTML uses `open: never`; traces and screenshots are
retained only on failure; videos are disabled. CI always uploads the E2E hierarchy.

The Playwright config accepts `E2E_BASE_URL` for an already-running production
runtime. When set, it uses that base URL and does not launch `webServer`; when
unset, the existing `http://127.0.0.1:3100` server ownership and suite behavior
remain in effect. External-runtime mode tests browser behavior directly and
does not require a host `.next` build. HEIC lazy loading is verified by
instrumenting Worker construction, operation, application-owned URL and
termination in the browser; it does not inspect host build chunks.

`npm run test:container` builds and starts a local Docker image, checks runtime
health, HTTP routes, image contents, and clean shutdown, then runs this same
desktop/mobile browser suite against the container. It records a unique
`test-report/container/<CONTAINER_RUN_ID>/` summary and logs; the associated
browser report remains under `test-report/e2e/<E2E_RUN_ID>/`. This gate includes
container-specific PWA/service-worker delivery and HEIC lazy Worker/decoder
route and conversion checks through the same canonical browser coverage. The
container builds the production app internally; nested E2E has no host `.next`
prerequisite. The report also records the container's normal stop result and
OOM state. Container testing is
separate from both `npm run verify` and ordinary `npm run test:e2e`.
The production Docker build context excludes the cross-application runner test
with the Dashboard and Reporting directories it imports. Root verification
continues to exercise that test.
For a bounded local parallel comparison, run `npm run test:container -- --workers=4`.
The override leaves test selection and reporting intact. The default remains one worker.

Specs in `test/e2e/` use a shared fixture that attaches listeners before navigation.
Every applicable route fails on `pageerror`, console errors and React hydration
warnings/errors, without suppression or arbitrary allowlists. Expected 404 status
is tested through a request to avoid treating an intentional failed resource as an
unapproved browser diagnostic. Health response, every registered tool route (18 in the v0.4 candidate) and catalog flows, calculator
and time arithmetic interactions, responsive shell/skip/navigation/footer,
document scrolling, theme reload persistence and production SW are covered.

Image fixtures follow [the provenance convention](../test/fixtures/images/README.md).
No internet image downloads occur during tests. File lifecycle requirements are
specified in [ImageFileProcessing](modules/ImageFileProcessing.md).

Historical batch counts belong in their run reports rather than this durable
testing contract. Every Vitest, Playwright, container, database, and dashboard
run must record its own unique `RUN_ID` and report path; the current candidate's
exact counts are recorded in the documentation-reconciliation audit report.

Image-family specs own real outputs, MIME/dimensions, downloads, alpha/background
semantics, lifecycle, privacy and responsive containment. heic-converter.spec.ts
owns real codec/worker lifecycle and lazy decoder activation. Fresh-context
resource evidence rechecks all unrelated routes and initial HEIC rendering.
imageFeedback.test.ts and image-feedback.spec.ts protect safe stage/context/action
feedback, local actual size/pixel limits, decode uncertainty, bounded worker
responses and cancellation without alerts. Deterministic dimension injection is
not presented as real large-file decoding; prior actual 45 MP HEIC rejection is
preserved separately. No large error fixture is committed.

Playwright is a first-class discipline in this project, not optional decoration.

E2E tests verify what users actually experience in a browser.

**Navigation and routing:**

- Home page (`/`) loads without error and without console warnings.
- Discover page (`/discover`) loads and lists registered tools.
- A tool page (`/tool/[slug]`) loads the correct tool component by slug.
- A category page (`/category/[category]`) loads and filters tools correctly.
- An unknown slug returns a 404 response.

**Tool page rendering:**

- Tool name and description are visible on the page.
- Tool component renders without console errors.
- No hydration warnings appear in the browser console.

**Responsive layout:**

- Mobile viewport (390×844): nav, header, content slot, and footer are present
  and structurally correct with no overflow.
- Desktop viewport (1280×720): top navigation and content area are
  present and visible.
- Ad banner slots render at the correct breakpoints.

**Hydration mismatch detection:**

- Every Playwright test must attach a console error listener before page load.
- If the browser console emits a React hydration warning, the test must fail.
- No filtering or suppression of hydration warnings in test setup.

**Service worker:**

- In production builds, `/sw.js` is served as `application/javascript` with
  `Cache-Control: no-cache`, the worker CSP and the build's generation.
- `ServiceWorkerRegister` does not register the SW in development mode.
- Registration alone is not sufficient evidence. Browser tests must read
  Cache Storage keys and prove clean pages are cached, query-bearing, RSC,
  API, root-file and error responses are not, an online refresh replaces stale
  HTML, offline serves only the same cached page, activation removes only owned
  stale caches, and the warmed HEIC bootstrap works offline.
- The worker never claims an open page: a test that needs control waits for
  `navigator.serviceWorker.ready`, navigates (or reloads) and only then expects
  a controller. Cache names come from the served worker's generation, never a
  constant.
- Use the ordinary browser command for the default-off build. Use
  `npm run test:e2e:lane -- <lane>` for configurations that require their own
  production build. Each lane checks its served identity, blocks live network
  traffic and reports separately. See [ADVERTISING](ADVERTISING.md).

---

## 3. SSR and Hydration Safety Rules

The following render-time patterns are forbidden and must be caught by tests:

| Pattern | Why Forbidden |
|---------|--------------|
| `Date.now()` in render | Produces different output on server and client |
| `Math.random()` (unseeded) in render | Non-deterministic HTML |
| `window` or `document` access in render | Server throws `ReferenceError` |
| Server/client conditional altering HTML shape | Hydration mismatch |

Client-only behavior must:

1. Render a stable placeholder on the server.
2. Hydrate without altering the DOM structure.
3. Reveal client-only content only after mount.

Playwright must fail any test where the browser console emits a hydration
warning.

---

## 4. Layout and Responsiveness Coverage

E2E tests must verify layout at two viewports:

| Viewport | Dimensions | What to Check |
|----------|-----------|---------------|
| Mobile | 390×844 | Header and responsive navigation usable, content visible, footer reachable, no horizontal overflow |
| Desktop | 1280×720 | Top navigation visible, ads absent by default, content area renders correctly |

Use structural assertions, not pixel-perfect comparisons:

- Assert elements exist in the DOM.
- Assert elements are visible (not `display: none` unless intentionally hidden
  at that viewport).
- Do not assert exact pixel dimensions or positions.
- Assert no console errors at any viewport.

---

## 5. Required Tests When Adding

### New tool

1. Unit test for tool logic functions (pure transformation, validation).
2. Contract test: verify slug and ID uniqueness after registration.
3. E2E test: verify the tool page loads and renders the tool component by slug.
4. Verify independent binding, route/title, category guidance, finder, journey and reporting-identity inventories; extend the existing metadata/loading guard and relevant catalog/search/theme tests. Add component behavior, privacy/telemetry, clipboard and warmed offline coverage as applicable. The frozen version plan owns exact responsibilities; see v0.7.0 for the planned converter expansion.

### New category

1. Contract test: `getAvailableCategory()` includes the new category.
2. E2E test: category page loads and lists tools in that category.

### New API route

1. Contract test: valid request returns the correct status code.
2. Contract test: invalid request returns 400.
3. Integration test: route handler processes a valid payload correctly.

### Layout changes

1. E2E tests at mobile and desktop viewports.
2. Assert no new console errors.

### New analytics event

1. Update `AnalyticEventName` in `src/module/analytics/type.ts`.
2. Contract test: event name is in the declared set.
3. Contract test: payload is JSON-serializable.

### New storage key

1. Update SCHEMA.md storage key table.
2. Contract test: key reads `null` when not set.
3. Contract test: `storage.set` then `storage.get` returns the correct value.

---

## 6. Determinism and Flake Prevention

Rules:

- No time-based assertions (`Date.now()`, `new Date()`, timer waits).
- No animation-based assertions (delay-based waits, `waitForAnimation`).
- No retry loops that mask underlying flakiness.
- Seed randomness explicitly if a tool or utility uses `Math.random()`.
- Network requests in E2E tests must be stubbed or use a consistent local dev
  server.

---

## 7. Prohibitions

- No network calls in unit or contract tests.
- No broad snapshot tests that fail on trivial HTML changes.
- No hiding hydration warnings by filtering console output.
- No bypassing the observability facade in tests (e.g., importing directly from
  `analytics/` in a tool test to skip `observability/`).
- No skipping failing tests without documented justification.
- No `test.only` committed to `master`.
- No mocking of core behavior (storage adapter, observability facade) in
  integration tests unless explicitly testing the mock layer itself.

---

## 8. Final Principle

Testing enforces architecture.

Every module boundary must be validated.
Every registered tool must satisfy its contract.
Every render path must be SSR-safe.
Every user flow must be verified in a real browser.

If a test fails, the architecture contract was violated.

Fix the violation.
Testing is structural enforcement, not checkbox coverage.

## Production integrations

### Persistent observability and independent dashboard

Root unit tests retain `/api/log` compatibility and verify backward-compatible
metric variants, bounded client errors, free-form field rejection, query/hash
rejection before persistence, coarse viewport boundaries, dual-sink deduplication,
real ToolErrorBoundary behavior, safe SQL projection, missing configuration,
same-origin browser checks, safe database failures, and cron authorization.
The Neon network boundary alone is mocked in unit tests; actual rollup,
idempotence, late-day recomputation and retention run against disposable SQL.

`npm run test:observability-db` owns one uniquely named Postgres 17 container,
applies schema twice with container psql, verifies counts/continuous percentiles,
reruns, recent recomputation, unrolled-old retention/rolled-old deletion,
current-day exclusion, historical aggregate preservation, all actual dashboard
query plans and read-only grants. It cleans up only its own container in finally.
No locally installed psql or Neon secret is required. Reports are unique under
`test-report/observability-db-<RUN_ID>/`, including postgres.log and summary.json.

Dashboard validation is independent: `npm --prefix dashboard ci` then
`npm --prefix dashboard run verify`. Typecheck/lint/Vitest/build require no
production database. Tests cover all ranges, source choice, UTC binning, exact
view-model totals, disjoint daily/current-day sources, empty states, honest
percentile labels, query privacy, read-only requests, failure configuration,
client dependency boundaries, no auth dependencies and crawler protection.
Reports live at `dashboard/test-report/<RUN_ID>/` and are uploaded by its workflow.

`npm --prefix dashboard run test:visual` serves the production DashboardView
with an isolated deterministic query-repository fixture, never a production
adapter switch. It captures 24h/90d/1y/All time desktop, mobile and system-dark
PNG evidence in a unique dashboard/test-report directory. Inspect the captures
after running; this does not establish production traffic or performance.

Normal public E2E/container runs explicitly keep both browser telemetry and
server persistence disabled. No automated app test writes production Neon.
Migration missing-configuration behavior may be tested locally; successful SQL
application is proved in disposable Postgres, not by provisioning external Neon.
Migration tests also verify one-transaction statement execution and suppression
of both URL-constructor and SQL/connection diagnostics. Actual CLI probes with
missing configuration and a synthetic invalid URL exit 1 without printing the
configured value. Dashboard runtime smoke verifies real HTTP 500/no metrics and
crawler headers without a database; ISO text projection prevents driver Date
objects from reaching display components.

Default builds and E2E/container tests keep both public enable flags false/absent. Enabled AdSense contracts use stubs; never click ads or rely on live Google responses. The shared browser fixture aborts and fails on any Google advertising request. Disabled integration tests check meta, exact ads.txt, absent units/script/fake footer and no metric/log transport. Unit tests cover typed metrics, 8 KiB limits, safe log projection, query/hash removal, File/Blob/input exclusions, fail-silent providers, Web Vitals callback, early errors/navigation, identity omission and ad init dedup/failure. Container smoke explicitly disables flags and verifies ads.txt plus health before the full suite. Every run writes a unique report. Current default shell has no ad tracks; enabled right rail is 176px at xl.

### Vercel Web Analytics v0.3.1

`src/module/analytics/vercelWebAnalytics.test.ts` owns exact-true enablement and
URL sanitizer contracts. `src/component/observability/VercelWebAnalytics.test.tsx`
and `src/app/layout.test.tsx` cover the app-owned wrapper and single root mount.
The normal `test/e2e/vercel-analytics.spec.ts` verifies disabled local behavior.
`npx tsx script/vercelAnalyticsSmoke.ts` creates an isolated enabled production
build and browser context to check automatic initial/navigation views and query,
hash and tool/file privacy. It validates intake semantically without assuming
a fixed script or endpoint path, and does not prove live Vercel receipt. Local
E2E and container builds keep the public flag false; container validation
remains default-off. See the implementation and reconciliation reports for
version-specific results and evidence boundaries.

## UI/discovery Delivery 2 acceptance

Focused tests verify registry-derived sitemap membership, environment robots/noindex boundary, apex-stable canonical/social metadata, server guide content and canonical related IDs. Production E2E extends current image flows and checks breadcrumbs, initial HTML, metadata, Light/Dark responsive workspace allocation, downloads/reset/focus, and protected routes. Observer geometry uses the approved Resizer precedent at 1440×900 and 390×844 through semantic containment/allocation/order contracts. Child targets precede containers for the current directional fit API; intentional guide/document-height changes are not protected absolute Y coordinates. Frozen supplementary scroll lanes establish document scrolling and viewport reachability; its current capture API cannot apply selected-file/theme state, so Playwright owns those runtime states. Generated evidence remains under test-report/ or ignored project workflow roots.

## v0.4.1 catalog and layout regression validation

The accepted desktop and mobile geometry suite checks all 153 card-to-card
pairs and 21 section-to-section pairs at each viewport, including overlap,
containment, heading and overflow invariants. Palette, Calculator keyboard,
category ownership, permanent redirect, canonical metadata and sitemap
regressions are covered alongside the populated-category homepage behavior.

## Document family validation

Adjacent document-domain Vitest tests cover frozen source/collection/render
limits, page-selection order and deduplication, atomic additions, worker
protocol/termination, independent verification, cancellation/stale generations,
local errors, focus and URL cleanup. Registry/metadata/guide/sitemap tests
protect five document tools; post-release `master` contains 18 total
tools, seven populated categories and 28 canonical sitemap URLs including
`/privacy` (the v0.4.0 release had 27; v0.3.1 had 15 tools, six categories
and 23 URLs). Operation-specific browser specs are
`pdf-page-copy.spec.ts`, `images-to-pdf.spec.ts`, `pdf-to-image.spec.ts` and
`compress-pdf.spec.ts`; `document-family.spec.ts` covers discovery/search,
SSR/canonicals/related links, accessible landmarks, keyboard Reset, bounded
source failures, four independent cold routes and all-five warmed offline
operations. Parser/runtime acceptance uses real deterministic fixtures with
provenance in `test/fixtures/pdf/README.md`; mock tests alone are not proof of
PDF fidelity or native worker behavior.

Existing PDF-specific commands use installed project-local dependencies:

| Gate | Command |
| --- | --- |
| Runtime manifests, checksums and notices | `node node_modules/tsx/dist/cli.mjs script/pdfAssetsVerify.ts` |
| Real production-browser foundation corpus | `node node_modules/tsx/dist/cli.mjs script/pdfFoundationSmoke.ts` |
| Selected-page raster-export foundation | `node node_modules/tsx/dist/cli.mjs script/pdfFoundationSmoke.ts --pdf-to-image` |
| Standalone foundation runtime | `node node_modules/tsx/dist/cli.mjs script/pdfFoundationSmoke.ts --container` |

See [foundation instructions](../script/pdfFoundation.md) for the temporary
test-only harness, unique reports, local browser cache, cleanup and normal
rebuild requirements, and [QPDF build instructions](../script/qpdf/README.md)
for controlled fresh-cache reproducibility. Normal builds do not compile QPDF.
`npm run verify`, `npm run test:e2e` and `npm run test:container` retain their
existing responsibilities; PDF-specific checks are explicit script commands,
not additional package scripts. There is no `docs:check` package command.
Documentation consistency uses a source/docs claim matrix, targeted searches,
package-script checks and registry/metadata/guide/sitemap comparisons.

Batch 6 used project-local headless my-frontend-observer 0.10.0 with ten
document lanes: five routes at 1440×900 and 390×844. Semantic containment,
visibility, ordering, overlap, scrolling and horizontal-overflow checks passed
without recapturing homepage/image baselines. Idle Split observes its visible
Add group control; loaded groups, result states and conditional JPEG controls
are browser-test responsibilities. Local Batch 6 browser/container acceptance
is inherited implementation evidence; hosted v0.3 exact-SHA readiness remains
a separate workflow. Run IDs/counts belong in the implementation report and
ignored run evidence, not generic command examples.

## Diagnostic hotfix

Diagnostic validation includes serializer/redactor/API/client/server tests, additive migration order, actual PostgreSQL insertion/30-day pruning/read-role rejection/all range query plans, independent dashboard verify/runtime/visual, root verify, public E2E and container. Existing unique report directories apply. Production smoke uses exactly one operator-controlled diagnostic and checks matching UUID/message/stack/deployment in logs, Neon and protected dashboard.

## QR Code Generator validation

The production QR encoder (`uqr`) and the test decoder (`jsqr`) are independent
and both exact-pinned; `jsqr` is a devDependency and is never imported from
production source (a unit test asserts this). Unit tests decode the
project-rendered RGBA pixels with `jsqr` and read the matrix format bits with a
small test-only reader to prove error-correction level M. Playwright downloads
the real PNG, checks its signature and IHDR (512×512), redraws it in the browser
and decodes the pixels with `jsqr` in Node. Encoder self-validation (the library
decoding or describing its own output) is not accepted as correctness proof.
A Playwright bundle-isolation test additionally proves, from emitted production
scripts and fresh browser contexts, that the `uqr` chunk is delivered only on the
QR route.

### Support reporting (v0.4.2 Batch 1)

The hosted `e2e-support-database` job runs both disposable PostgreSQL commands below. The separate `e2e-support` job covers navigation and dialog behavior.

Commands: `npm run test` (domain, API, provider, worker, client component, shell and privacy tests); `npm run test:support-db`
(disposable PostgreSQL: migrations twice, idempotency, atomic rollback, concurrency, claiming and recovery, backoff and dead letter,
retention, constraints, role privileges with real `SET ROLE`, and the dashboard's actual query plans); `npm run test:support-e2e`
(support-enabled production build, disposable PostgreSQL behind a loopback Neon-HTTP shim and least-privilege roles, isolated
Turnstile/GitHub/Resend substitutes, the Playwright journey in `test/e2e/support-report.spec.ts` on desktop and mobile, then the
dashboard's real query layer as the SELECT-only role); dashboard `npm run verify` (query read-only checks, escaped rendering, no route
handlers, credential separation).

`support-report.spec.ts` is excluded from the default `npm run test:e2e` because it needs a support-enabled build, disposable
storage and provider substitutes; `E2E_SUPPORT_RUN=true` (set by `test:support-e2e`) includes it. Provider substitutes validate the
contract and record payloads (asserting no narrative or address leaves) but are not evidence of live GitHub, Resend or Turnstile
delivery, and a disposable database is not evidence of production schema or role provisioning.

Test layers are distinct evidence and must not be conflated: public-mode browser tests (`npm run test:e2e`, reporting disabled; the
header, footer and `v0.4.2-integration` specs there assert that no report entry or dialog exists); support-enabled browser tests
(`npm run test:support-e2e` runs only `support-report.spec.ts`; the header, footer and integration specs switch to real-`SupportDialog`
scenarios when run with `E2E_SUPPORT_RUN=true` against a support-enabled build, which that command does not package; the `e2e-support`
job in `e2e.yaml` builds with `NEXT_PUBLIC_SUPPORT_ENABLED=true` and runs `footer-flow.spec.ts`, `v0.4.2-integration.spec.ts` and `v0.4.3-contact-footer.spec.ts` that way);
disposable-PostgreSQL integration (`npm run test:support-db`); provider test doubles; dashboard tests (dashboard `npm run verify`);
container tests (`npm run test:container`); and actual external-provider acceptance and production deployment verification, neither
of which has been performed.

The v0.4.2 exact-SHA readiness evidence is recorded by stage; these results
belong to implementation SHA `16b04696d99a2f176f99b8f2606fb62800aed3aa`, not
the later release-preparation metadata commit. Batch 1 reported 1,508 unit tests, 85 support-database assertions, 24 dedicated
support browser checks and passing dashboard and container validation. The Batch 4 public-mode Playwright run reported 594 passed,
0 failed and 2 skipped; the two skips are existing advertising-enabled scenarios unavailable in the public configuration and are not
counted as passes. Neither is a count for a later source state. Footer and header behavior is verified in desktop and mobile headless
Chromium, including simulated `visualViewport` changes, fixed positioning, clearance, preference persistence and keyboard focus.
Physical iOS and Android software-keyboard and safe-area behavior is not independently verified. Container runs have shown
intermittent `ERR_NO_BUFFER_SPACE` failures that passed on later runs; this is retained as known flake evidence and has not been
shown to be permanently fixed.

## v0.4.3 Batch 4 - About, Contact and footer evidence

Unit/component: `src/module/content/siteInformation.test.ts`, `src/app/about/page.test.tsx`, `src/app/contact/page.test.tsx`,
`src/component/contact/ContactForm.test.tsx`, `src/app/api/contact/route.test.ts` (Resend SDK mocked; no provider call),
`src/module/contact/*.test.ts` (validation, bounded body, origin, sender), plus updated `Footer`, `FooterViewportControl`,
`SupportCoordinator`, support `context`, privacy, sitemap and route-inventory tests. Browser: `test/e2e/v0.4.3-contact-footer.spec.ts`
runs in public mode and, with `E2E_SUPPORT_RUN=true` against a `NEXT_PUBLIC_SUPPORT_ENABLED=true` build, in report-enabled mode (the
three-row footer and the one-dialog scenario). The report-enabled run needs no Turnstile key or provider: opening the dialog shows the
unavailable notice. Contact submissions in the browser use route doubles or the real endpoint with provider configuration absent
(`503`); a test that would reach a configured provider or a remote deployment skips itself. Server-side delivery is proven separately by
the sender and route tests. Chromium logs a console error for each deliberate non-2xx `/api/contact` response; the spec excuses exactly
one such line per deliberate failure and still fails on any other console error.

Measured expanded footer (headless Chromium): 67px (9.3%) at 1280x720 and 111px (13.2%) at 390x844 with reporting off; 93px (12.9%)
and 137px (16.2%) with the three-row group; collapsed tab 35px high (141px wide with only Show footer, 182px with Report). Short
viewports are tested for reachability, not for the one-fifth share.

## v0.4.3 integrated local candidate evidence

Retained reports in this implementation worktree record the following local
runs. Their Git `HEAD` was the committed baseline
`133f3f6c772dcaa906a76ec39550ccb6c81e852a` with the cumulative implementation
worktree changes present; the reports do not attest a hosted exact-SHA run.

| Gate | Report identity | Result |
| --- | --- | --- |
| `npm run verify` | `test-report/2026-10-21T07-49-39-678Z-2b8b87f8/` | Typecheck, lint, test and build passed; 1,803 unit tests passed. The lint log reports five warnings and no errors. |
| Public E2E | `test-report/e2e/2026-10-21T08-20-28-047Z-c0c16365-browser/` | 758 passed, 4 skipped, 0 unexpected, 0 flaky. |
| Support-enabled E2E | `test-report/e2e/2026-10-21T08-05-51-258Z-fcb81161/` | 128 passed, 0 skipped, 0 unexpected, 0 flaky. |
| Ads-enabled E2E | `test-report/e2e/2026-10-21T08-08-15-064Z-80072d2d/` | 4 passed, 2 skipped, 0 unexpected, 0 flaky. |
| Support full-stack E2E | `test-report/support-e2e-2026-10-21T08-19-25-181Z-ccadc8ef/` | Summary reports passed with disposable PostgreSQL and isolated provider substitutes; it does not record an assertion count or establish live delivery. |
| Container | `test-report/container/2026-10-21T08-20-28-047Z-c0c16365/` | Runtime health, HTTP smoke, cleanup and the container browser run passed; browser report has 758 passes and 4 skips. |

These local reports do not establish hosted CI, production deployment, Resend
configuration, inbox delivery, Search Console indexing or AdSense approval.

## v0.4.4 Batch 4 - worked-example evidence

Nine tool pages carry a worked example: the five v0.4.3 tools and, from this batch, Merge PDF, Split PDF, Image Compressor and HEIC → JPG / PNG Converter. Only the five original tasks are featured on the home page (`ValueExample.featuredOnHome`, `getFeaturedValueExample()`).

What the tests read, rather than trust:

- `src/module/tool/valueExamples.test.ts` reads both example manifests and the committed files. For every v0.4.4 file it checks byte count, SHA-256 and magic bytes against the declared media type; image dimensions parsed from the JPEG, PNG and HEIF headers (an ISO base media box walk to the `ispe` property, independent of the generator); and, for the PDFs, PDF.js page text and a hash of each page's rendered pixels, in order. Merge output pages must be A1, A2, B1, B2, B3 and render exactly like their source pages; Split results must be P3, P1 and P2, P3 with overlap on page 3. Replaced, truncated, mistyped and missing files are proven to be detected. The recorded group expressions, quality and download names are checked against the tools' own `parsePageSelection`, `splitPdfFilename`, `mergePdfFilename`, `imageCompressorFilename`, `heicFilename` and quality rules.
- The HEIC source must equal `test/fixtures/images/heic-source.heic` byte for byte (SHA-256 and Git blob id), and `LICENSE.txt` must say the file is not project-authored and end with the pinned upstream MIT text unchanged. The decoded PNG is checked at seven known points.
- `src/module/tool/guideExample.test.tsx` runs the JSON, word-counter and QR guide examples through the real components or logic; the QR PNG is decoded by the test-only `jsqr` reader back to the same text.
- `test/e2e/value-examples.spec.ts` serves every v0.4.4 file from the production build and checks its identity and content type, decodes the JPEG and PNG outputs natively and samples their pixels, and re-runs every recorded operation on the real tool with the committed sources. `test/e2e/tool-value-examples.spec.ts` covers the nine pages, the home page's five tasks, no unsolicited sample request or download, and overflow at desktop and mobile widths.

Things that are easy to get wrong:

- The example panel's links and images carry `data-example-asset`. A spec that asserts "no download" or "no image" for a tool must exclude them (`a[download]:not([data-example-asset])`, `getByRole("img").and(page.locator(":not([data-example-asset])"))`).
- "Worked example" is the accessible name of the tool-page panel only. Guide sections use other headings, so a page without an example never contains that phrase.
- A guide paragraph must not contain a long unbroken token: it cannot wrap on a 390 px viewport. `json-formatter.spec.ts` caught this.
- pdf-lib output bytes differ between runs even when every page is identical, so reproduction checks compare page text and rendered pixels, never PDF bytes. JPEG and PNG outputs came from Chromium's encoders and are compared by decoded pixels.

| Gate | Report identity | Result |
| --- | --- | --- |
| `npm run verify` | `test-report/2026-10-27T14-13-05-884Z-b4152759/` | Typecheck, lint, test and build passed; 1,971 unit tests passed, 0 skipped. |
| Focused E2E (value examples, tool pages, Merge/Split, HEIC) | `test-report/e2e/2026-10-27T14-17-19-088Z-19398f9b/` | 124 passed. |
| Public E2E, default-off | `test-report/e2e/2026-10-27T14-21-38-267Z-c1971992/` | 808 passed, 6 skipped, 0 unexpected, 0 flaky. The skips are the ads-enabled preview and support-enabled Contact tests, which this configuration does not run. |
| Container | `test-report/container/2026-10-27T14-41-14-361Z-01cf74b2/` and `test-report/container/2026-10-27T15-01-46-814Z-2db5925a/` | NOT PASSED, release-blocking until a green exact-candidate run in Batch 6. Both runs built the image and passed health, 42 HTTP smoke routes, the service worker, shutdown and cleanup; each browser pass had 807 passed, 6 skipped and 1 failure, a `net::ERR_NO_BUFFER_SPACE` on `page.goto` in `image-converter.spec.ts` (a different test each time; the same spec passes in the standard run). The cause is probably host socket exhaustion, but that is not proven. |

Not claimed: that all 18 tool journeys have independent coverage. The existing Merge, Split and HEIC specs assert real ordered downloads inspected with PDF.js (text, size and rotation), invalidation and URL revocation, the 25 MiB and empty precheck, content sniffing and race handling, but not the 10-file, 25 MiB and 100-page Merge limits or the 20-group Split limit in a browser, the 30-megapixel HEIC limit, or a decode of the downloaded HEIC output bytes. The new example checks add page-level rendering and pixel evidence for the positive paths only.

## v0.4.4 Batch 5 task-guide acceptance

- Unit/contract: `src/module/content/taskGuide.test.ts` (records, queries, copy isolation, route metadata, notFound, example projection), `src/component/content/TaskGuidePage.test.tsx` (server markup, no client state), and updated `layout`, `page`, `category/[category]/page`, `sitemap` and `ToolPageTemplate` tests (navigation order of 11 links, five featured tasks plus four workflows, category guide lists, 35 sitemap identities, tool-page links).
- Browser: `test/e2e/task-guides.spec.ts` runs at 1280x720 and 390x844 against the default-off production build. It checks server HTML, metadata, 404/noindex, the 35-URL sitemap, navigation, links from home, categories and all 18 tool pages, sample file bytes (SHA-256), no eager download or request, keyboard focus and overflow, and reproduces all four workflows with the real tools. Each handoff is a real browser download selected again with the file chooser, and the final files are read by independent readers (PDF.js text and raster, pdf-lib embedded filters, native image decode). Downloads are saved to a short temporary directory because the per-test output path can exceed the Windows 260-character limit.
- The Batch 4 container gate failed twice (807 passed, one `net::ERR_NO_BUFFER_SPACE` each); it is inherited and must be rerun and resolved on the exact release candidate in Batch 6.

## Historical v0.4.4 Batch 6 - boundary evidence and whole-site gates

At the 2026-10-27 checkpoint, the candidate was NOT RELEASE READY. The candidate was `feature/v0.4.4-site-quality` at f846c92 plus uncommitted Batch 6 test additions. Details and run identities are in the [implementation report](reports/V0_4_4_SITE_QUALITY_IMPLEMENTATION_REPORT.md).

Boundary evidence added in the existing owners (synthetic PDFs are generated in memory, never uploaded, and every produced file is read back with PDF.js text extraction, independent of the application's own verification):

- `test/e2e/pdf-page-copy.spec.ts`, `Merge PDF limit boundaries`: ten files merge in order and an 11th, or a batch that would make 11, is rejected atomically; a PDF of exactly 10 MiB merges and 10 MiB + 1 byte is rejected without dropping accepted files; 10 + 10 + 5 MiB (exactly 25 MiB) merges and one more byte is rejected; 50 + 50 pages produce a 100-page file in the expected label order and one more page, a 50 + 51 batch and a single 101-page file are rejected. A rejection keeps the earlier files in order and offers no result.
- Same file, `Split: 20 output groups`: groups 1-20 are filled with ordered, overlapping expressions, the Add button is disabled at 20, a forced click adds no 21st group, and all 20 downloads are read with PDF.js against a table written in the test.
- `test/e2e/heic-converter.spec.ts`: both real conversion tests now decode the downloaded file. A container reader (PNG IHDR, JPEG SOF) confirms 480x320 and the type, the served blob type and size equal the saved file, and the file is decoded natively and compared with the decoded source preview over a pixel grid (mean difference 0 for PNG and about 1.6 for JPEG quality 60; a mirrored copy differs by about 39, so orientation errors are detected).
- `src/module/tool/image/imageFeedback.test.ts`: the HEIC decoded-area limit is exact (6000x5000 and 30,000,000x1 pass, 30,000,001x1 fails with its actual pixel count), the worker error response carries dimensions only for a genuinely oversized area, and the 25 MiB byte limit has its own boundary.

Not established (as of Batch 6; superseded by the hosted CI correction below): an oversized (over 30 MP) HEIC rejected by the real decoder in a browser. No retained fixture of that size with provenance existed, so that item was `UNIT_ONLY` (`BROWSER_OVERSIZE_UNVERIFIED`).

### Hosted CI correction - 2026-10-28

- Real oversized HEIC: `test/fixtures/images/heic-over-30mp.heic` (CC0, 8256 x 5504 = 45,441,024 pixels, 4,479,456 bytes, SHA-256 `0e366a98...96ce6e`, provenance and license in `test/fixtures/images/README.md` and `heic-over-30mp-LICENSE.txt`) is consumed by `test/e2e/heic-converter.spec.ts`, which asserts the tool-owned 30 MP alert and no output, result, preview or conversion in the real worker. The small MIT `heic-source.heic` stays the positive fixture.
- Hosted boundary: the Split 20-group test requires 20 real downloads. Hosted Linux Chromium 153 delivered 10 `download` events per page and none for the 11th click (run 40590174147), so downloads run in two pages of one context, ten each, with a finite 20 s per-output wait that reports the group ordinal. The root cause is not proven; the hosted exact-SHA run is the evidence.
- Calculator URL: the `expr` query is asserted with `expect.poll` for each of the 12 expressions, because the URL lags the visible result.
- Tests that choose a file immediately after `goto` must wait for hydration (Themes button enabled) first; otherwise the file can be dropped silently.
- Local Windows results are not a substitute for hosted Linux. Details and run identities: [implementation report](reports/V0_4_4_SITE_QUALITY_IMPLEMENTATION_REPORT.md).

Host note: on the Windows host used here, `net::ERR_NO_BUFFER_SPACE` and unusual multi-second stalls appear in unrelated tests of the plain host suite as well as in the container run, so they are not specific to Docker or to `image-converter.spec.ts`. Windows non-paged pool grew from about 2.16 GB to 2.39 GB during the session and the cumulative TCPv4 connection-failure counter kept rising, while TIME_WAIT never exceeded about 850 sockets (ephemeral-port exhaustion is not indicated). The root cause is not proven.

Container gate: `script/publicRouteInventory.ts` listed 30 public URLs while the application serves 35; it now appends `/guide` and the four task-guide URLs derived from `getAllTaskGuide()`, and `script/publicRouteInventory.test.ts` asserts all 35, the exact guide routes, parity with `src/app/sitemap.ts` and rejection of the legacy list or any missing or replaced guide route (9 tests with `sitemap.test.ts`). The corrected container run `2026-10-27T19-06-50-347Z-e4996ca8` passed image build, health, HTTP smoke, shutdown (no OOM) and cleanup, but its nested browser pass ended 851 passed, 6 skipped, 1 failed (`net::ERR_NO_BUFFER_SPACE` console error), so the gate is still not green. The full default-off browser run `2026-10-27T18-44-41-424Z-cd1ad17b` ended 850 passed, 6 skipped, 2 failed (`ERR_NO_BUFFER_SPACE` on a navigation, and the new Split 20-group test, whose 5 s wait for the result heading expired).

## Sitewide redesign candidate verification (Prompts 1-9)

Sitewide specs live in `test/e2e/sitewide-*.spec.ts` plus `home-grid-workflow-card.spec.ts`; the theme art-direction matrix is `sitewide-theme-art-direction.spec.ts`. Commands are unchanged: `npm run verify` (typecheck, lint, unit tests, build) and `npm run test:e2e` (Playwright projects `desktop-chromium` 1280x720 and `mobile-chromium` 390x844, `workers: 1`, `retries: 0`). Set `E2E_RUN_ID` to name the report directory `test-report/e2e/<E2E_RUN_ID>/`; an unset value generates a unique one. Windows loopback runs apply the mitigation described in the M6 section above by default. Some specs set their own viewports and skip on `mobile-chromium` with a stated reason, so skip counts are expected and must be explained, not hidden. Composited contrast is measured from rendered pixels across the 13 appearances and three viewports (thresholds 4.5:1 normal text, 3:1 large text and required boundaries/focus), not from palette tokens. Firefox, WebKit, container, database and dashboard gates are separate and are not part of this suite. Run IDs and totals for a given acceptance belong in its report, not in this document.

## v0.8.0 converter coverage

Each of the five domains has an independent BigInt oracle that reads no
production factor table or formatter and covers every ordered unit pair (64, 64,
25, 16 and 36), anchors, physical-domain rules, unknown units, grammar and
bounds, missing BigInt and the input extremes; Angle also certifies its pi
enclosure with exact series bounds. Component tests run through the real shared
form. `converterBound.test.ts` includes the new pairs, and the existing
converter suites protect the two additive shared extensions.

Browser acceptance: one `v080-<quantity>-converter.spec.ts` per tool,
`v080-catalog-privacy.spec.ts` (discovery, privacy and query isolation, also in
the provider lanes) and `v080-offline.spec.ts` (warmed offline use, no precache),
with `catalog-loading.spec.ts` for route-only loading and the telemetry specs for
identity-only events.

## Current-inventory expectations

TinyAdz and `tinyadz.spec.ts` were removed in v0.10.0. References to them below
and in the v0.6.1 release evidence are historical and are not activation gates.

The registry and browser release guards established in v0.9.0 cover the unchanged v0.11.0 inventory of
45 tools; the sitemap contract comprises 64 canonical URLs. Historical counts:
v0.8.0 had 40 tools and 58 URLs; v0.7.0 had 35 and 53, after 34 and 52 at its
B3, 33 and 51 at B2 and 31 and 49 at B1; v0.6.x shipped 30 and 48. When the catalog changes, update every such guard,
including applicable assertions in retained build-mode test lanes and the
`JOURNEY_OWNER` map in `tool-quality.spec.ts`. A focused run of corrected
specifications does not replace the complete readiness suite.

## Controlled local build timing

For performance-sensitive public builds, use an authorized disposable snapshot
outside the active worktree. Copy the clean candidate's tracked bytes, retaining
relative source, configuration, lockfiles, scripts, public assets and sibling
packages. Check the file hashes before measuring. Leave out private environment
files, historical reports and caches. Use the lockfile with an offline install
or a private copy of the equivalent resolved dependencies whose file hashes
match the candidate. Avoid junctions to external installs.

Run `npm run build` from the snapshot root. The public wrapper generates the
offline generation and expects its output at `.next`. Keep the snapshot path,
dependencies and environment fixed for paired measurements. A cold sample
starts without `.next`. Retain or remove only output from the disposable
snapshot when preparing the next sample. Preserve the active application's
output and all historical evidence. Record wall time, native Next traces,
standalone and static output, and host load. Run builds sequentially.

M7 measured six cold builds without focused-test overlap. The clean snapshot
median was 21.58 seconds. With a synthetic ignored inventory of 13,750 files
and about 317 MiB at the same snapshot path, the median was 23.17 seconds.
The module-graph medians were 2.63 and 3.76 seconds. The active accumulated
worktree was not used as a cold comparator because its retained `.next`
would have been changed. The result establishes a measured contribution from
the synthetic inventory under these conditions. It does not establish the
active worktree's penalty or the internal traversal mechanism.

## v0.6.1 release evidence

R9 on `fdec7bd620d0ae75814ced5d13a06f71450e86dc` finished with 18 of 19 jobs
passed. In [E2E run 48264273440, job 148165594707](https://github.com/dailephd/iworkhere.space/actions/runs/48264273440/job/148165594707),
the TinyAdz Demo mobile Chromium catalog-card new-tab journey reached the
expected destination. The test-injected document identity marker was missing.
The lane reported 590 passed, 85 intentional skips and one failure. The
subsequent provider-absence assertions were unverified for that execution.
The cause remains unconfirmed and the native job remains failed. The owner
accepted this exact risk and GP-01 ratifies it under sections M and 8.
Both live providers stay disabled. Targeted TinyAdz requalification is
required before activation.

Require the 18 applicable release-head application checks and CodeQL. The Step 7D
owner decision supersedes GP-01 for current publication scope and defers all
TinyAdz-specific acceptance to separately authorized activation. R9 and later
native failures retain their original results. Ordinary and mixed-provider lanes
retain advertising denial, privacy, consent and provider-isolation coverage.
The owner authorized proceeding on 2026-12-09 with the M5 physical iPhone
Safari and Android Chrome checklist deferred. Retain it as an outstanding
maintenance acceptance responsibility; emulation is not physical evidence.

Final qualification: the prepared candidate and merged master passed all 18
required application checks. See [CI evidence](CI_CD.md#v061-release-gates).
The earlier PR Preview synthetic negative-control timeout passed its one
permitted failed-job rerun; later recurrence was addressed by separate
browser contexts for the three synthetic controls. Coexist PDF/Regex error
journeys now wait for hydration before interaction. The Windows subprocess
and loopback fixture reflection corrections also passed applicable checks.
The unsuccessful Chromium/Playwright observer redesign was excluded from the
release and preserved in the local deferred instrumentation patch. Do not
resume it for v0.6.1; dedicated TinyAdz qualification belongs to activation.

Dashboard and Reporting Preview builds passed; their isolated database/OAuth
runtime acceptance was deferred with owner approval. The Dashboard correctly
showed unavailable with no Preview database credential. Future authenticated
Preview gates require an actually configured isolated staging environment.

Post-publication acceptance (2026-12-10): the supplied agent report records
`PARTIAL_PRODUCTION_ACCEPTANCE` with no confirmed production application defect.
The planner accepts four resolved defect dispositions (DEF-01/03/04/17) with
sampled resource attribution and live single-generation limitations preserved.
Subsequent owner-attended Dashboard sign-in, database metrics, range selection,
rendering and Stytch Live sign-in/consent passed. DEF-05/06 are resolved on
combined evidence; authenticated response header/cache inspection was not
supplied and remains a documented DEF-02 observation gap, not a new release gate.
Existing authorization regression and database-permission evidence plus
production refusal checks are accepted for this release; direct live coverage
of every negative credential case and all 30 tool activity rows is not claimed.
Do not manufacture activity, redeploy, revoke credentials or restart CI to
obtain these observations.

## v0.9.0 private acceptance

The final B3-R3 reconciliation records 8,506 root unit passes in 245 files and 3,357 distinct current R3 browser registrations, with 2,907 passes, 450 authored configuration skips and zero unresolved registration keys. The browser totals exclude historical reused evidence, list-only runs and superseded attempts. They measure registration outcomes across configurations. The enabled operation telemetry campaign separately passed 10/10. Dashboard and Reporting each passed independent locked-package verification.

The ordinary Windows producer was `wTf6OOtIE04gLeOoByw6W` (generation `ce1bc2983f5e881acbfb8d1602ca2ea8`). The Linux container producer was `luubvpPYp6dnNRnxGlSm9` (generation `d59a46d03bb24e822704fb3d38f36c0e`). The enabled telemetry producer was `1UWc9im-0_BsNPIwaRHRi` (generation `be3c8ec7ca3745e86fc676d2d4170406`). The ordinary projects use desktop Chromium with desktop and mobile viewport configurations. Physical phones, tablets, mobile peak memory and other non-desktop device performance remain unverified. The accepted desktop scope treats those device measurements as non-blocking.

Use the isolated providers in `test/e2e/support/fixture.ts`. The controlled advertising-enabled lane requires a producer compiled with the matching public flags through the existing lane runner. A runtime-only flag produced a server/browser mismatch. Authored skips follow each lane's feature and fixture predicates. Refer to [worker preparation and packaging](DEPLOYMENT.md#v090-worker-preparation-and-distribution) before running a local production candidate.

The v0.9.0 qualification lanes own five fixture-dependent registrations. The
desktop resources lane covers Background Remover C-I04 and MP4-to-MP3 D-E2E04.
The loopback faults lane owns the Background Remover C-E2E07 and OCR streamed
response cases. The enabled telemetry lane owns MP4-to-MP3 D-E2E05. The hosted
discovery-enabled lane runs the OCR vendor diagnostic canary with local
telemetry interception. Ordinary hosted runs cover the other registrations.
The release evidence retains the separate qualification results and their
candidate identities.

The advanced utility qualification fixtures live under `test/fixtures/`.
The regular and container browser suites verify the existing digest pins.
On hosted Linux x64, the media specification downloads the pinned FFmpeg
Builds archive and verifies its length and SHA-256 before extracting only
FFmpeg and FFprobe for native test assertions. The independent oracle and the
qualification fixtures are outside the application's public asset tree.

The GitHub-hosted default application and container suites run two browser
workers with zero retries. Provider, support database, deployment transition
and telemetry lanes retain one worker for their shared fixtures. The local
default remains one worker. The hosted container compares the
served Background Remover worker with its admitted size and digest, with
no dependency on a generated host asset.

Historical first failures remain part of the acceptance record. R1 corrected the Background Remover picker and module-worker intent, MP4 engine entry binding and the Currency browser fetch receiver. R2 replaced the emitted classic bootstrap with the prepared native module. R3 repaired isolated Currency fixtures and diagnostic correlation, catalog and presentation expectations, hydration barriers and telemetry assertions. OCR has isolated deadline and native cancellation proof. Two subsequent default-off Windows desktop Chromium cases on the same retained build used a debugger pause at the native recognition call and a same-origin HTTP 200 response with a partial core-script body. The unchanged deadlines produced safe errors, one worker termination each and successful fresh attempts. These focused registrations are separate from the B3 counts. The response-body case requires the isolated loopback fixture and skips when it is absent. Exact embedded WASM byte corruption and vendor-diagnostic canary coverage remain unverified.

## Producer measurement acceptance

Run `npm run test:e2e:telemetry` against the isolated production build. Its
headless browser captures the actual version 2 requests before they reach durable
persistence. Exercise registry-backed openings, deliberate inputs, explicit
processing and verified downloads, along with route and preference behavior.
For asynchronous owners, use the existing family tests to exercise result
invalidation, cancellation, stale work and failure without changing the
processing contract. Run the native container gate after Public runtime changes.
## Reporting v2 acceptance

`npm --prefix reporting run test:permissions` uses a disposable PostgreSQL
container ID and the actual restricted login. It audits the predecessor and
upgraded roles, tests transaction rollback and compares the seven range
coverage queries and all 35 range and traffic combinations. The Reporting
suite tests both authenticated schemas, DTO bounds, and provider isolation.
The isolated runtime test can use the same container with
`REPORTING_RUNTIME_DB_FIXTURE` set to its full ID. It runs the real SDK auth
and MCP path on loopback with fixture OAuth, the restricted PostgreSQL login,
and controlled Vercel responses.

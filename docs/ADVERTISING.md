# Advertising integration

## TinyAdz

The integration has two separate gates. Both must pass before any request is
made to TinyAdz.

### Deployment eligibility

`resolveTinyAdzMode` and `tinyAdzPageMode` in `src/module/ad/config.ts` own the
server decision from `TINYADZ_MODE`:

- `off` (default, also for empty or unknown values) is the operational kill
  switch.
- `demo` is loopback-only and requires `VERCEL_ENV` to be absent or
  `development`.
- `live` requires a production build and `VERCEL_ENV=production`. Previews and
  standalone hosts resolve to off.
- The shared support form (`NEXT_PUBLIC_SUPPORT_ENABLED=true`) forces off.

The mode is captured in prerendered pages. Changing it needs a new build and
deployment.

### Visitor eligibility

`src/module/ad/preference.client.ts` stores `{ version: 1, choice }` under the
`advertising-preference` key through `lib/storage`. Anything else, including
unavailable storage, counts as no decision. Nothing is preselected.

Until a visitor decides, the existing footer slot holds an in-flow question
with equally styled Allow advertising and Decline advertising buttons. It is
not a modal or overlay. The Privacy page holds the control for changing the
choice. Only `allow` mounts the TinyAdz containers and script. Withdrawal, from
this tab, another tab or a document restored from history, reloads any document
that had inserted the provider script. Provider storage already created in the
browser is not removed.

This choice does not cover Google advertising and does not establish legal
compliance.

### Observed provider behavior (2026-12-03)

Read from the provider's `main.js` and `manager.js` and from a real localhost
test-mode run. The provider can change either at any time.

- Script `https://cdn.apitiny.net/scripts/v2.0/main.js`, site ID
  `6b0edcc96d8c8bff56d27588`, `data-test-mode` `true` in demo and `false` live.
- `GET /api/gsc` receives the site ID, full page URL, referrer, window size,
  test mode and time zone, and returns the enabled formats.
- Ads are frames from `cdn.apitiny.net`. They receive the page URL, referrer,
  locale, time zone and pointer, click, scroll and visibility activity.
- A hidden `bot-detection` frame loads Cloudflare Turnstile. Creatives load
  assets from TinyAdz, Google Fonts, jsDelivr and an Amazon S3 bucket.
- Local storage may hold `tinyadz_lastShownTimestamps` and session storage
  `ta-corner:<site>`.
- Inline ads wait for pointer or scroll activity.
- Several `ta-ad-container` elements are supported in one document, and
  containers mounted later are filled when they intersect the viewport.
- The provider's published pages document no test-mode details, creative
  dimensions or publisher consent requirement.

Because the provider reads the referrer, `next.config.ts` sends
`Referrer-Policy: strict-origin` on every response. Without it, a catalog
document opened from a shareable tool URL would expose that URL's query.

### Publisher configuration required before activation

Formats are decided by the TinyAdz account, not by this application. In the
dashboard for iworkhere.space:

- In-content (inline): enabled.
- Centered overlay: disabled.
- Bottom-right corner: disabled.

As of 2026-12-03 the test-mode configuration returned inline and corner. The
corner format covers page content and must be disabled before `TINYADZ_MODE=live`
is set. Do not hide it with application CSS; the publisher terms forbid
obscuring ads. To check the served configuration, run the localhost demo and
inspect the `/api/gsc` response: `widgets` must contain only
`"renderMode":"INLINED"`.

### Placement

One script serves the existing AppShell footer and right slots on Home,
Discover and the canonical category pages. The footer stays in normal flow
before the site footer. The right rail is 176 px from the 1280 px breakpoint;
only the footer container mounts below it. Observed test creatives: 175 x 325
in the rail, 900 x 200 in a desktop footer and 350 x 402 at 390 px, with no
horizontal overflow. Removing and re-adding the rail by resizing refilled it.
Paid creative sizes are not published and were not observed.

Crossing the TinyAdz catalog boundary loads a fresh document, so the script
never remains in a document where tool input is entered. With AdSense
effectively enabled, every same-origin cross-path navigation does. Same-path
query and fragment changes remain in-document. Script failure records a fixed
diagnostic and leaves the site usable.

### Localhost demo

Keep `NEXT_PUBLIC_SUPPORT_ENABLED=false` and `VERCEL_ENV` unset. In PowerShell:

```powershell
$env:TINYADZ_MODE = "demo"
$env:NEXT_PUBLIC_SUPPORT_ENABLED = "false"
npm run build
npm run start -- --hostname 127.0.0.1 --port 3100
```

Open `http://127.0.0.1:3100` and choose Allow advertising. Never click demo or
live advertisements. Intercepted browser tests do not establish delivery.

### Activation and rollback

Set `TINYADZ_MODE=live` for the Production environment of the public Vercel
project only, then deploy. A correctly installed script does not guarantee a
paid creative: the provider may have no matching campaign. To roll back, set
`off` and redeploy.

## Google AdSense

## v0.4.4 review safeguards

Planned on 2026-10-26 and deployed with the v0.4.4 source. The [quality audit](reports/ADSENSE_QUALITY_AUDIT_2026-10-26.md)
does not establish AdSense approval, runtime consent configuration or live
serving. The [immediate implementation plan](plans/v0.4.4-implementation-plan.md)
preserves default-off advertising and all existing informational/error-page
exclusions.

Implemented on 2026-10-27 as v0.4.4 Batch 3:
`adsenseEnabled(flag, mode, deploymentEnvironment?)` takes an optional third
deployment-environment argument. `AdSenseEligiblePage`, the server eligibility
boundary, passes `process.env.VERCEL_ENV` explicitly. A supplied value other
than `production` (preview, development, custom or empty) denies ads even when
the public flag is `true` and NODE_ENV is production. `production` permits ads
only with the exact `true` flag and NODE_ENV production. When VERCEL_ENV is
absent, standalone production keeps the original flag-plus-mode behavior, and
two-argument callers are unchanged. The client script and slot components keep
their own flag check but are mounted only behind this server gate, so no
browser-side value can override a server denial. There is no runtime, page,
query or storage toggle. Controlled enabled tests use stubbed Google endpoints.

The current Guide finder, workflow hub and workflow pages are ad-ineligible. The original four task-guide routes redirect to workflows. Correct
metadata and richer content do not automatically make a route ad-eligible.
No new slots, vendor, Auto ads activation or consent implementation is added.

The 2026-10-27 policy refresh adds an explicit desktop/mobile layout check:
advertising and paid promotional material must not exceed actual publisher
content. Whitespace, header/footer content and links to other site content
do not count as extra publisher content. Use stubbed advertising for controlled
tests and verify actual configured serving behavior before activation; do not
invent a universal pixel ratio or slot limit. See [Google's content-versus-advertising
policy](https://support.google.com/publisherpolicies/answer/11169917). This is a
planned safeguard, not a finding that the default-off site currently violates it.

Content-review resubmission and live ad activation are separate operations.
Do not require a site to be Ready before requesting the review that may grant
that status. The external activation gate below applies before serving ads.
Verify account-provided review issues, site ownership and crawler accessibility
for resubmission; do not turn on ads merely to demonstrate site ownership.

## Public configuration

`src/module/ad/config.ts` is the single configuration owner:

| Identity | Value |
| --- | --- |
| Publisher/client | `ca-pub-7976885058339852` |
| Top/header slot | `4100977160` |
| Right-rail slot | `2496999884` |

Root metadata always includes `google-adsense-account` with the client. `public/ads.txt` always serves plain text at `/ads.txt`, with the exact line:

```text
google.com, pub-7976885058339852, DIRECT, f08c47fec0942fa0
```

Verification does not require live ads. These identifiers are public configuration.

## Page eligibility

Nine registered utilities set `adsEligible: false` for page-level AdSense
injection: Password Generator, Base64 Encoder / Decoder, URL Encoder /
Decoder, JWT Decoder, Regex Tester, Hash Generator, Text Diff, Markdown /
HTML Converter, and Text / HTML Converter. UUID Generator omits the flag,
so it retains default eligibility subject to the deployment gate. All 27
utilities are excluded from TinyAdz. Both providers use the shared document
navigation policy when they are effectively enabled.

Advertising is default-deny at the page level. Manual slots and the AdSense script are composed by `AdSenseEligiblePage`, which is used only by `ToolPageTemplate` after `/tool/[slug]` resolves a registered tool. A valid tool page includes its registered title and description, working tool UI, and related guide content where available. Unknown tool slugs call `notFound()` before the ad frame is rendered.

Registration alone does not keep a failed tool eligible. The existing `ToolErrorBoundary` now wraps the entire eligible frame and tool content; `ToolClientFrame` has no nested boundary that can swallow a rendering failure. A caught tool-render failure replaces that complete subtree with the existing ad-free “Something went wrong” fallback, removing both units, labels and reserved advertising space. Its existing tool-attributed diagnostic, safe metric and “Try again” behavior are retained. Failed retries remain ad-free; a successful retry mounts fresh eligible content and slots. The boundary is keyed by tool ID so navigation to another registered tool does not inherit a previous tool's failure state. Removing slots cannot reverse a completed request or impression or unload an executed script.

This exclusion follows [Google's policy for screens without publisher content](https://support.google.com/publisherpolicies/answer/11112688?hl=en) and its [ad placement guidance](https://support.google.com/adsense/answer/1346295?hl=en), including avoiding accidental clicks.

The root layout does not infer AdSense eligibility or render AdSense units. Home, Discover, category navigation, not-found, unknown routes, API/operational routes, and pages without the eligible tool template have no manual AdSense slots or script. Privacy and other informational pages are excluded by default. In the integrated application, `/privacy` is a public informational route and remains ineligible for manual advertising. Privacy-page acceptance must verify that it renders no `ins.adsbygoogle` elements, no Advertisement labels, and no page-composed AdSense script, including in controlled advertising-enabled tests.

The Step 9 audit demonstrated that code from an already executed synthetic
AdSense script could read tool input after client navigation on the original
candidate. Supported cross-path navigation now enters another browser document
when AdSense is effectively enabled, in either direction. The slot runtime
initializes each mounted visible element at most once. The document boundary
separates the old script's execution state from the protected page. Browser
extensions, origin storage and external services are outside that guarantee.

The implementation uses manual units only. Auto ads may inject independently of these placements in a document where the site script is present. Keep Auto ads disabled in the AdSense account while this page eligibility contract is in use. If account settings change, first configure and verify URL exclusions for every ineligible route and confirm the resulting behavior; application code cannot control the remote Auto ads runtime.

## Activation and placement

Only exact `NEXT_PUBLIC_ADSENSE_ENABLED=true` in a production build activates ads, and then only within the eligible tool-page frame when the shared support form is disabled. A deployment whose `VERCEL_ENV` is anything but `production` (for example a Vercel preview) serves no ad script, slot, label or reserved wrapper even with that flag, because the server gate denies it. `VERCEL_ENV` must therefore be present, as Vercel supplies it, in both build and runtime for the preview guard to apply. Absent/other values, development, normal CI, default Playwright and container validation render no ad slot, script, initialization or empty placeholder. Public flags are build-time settings; rebuild after changing them. Tests never click or contact live ads.

One Next Script, page-composed once with `afterInteractive` and `crossOrigin=anonymous`, loads Google's client script on an eligible tool page. Header/right slots reuse one client component and initialize each visible element at most once; width observation defers the hidden right slot. Errors use safe logging and cannot break rendering.

The eligible tool-page frame places a labeled horizontal top ad before tool content and a vertical right unit in a stable 176px column at xl (1280px), hidden narrower. The top reserves at least 100px mobile / 90px from the small desktop breakpoint, with no clipping or maximum height. This reduces insertion CLS but cannot guarantee Google's filled size. Neither slot is a utility control or receives expressive material styling. AdSense uses the tool-page frame, and the root AppShell owns the site footer.

## Public privacy disclosure (F-01)

The server-rendered `/privacy` page uses `buildPageMetadata`, the existing
AppShell and a site-wide Footer link. It is included in the public sitemap.
It describes current first-party metrics and diagnostic processing separately
from Vercel Web Analytics and currently disabled Google advertising.

Disclosure evidence is owned by `metric.ts`, `logSafety.ts`, `diagnostic.ts`,
`persistence.server.ts`, the database maintenance contracts, and
`vercelWebAnalytics.client.ts`. Local preferences are owned by `themeStorage.ts`
and `recentlyUsed.ts`; URL state by ToolClientFrame and the registry; offline
page caching by `public/sw.js`, which caches only eligible clean-path HTML pages
and allowlisted static assets and excludes query-bearing requests (disclosed in
the October 27, 2026 policy text). Tool processing remains local. The policy
does not promise that hosting providers never process IP addresses, that all
analytics are anonymous, or that database retention governs vendor logs.

Google advertising text follows [Required content](https://support.google.com/adsense/answer/1348695)
and links to Google Ad Settings and aboutads.info. It is conditional on future
activation and does not claim that consent has been collected. Before any
separately authorized activation, the publisher must confirm participating
ad vendors and applicable consent configuration and update disclosures.
Publisher identity/contact, jurisdiction-specific rights and legal basis,
hosting-log settings and vendor retention require publisher/legal review
before making additional claims; no unverified values are published.
This F-01 implementation does not establish full legal compliance, resolve
other audit findings, or claim AdSense approval. Tests exercise public SSR,
metadata, footer navigation, disclosures, desktop/mobile layout and zero live
advertising requests. Existing Observer configuration is evidence-only and
does not supply executable acceptance for this page.

## External deployment gate

Do not set the public ad flag true until the operator confirms all of:

1. AdSense site ownership verified.
2. AdSense site status **Ready**.
3. Deployed `/ads.txt` reachable and **Authorized** in AdSense.
4. Applicable Privacy & messaging / Google-certified CMP configured.
5. Auto ads remain disabled, or independently reviewed URL exclusions cover all ineligible routes and are verified against client navigation.
6. The configured desktop/mobile ad layout preserves usable tool controls and does not contain more advertising or paid promotional material than actual publisher content.

Google requires a Google-certified TCF CMP for personalized ads in the EEA, United Kingdom and Switzerland. Configure the applicable message through AdSense **Privacy & messaging** or another certified CMP; configure applicable US state privacy messages as required. No homegrown consent system is included. See [Google's current consent requirements](https://support.google.com/adsense/answer/13554116?hl=en). Repository code does not prove legal compliance, site Ready, ads.txt authorization, CMP configuration, real serving or revenue.

AdSense reports business ad performance. [Application observability](OBSERVABILITY.md) reports technical effects (CLS/LCP/INP and failures). No application impression/click/revenue telemetry is added.

## Validation and production packaging

Focused unit coverage validates the eligible page frame, stable IDs, disabled output, duplicate-safe initialization, tool failure/retry and boundary reset between tools. Root-layout assertions inspect all four advertising-slot props and include negative fixtures that prove accidental slot composition is detected. `test/e2e/ads-eligibility.spec.ts` checks the default-off build and, with `E2E_ADS_ENABLED=true`, a production build with a stubbed AdSense script and blocked Google ad endpoints. It covers direct invalid routes, eligible and ineligible server output, mobile/desktop placement, navigation in both directions, and repeated navigation. A browser-only Text Encoder fault during the word counter's render exercises the actual tool boundary, ad-free fallback, unsuccessful/successful retry and subsequent navigation without adding a public failure route. `npm run test -- src/component/tool/ToolPageTemplate.test.tsx src/component/tool/ToolErrorBoundary.test.tsx src/app/layout.test.tsx src/module/ad/ad.test.tsx` runs the focused unit contracts; `npm run test:e2e -- test/e2e/ads-eligibility.spec.ts` runs the matching production-build browser scenarios. Three controlled modes are kept separate and none counts as evidence for another. Default-off: no flag or `VERCEL_ENV`; the standard gates. Preview denial: build and runtime with `NEXT_PUBLIC_ADSENSE_ENABLED=true` and `VERCEL_ENV=preview`, `E2E_ADS_ENABLED` unset; the preview scenario in `ads-eligibility.spec.ts` asserts no script, slot, label, rail, reserved wrapper or Google request on valid tools (a default-off build skips it). Enabled: build and runtime with the flag `true`, `VERCEL_ENV=production` and `E2E_ADS_ENABLED=true`, with Google endpoints stubbed. In the enabled mode the shared fixture's abort of Google requests makes tool-page visits in other specs (such as `privacy.spec.ts`) log an ad-script error, so run only `ads-eligibility.spec.ts` there. The 2026-10-27 controlled layout review (stubbed ads, 1280x720 and 390x844, three tools) found the labeled top unit above the title, a right rail from 1280px, tool controls within the first viewport and no horizontal overflow. Empty stubbed units do not prove real ad-serving size or policy compliance; verify configured serving behavior before activation. Container smoke explicitly builds both public enable flags false and verifies exact `/ads.txt` body/content type and `/api/health`, then runs desktop/mobile E2E. No real impression is claimed. Docker production builds accept the two explicit public flag build arguments, defaulting false; activation requires the external gate and a separately authorized deployment.

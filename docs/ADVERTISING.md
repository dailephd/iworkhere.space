# Advertising integration

## v0.10.0 advertising review

The [roadmap](ROADMAP.md#version-0100--observability-visitor-analytics-and-advertising-review)
includes a review of all 45 utilities. The review retained the 27 exclusions
and the 18 inherited AdSense declarations. Four inherited tools remain
candidates for qualification. Fourteen need a separate privacy decision before
activation because they accept files, flexible text or a shareable expression.
Both providers remain disabled. The investigation recovered historical
exclusion decisions. The historical roadmap records a publisher-reported
“Low value content” rejection. The underlying cause and any applicable minimum
traffic threshold remain unverified. Publisher and site review, consent, and
activation each require separate evidence.

## TinyAdz

The provider is integrated in local development. The intercepted browser
acceptance verified placements and isolation. Real demo delivery, creative
fit in the existing rail, provider fill after resize and the inline-only
publisher-dashboard setting remain unverified. Live delivery is disabled.

The deployment and mode gate is in `src/module/ad/config.ts`.
`TinyAdzShell` connects the existing AppShell slots, `TinyAdzScript` loads
the provider once per eligible document, and `TinyAdzSlot` labels each
`ta-ad-container`. Script failure records a fixed diagnostic and leaves
navigation and search available. Header and left slots remain inactive.

For v0.6.1 production, TinyAdz stays off. The owner deferred all TinyAdz-specific
release verification and further test corrections to a separately authorized
activation task. Historical failures remain recorded. Existing advertising
denial, privacy, consent and provider-isolation checks remain release coverage.
v0.7.0 activates no advertising: both live providers stay disabled.

The default mode is `TINYADZ_MODE=off`. Empty and invalid values also resolve
to off. The setting is resolved by the root layout and may be captured in
prerendered pages. Rebuild after changing it for production, or restart the
local development server. To roll back, set it to `off` and rebuild.

For the controlled localhost demo, run
`npm run test:e2e:lane -- tinyadz-demo`. It builds with `TINYADZ_MODE=demo`
and an unset `VERCEL_ENV`, verifies served lane identity and intercepts the
exact loader URL through the provider-isolation fixture. The application
uses `data-test-mode="true"` in demo mode. The hostname gate restricts demo
to loopback and the deployment gate denies it on Vercel preview and production.


One asynchronous script serves the existing AppShell footer and right slots on
Home, Discover and the canonical category pages. The footer remains in normal
flow immediately before the site footer. The right rail is 176 px at the
existing 1280 px breakpoint. Only the footer container mounts at narrower widths.
On resize the right container follows the breakpoint. A fresh desktop document
is the supported way to test initial right-rail fill, as the provider exposes
no verified refresh method for the newly mounted container.

The shared advertising navigation policy uses a fresh document when navigation
crosses the TinyAdz catalog boundary. With AdSense effectively enabled, it uses
a fresh document for every same-origin cross-path navigation. The header Search
button follows this policy. Same-path query and fragment changes remain
in-document. Both providers are suppressed when the shared support form is
enabled. AdSense keeps its existing tool eligibility and does not share a
TinyAdz catalog document.

Live delivery would use `data-test-mode="false"` and requires explicit
`TINYADZ_MODE=live`, a verified Vercel production deployment, eligible pages,
and a verified visitor consent decision. The current deployment boundary has no
verified TinyAdz consent signal and keeps live delivery off. Before activation,
verify actual provider privacy requirements and publisher settings, update
disclosures where needed, and confirm creatives fit the existing 176 px rail.

## Google AdSense

## v0.4.4 review safeguards

Planned on 2026-10-26 and deployed with the v0.4.4 source. The [quality audit](reports/ADSENSE_QUALITY_AUDIT_2026-10-26.md)
does not establish AdSense approval, runtime consent configuration or live
serving. The immediate implementation plan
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

In v0.9.0, 27 of 45 registered utilities explicitly set `adsEligible: false`
for page-level AdSense injection. The v0.5.0 exclusions are Password Generator,
Base64 Encoder / Decoder, URL Encoder / Decoder, JWT Decoder, Regex Tester,
Hash Generator, Text Diff, Markdown / HTML Converter and Text / HTML Converter.
v0.6.0 adds Timestamp / Date Converter, Age Calculator and Percentage Calculator
(12 total). v0.7.0 adds Temperature, Volume, Area, Speed and Data Storage
Converters (17 total). v0.8.0 adds Pressure, Energy, Power, Fuel Economy and
Angle Converters (22 total). v0.9.0 adds EXIF Viewer / Remover, Image-to-Text,
Background Remover, MP4-to-MP3 and Currency Converter (27 total).
Eighteen tools omit the flag, including the general Calculator and UUID
Generator. Their inherited eligibility is subject to the deployment gate.
All 45 utility routes are excluded from TinyAdz.
Registry tests assert eligibility by tool identity, never by list position. Both providers use the shared document
navigation policy when they are effectively enabled.

Local file processing describes where the application executes the operation.
The AdSense loader executes in the tool document under its CSP. Code that runs
there can read ordinary form state and rendered results. A separate-origin ad
creative, if served in an iframe, would leave the loader's document privileges
in place. Fresh-document navigation limits script carryover between pages.
The controlled Calculator fixture demonstrates same-document form access and
fresh documents at the eligibility boundaries. Before enabling the shared
production flag, resolve the deferred routes through an accepted change to
their eligibility or a separately reviewed same-page privacy boundary.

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

Only exact `NEXT_PUBLIC_ADSENSE_ENABLED=true` in a production build activates ads, and then only within the eligible tool-page frame when the shared support form is disabled. A deployment whose `VERCEL_ENV` is anything but `production` (for example a Vercel preview) serves no ad script, slot, label or reserved wrapper even with that flag, because the server gate denies it. `VERCEL_ENV` must therefore be present, as Vercel supplies it, in both build and runtime for the preview guard to apply. A supplied non-production `VERCEL_ENV` (including an empty value) denies serving. An absent `VERCEL_ENV` retains the standalone flag-plus-`NODE_ENV` behavior described above. Development, normal CI, default Playwright and container validation use disabled advertising defaults and render no ad slot, script, initialization or empty placeholder. Public flags are build-time settings; rebuild after changing them. Tests never click or contact live ads.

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
page caching by the served worker (`src/app/sw.js/`, v0.6.1 M4; formerly
`public/sw.js`), which caches only eligible clean-path HTML pages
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

## Owner-side prerequisites for live delivery

- `CONTROLLED_PROVIDER_ACCEPTANCE` = applicable final v0.6.1 PR and master
  lanes passed with isolated doubles; the dedicated TinyAdz Demo lane was
  excluded from publication by the Step 7D owner decision. R9 and later
  native failures remain in the maintenance ledger.
  TinyAdz-specific verification remains outstanding for separate activation.
  GP-07 verified production AdSense false and TinyAdz default-off before merge.
- `LIVE_PROVIDER_ACCEPTANCE` = blocked on the owner-side prerequisites below.
- `ADVERTISING_ACTIVATION_AUTHORIZED=false` for v0.6.1 maintenance and v0.7.0.

### AdSense

1. Confirm the publisher account is approved and permitted to serve. Add the
   exact public site, complete publisher/site ownership verification with the
   account's supported method, obtain site approval and record **Ready**.
   [Google site verification and review](https://support.google.com/adsense/answer/12169212)
2. Verify the deployed `/ads.txt` contains the correct seller record for the
   approved publisher ID and that AdSense reports **Authorized**. The project
   requires this as an activation gate. [Google ads.txt guide](https://support.google.com/adsense/answer/12171612)
3. Confirm the applicable consent and privacy messages, including any applicable
   US state requirements. Apply Google's certified CMP requirement for ad
   serving in the EEA, United Kingdom and Switzerland using a Google-certified
   CMP integrated with the IAB TCF. Verify the effective vendor and consent
   configuration and update public disclosures for actual data use and choices.
   [Google CMP requirements](https://support.google.com/adsense/answer/13554116),
   [Google disclosure requirements](https://support.google.com/adsense/answer/1348695)
4. Keep Auto ads disabled for the manual-placement contract. If the owner
   later reviews an Auto ads configuration, record and validate exclusions for
   ineligible routes and navigation. Verify desktop/mobile placement,
   usable tool controls and the balance of advertising and publisher content.
   [Google Auto ads settings](https://support.google.com/adsense/answer/9262418),
   [Google page exclusions](https://support.google.com/adsense/answer/9262311)
5. Obtain a security-owner decision on the script trust boundary and qualify
   the actual remote loader against the accepted CSP under separate
   authorization. AdSense configuration adds `'strict-dynamic'`. A trusted
   script can load further scripts through non-parser-inserted elements.
   Injected markup without a nonce remains blocked. The accepted policy also
   uses `https:` in its connection, image and frame directives. Review the
   actual delivery hosts and trust delegation before authorizing live execution.
6. Obtain explicit production deployment and activation authorization.

### TinyAdz

1. Confirm publisher account readiness, registration of the exact site, site
   approval and provider authorization for live delivery. Confirm the site
   ID, approved loader version and permitted formats.
   [TinyAdz publisher setup](https://tinyadz.com/publishers),
   [TinyAdz publisher terms](https://tinyadz.com/terms-and-conditions)
2. Obtain an approved integration that supplies a verified visitor consent
   decision to the existing live gate. The current layout supplies no such
   signal. Update disclosures for actual visitor data collection and choices.
   [TinyAdz privacy policy](https://tinyadz.com/privacy-policy)
3. Verify inline-only settings, eligible catalog routes, desktop and mobile
   creative fit and resize behavior, and actual remote script/CSP compatibility
   under separate authorization. The policy gives the TinyAdz loader origin a
   script and connection allowance. Review actual remote requirements with
   the security owner before live use.
4. Obtain explicit production deployment and activation authorization.

The M2-R1 request-specific nonce policy and worker policy remain the
application baseline. A provider that needs an unapproved expansion of script
or network permissions remains blocked until the security owner accepts a
compatible integration. Controlled doubles qualify the application contract
with synthetic loaders. Remote-loader behavior requires separate evidence.
[Application observability](OBSERVABILITY.md) records technical effects.
AdSense owns business ad performance reporting.

## Validation and production packaging

Use the [isolated browser lanes](TESTING.md) for controlled AdSense, TinyAdz
demo, combined, preview, support and enabled-discovery acceptance. Run
`npm run test:e2e:lane -- <lane>` using a name from `script/e2eLane.ts`.
Default-off tests use the canonical build and ordinary browser command.
The shared fixture supplies only the lane's exact loader doubles and the
loopback deny proxy blocks external traffic. Build and runtime identity are
checked before tests run. Each result belongs to its own mode.

The unit contracts cover frame and slot eligibility, initialization and
tool-error fallback. Browser contracts cover invalid routes, support
suppression, placement, absence of reserved space, provider failure and
navigation privacy boundaries. The v0.9.0 registry guard identifies 27 excluded
tools (22 in v0.8.0, 17 in v0.7.0, 13 at its B1 checkpoint, 12 in v0.6.1),
and the TinyAdz browser guard enumerates all 45 utility routes. The five v0.8.0
converters remain `adsEligible: false`. Both live advertising providers remain
disabled under the documented release configuration.
The 2026-10-27 controlled layout review used three tools at 1280x720 and
390x844 and recorded the labeled top unit, desktop rail and no horizontal
overflow. The container gate uses disabled advertising defaults and verifies
the exact `/ads.txt` body and content type along with `/api/health`.

## v0.9.0 utility eligibility

The v0.9.0 catalog has 27 explicitly advertising-ineligible tools. EXIF Viewer / Remover, Image-to-Text, Background Remover, MP4-to-MP3 and Currency Converter are all ineligible. Eligibility remains registry-owned and the existing provider defaults still apply. Controlled enabled-lane verification requires matching compile-time public flags. See [testing](TESTING.md#v090-private-acceptance).

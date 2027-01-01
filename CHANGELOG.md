# Changelog

## v0.12.0 — Animation and Multipage Images — 2026-12-30

Published as [GitHub Release v0.12.0](https://github.com/dailephd/iworkhere.space/releases/tag/v0.12.0). See [project status](docs/project-status.md#v0120-animation-and-multipage-images) for validation and deployment records.

- Inspect GIFs with disposal-aware previews and download selected frames as PNG or an ordered ZIP. Create static GIFs and edit animated GIFs with frame ordering, delays, loops, geometry and palette controls.
- Extract frames from qualified APNG and animated WebP sources and convert among GIF, APNG and animated WebP with timing-loss feedback.
- Inspect qualified TIFFs and export selected pages to PNG, JPEG or WebP. Create single-page and multipage TIFFs with uncompressed or lossless Deflate strips.
- Prepare clips from qualified AVC MP4 files and export sampled GIFs in browsers with the required native decoder.
- Add practical steps, examples, output checks and limits to the four browser-local workflows. PDF pages for slides can package verified PNG or JPEG results in a ZIP of up to 20 images and 25 MiB of image bytes.
- Start the Guide finder with eight categories, distinguish MP4 audio extraction from clip-to-GIF, and link to nine separate Image Converter operations. Browse and recommendations share practical instructions.

## v0.11.1 — Application integrity maintenance — 2026-12-27

Published as [GitHub Release v0.11.1](https://github.com/dailephd/iworkhere.space/releases/tag/v0.11.1). See [project status](docs/project-status.md#v0111-application-integrity-maintenance) for deployment and validation records.

- Restore dedicated catalog icons and make public operations searchable.
- Align image tool, category, workflow and Guide instructions with available controls and results.
- Check checkout byte preservation and release-source completeness, and qualify local builds through an explicit distribution contract.
- Use controlled production promotion with verification of the prebuilt Vercel artifact.

## v0.11.0 — Image Conversion and Photo Preparation — 2026-12-25

Published as [GitHub Release v0.11.0](https://github.com/dailephd/iworkhere.space/releases/tag/v0.11.0).

- Image Converter adds static SVG rasterization and geometric PNG/JPEG tracing, selected ICO frames and multi-size ICO, qualified BMP, and still AVIF decode and encode.
- Image Resizer adds fit, crop, pad, focal controls, physical sizing and verified variant downloads and ZIP.
- Image Compressor adds constrained byte targets, lossless PNG fallback, format comparison and sequential batches.
- HEIC Converter adds JPEG/PNG/WebP batches, selected top-level images and ZIP with the pinned rebuild.2 decoder.
- Background Remover adds local background composition, mask correction with undo, edge inspection and batch framing using the existing model.

The catalog stays at 45 tools and four workflows. See the [distribution and delivery requirements](docs/DEPLOYMENT.md#v0110-image-tool-distribution).

## v0.10.0 — Observability, Visitor Analytics and Advertising Review — 2026-12-21

Published as [GitHub Release v0.10.0](https://github.com/dailephd/iworkhere.space/releases/tag/v0.10.0).

- Privacy-preserving traffic classification distinguishes potential external visitors, owner and test activity, known automation, and traffic of unknown origin. Navigation and tool activity are measured separately.
- Version 2 measurements and Reporting share aggregate definitions with the Dashboard's Overview, Acquisition, Tools and workflows, Reliability, and Data quality views. Version 1 historical measurements and MCP execution counts remain compatible.
- Additive migration 004 preserves historical data. Reporting uses eight additional column-level read permissions. Operational health reports incomplete monitoring evidence explicitly.
- Optional Vercel Web Analytics has separate availability and credentials. Reports do not infer sessions or include unverified Search Console data.
- The advertising review retains 18 AdSense candidates, 27 exclusions, and 14 activation deferrals. AdSense remains disabled.
- The TinyAdz integration is removed.

## v0.9.0 — Advanced Utilities — 2026-12-17

The public application package is `0.9.0`. Dashboard and Reporting use their
independent `0.1.0` versions. Published as [GitHub Release v0.9.0](https://github.com/dailephd/iworkhere.space/releases/tag/v0.9.0).
See [project status](docs/project-status.md#v090-advanced-utilities) for the separate
release and deployment records.

### Added

- **EXIF Viewer / Remover** inspects image metadata and removes supported metadata from baseline JPEGs while preserving compressed image data and required orientation.
- **Image-to-Text** extracts English text from images in a browser worker.
- **Background Remover** uses the bundled U2NETP model to create a PNG with a transparent background.
- **MP4-to-MP3** converts the first supported AAC audio stream in an MP4 file to MP3 in the browser.
- **Currency Converter** uses dated European Central Bank reference rates. Amounts and currency selections stay in the browser.

### Changed

- The catalog has 45 tools across eight categories, including 13 converters. The sitemap contains 64 canonical URLs. The five new utilities bring the advertising-ineligible total to 27.
- HEIC Converter uses `heic-to 1.5.2-rebuild.1`. The decoder's [notices, exact source and recipient materials](THIRD_PARTY_NOTICES.md#heic-to-152-rebuild1) are available alongside it. The historical decoder has a separate source-correspondence record and [contact pathway](https://iworkhere.space/contact).
- [Third-party notices](THIRD_PARTY_NOTICES.md) describe the U2NETP attribution and the FFmpeg/LAME corresponding source and relinking materials. The release build verifies the exact distributed files and delivery terms.

## v0.8.0 — Converter Utility Expansion (Wave 2) — 2026-12-14

Public application package `0.8.0`; Dashboard and Reporting remain `0.1.0`.
Published as [GitHub Release v0.8.0](https://github.com/dailephd/iworkhere.space/releases/tag/v0.8.0) and deployed to Vercel Production on
2026-12-14. See [project status](docs/project-status.md).

### Added

- Pressure Converter: Pa, kPa, MPa, bar, mbar, standard atmospheres, psi and Torr, as nonnegative absolute pressure (no gauge-to-absolute conversion or mmHg).
- Energy Converter: J, kJ, MJ, Wh, kWh, thermochemical calories and kilocalories and International Table BTU, for signed values.
- Power Converter: W, kW, MW, mechanical horsepower and metric horsepower as distinct units, for signed values.
- Fuel Economy Converter: US mpg, Imperial mpg, km/L and L/100 km, converting fuel efficiency and consumption reciprocally for values greater than zero.
- Angle Converter: degrees, radians, gradians, turns, arcminutes and arcseconds, signed and multi-turn. Conversions that do not involve radians are exact rational arithmetic; nonzero conversions between radians and other units use a certified rational enclosure of pi and are labelled approximate, with a rounding notice.

### Changed

- Converters holds twelve tools. The catalog is 40 tools, 58 canonical sitemap URLs, 52 page-title entries, 52 Guide finder nodes (44 recommendations, twelve converter choices) and 22 advertising-ineligible tools.
- Search, related links, usage guides, catalog icons and the generated reporting identity include the five tools. The Speed guide and finder point to Fuel Economy.
- The converter category guidance states which results are exact, rounded, approximate or out of the display range.
- The five tools use the existing controlled converter form, process values in the browser, are client-only and offline-capable, persist nothing, share no query state and are excluded from advertising. They are not precached: a converter works offline after its page has been loaded once.
- Existing tools keep their identities and behavior.

### Compatibility

- The private converter arithmetic adds a forced 18-significant-digit formatter used only by Angle, and the shared converter form adds an optional result disclaimer. Existing formatting and the other converters' presentation are unchanged. No new runtime dependency, persistence, API or service-worker change.
- The matching Dashboard reporting identity must be deployed before or with the public application.

### Limitations

- Results are mathematical conversions of the entered value; they do not establish measurement accuracy.
- A few valid long Fuel Economy inputs have an exact reciprocal needing more than 100 fraction digits and are reported as out of range rather than rounded.
- Authenticated Preview acceptance and physical-device acceptance are not claimed.

### Testing

- Independent numerical oracles over the 205 new ordered unit pairs, recorded mutation controls, shared result-bound tests, component, browser, telemetry, privacy, route-loading and warmed-offline coverage.
- Browser-test reliability: the theme journeys now wait for the page to be interactive before typing.
- The release commit is qualified separately; see [CI/CD](docs/CI_CD.md#v080-release-gates).

## v0.7.0 — Converter Utility Expansion — 2026-12-12

Public application package `0.7.0`; Dashboard and Reporting remain `0.1.0`.
The numbered GitHub Release and Vercel Production deployment are separate
records. See [project status](docs/project-status.md).

### Added

- Temperature Converter: Celsius, Fahrenheit and kelvin absolute temperatures with exact absolute-zero validation (no temperature intervals or Rankine).
- Volume Converter: mL, L, m³ and cm³ plus distinct US liquid and Imperial fluid ounces, pints, quarts and gallons (no dry measures or cups).
- Area Converter: mm², cm², m², km², hectares, in², ft², yd², international acres and mi² (no survey-foot variants).
- Speed Converter: m/s, km/h, mph, ft/s and knots as a nonnegative scalar (no direction or Mach number).
- Data Storage Converter: case-sensitive bit, byte, decimal kB to PB and binary KiB to PiB, with exact terminating decimal output.

### Changed

- Converters holds seven tools. The catalog is 35 tools, 53 canonical sitemap URLs, 47 page-title entries, 47 Guide finder nodes (39 recommendations, seven converter choices) and 17 advertising-ineligible tools.
- Search, related links, usage guides, catalog icons and the generated reporting identity include the five tools. The Length guide points to the separate Area and Volume tools, and the privacy page states that converters and calculators process input in the browser.
- All five tools are client-only and offline-capable, persist nothing, share no query state and are excluded from advertising.
- Each converter's implementation loads only on its own route and is not precached; a converter page works offline after it has been loaded once.
- The existing tools, including Length, Weight and QR Code Generator, keep their identities and behavior.

### Architecture

- One private exact-rational arithmetic owner (64-character input cap, up to 30 integer and 24 fractional digits, 18-significant-digit rounding only for nonterminating results), five quantity-specific domain modules and one presentation-only `ConverterForm`, all under the new `src/module/tool/converter/` directory and `src/component/tool/`. No new runtime dependency, persistence, API or service-worker change.

### Testing

- Independent numerical oracles over all 422 ordered unit pairs, recorded mutation controls, shared result-bound tests, component, browser, telemetry, privacy, route-loading and warmed-offline coverage. The implementation candidate `639b5a66` passed 5843 public, 283 dashboard and 164 Reporting tests, the 18 hosted application jobs including the provider lanes and container validation, and CodeQL. The release commit is qualified separately.

### Limitations

- Results are mathematically exact conversions of the entered value (rounded to 18 significant digits when they do not terminate); they do not establish measurement accuracy.
- Authenticated Preview acceptance and physical-device acceptance are not claimed.
- One earlier, unreproduced theme-acceptance timeout remains on the DEF-21 watch list.

## v0.6.1 — Correctness, Security and Architecture Maintenance — 2026-12-09

Public application package `0.6.1`. Dashboard and Reporting retain independent
`0.1.0` versions. Production deployed on 2026-12-09 from `9ad55f74359a34ca11b1ea5415c7e6e4fae8a65d`.
All 18 required merged-master application checks and both CodeQL analyses passed.
[Numbered GitHub Release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.6.1)
published 2026-12-09T22:45:26Z; annotated tag object
`e41d123b7de4e2113d14036c8f46f35da0d0efe6` resolves to the deployed commit.
See [project status](docs/project-status.md) for production acceptance.

- Give missing routes explicit noindex metadata and return HTTP 400 for malformed dynamic parameters.
- Apply per-document CSP nonces across all three apps and verify worker policy against served scripts and WASM.
- Separate catalog metadata from lazy tool implementations and preserve all 30 utilities.
- Bind offline documents and worker caches to their build generation, including waiting, retirement and nonce/header replay.
- Share clipboard result handling across 12 tools and suppress stale outcomes.
- Improve browser reliability, isolate the test environment and expand hosted provider, database, permissions and standalone coverage.
- Reconcile historical evidence links and suppress automatic Vercel deployments from `validation/**`.

- Establish CodeQL default setup and active master protection; correct the Windows
  validation subprocess boundary, loopback fixture HTML reflection, and PDF/Regex
  test hydration sequencing without changing application behavior.

Live advertising stays disabled. TinyAdz-specific qualification is deferred to
separate activation; ordinary and mixed-provider privacy and denial checks remain.
The maintenance plan preserves the
historical failures, accepted code-rot limitation and outstanding acceptance.

## v0.6.0 — Time & Everyday Calculators — 2026-12-05

Public application package `0.6.0`; Dashboard and Reporting remain `0.1.0`. GitHub Release and production deployment identity are separate records.

### Added

- Timestamp / Date Converter: explicit Unix seconds or milliseconds and Gregorian date, time and UTC offset, with UTC, browser-local and Unix results.
- Age Calculator: calendar years, months and days, completed periods and the next birthday on a chosen date.
- Percentage Calculator: five calculation types with bounded exact decimal arithmetic. Its operands request the text keyboard so negative values can be typed on mobile devices.

### Changed

- Time now holds three tools and Math two, with updated category guidance and one new Guide finder question for each. The catalog is 30 tools and 48 canonical sitemap URLs.
- Search, related links, usage guides, catalog icons and the dashboard's generated reporting identity include the three tools.
- All three tools are client-only, persist nothing, share no query state and are excluded from AdSense.

### Fixed

- Long Time Arithmetic results stay inside the result panel at narrow widths. Calculation and `HH:MM` output are unchanged.

### Testing

- Unit, component, browser, offline, privacy and telemetry coverage for the three tools.
- Regression coverage for operation-only loading of the HEIC, Markdown / HTML and HTML parsing runtimes.
- Test-only synchronization correction for the advertising-isolation journeys.
- Updated remaining browser inventory expectations to 30 tools and 48 sitemap URLs and registered the three new journey owners.

### Security

- Development dependencies only, in the public application, Dashboard and Reporting: `cross-spawn` 7.1.2 (GHSA-w3gc-668g-rf8f) and, under `@typescript-eslint/typescript-estree`, `minimatch` 11.0.10 (GHSA-3924-r96c-gp9w). Production dependencies are unchanged.

### Architecture

- Completed the measured [post-catalog checkpoint](docs/reports/V0_6_0_CATALOG_ARCHITECTURE_CHECKPOINT.md). Shared client JavaScript grew by 36,956 decoded bytes per route; that and the other findings are deferred follow-ups, not changes in this version.

## v0.5.0 — Developer & Text Utility Suite — 2026-12-03

Published as the numbered GitHub Release. Production deployment identity and live advertising activation are separate records.

- Added Password Generator, UUID Generator, Base64 Encoder / Decoder, URL Encoder / Decoder, JWT Decoder, Regex Tester and Hash Generator to Developer. Added Text Diff and Markdown / HTML Converter to Text. Home, Discover, category pages, the Guide finder and sitemap include all 27 tools.
- Expanded the existing Markdown route to convert in both directions using CommonMark and the existing HTML extraction route into the Text / HTML Converter. Both present source output. Text / HTML adds configurable extraction and generation, local UTF-8 file import and exact local downloads.
- Regex and both converters use dedicated workers with validated messages, bounded processing, termination and cancellation. Corrected Turbopack's browser resolution of the named-character decoder for production Markdown workers. Updated Next.js to 16.4.6 in the separately authorized security update.
- Integrated default-off TinyAdz with the existing desktop right and in-flow footer slots. Catalog-to-protected navigation uses a fresh document in demo mode. Support-enabled configuration suppresses TinyAdz. Nine tools explicitly exclude page-level AdSense injection, while UUID Generator retains default eligibility. Extended the existing advertising navigation boundary to AdSense and suppressed both providers in support-enabled documents.
- Updated the separate dashboard to Next.js and eslint-config-next 16.4.6. Resolved the Windows cross-spawn advisory with 7.1.0 across the public application, Dashboard and Reporting lockfiles. Aligned TypeScript ESLint at 8.74.0 in both applications and resolved the minimatch findings with 11.0.8. Patched the dashboard test and lint toolchain with Vitest and its mocker at 4.1.12, Vite at 8.3.3, and Zod at 4.6.6.
- Restricted hosted Contact email delivery to Vercel Production. Support-suppression tests use a deterministic Turnstile fixture and block unexpected provider requests. CI runs the support database smoke and browser submission journey against disposable PostgreSQL and loopback provider substitutes.

## v0.4.4 — Site Quality & Search Recovery — 2026-11-28

- Restored descriptive browser titles and page metadata, corrected calculator,
  converter and time arithmetic behavior, and kept Calculator edits and Clear
  in the current document for offline and sharing reliability.
- Hardened advertising eligibility, including Vercel preview denial. The
  service worker uses network-first HTML navigation and an allowlisted static
  cache. Advertising remains default-off.
- Added four verified file examples, bringing the total to nine. Expanded
  browser regression coverage for PDF limits and downloaded HEIC output.
- Made Home a searchable catalog of the existing 18 tools across seven
  categories, with improved Discover and category navigation. Added four
  browser-local file workflows and an interactive Guide finder. The four
  legacy manual-guide URLs redirect to their workflows. The sitemap lists
  36 canonical public routes.
- Refreshed sitewide appearance and accessibility while preserving content,
  keyboard access and control reachability. The tool page frame owns tool-open
  telemetry, so query changes and duplicate child emissions do not inflate
  new opens.
- Added authenticated aggregate reporting through the separate Reporting MCP
  service and durable operational health evidence. Automatic health collection
  remains deferred and the documented health state is `INSUFFICIENT_EVIDENCE`.
- Updated the public website and protected dashboard to Next.js 16.4.5 for
  applicable advisories.

The October 28 implementation checkpoint covered the initial site-quality
work and its validation. The November 18 deployment checkpoint records the
sitewide refresh, reporting and security maintenance in Production. At that
checkpoint v0.4.3 was the latest numbered GitHub Release. The application
version, source integration, numbered release and Production deployment each
have their own evidence.

## v0.4.3 — Utility Value, Trust & Discoverability — 2026-10-21

- Added a task-first homepage, improved Discover navigation, and distinct task
  guidance across the seven populated categories while retaining all 18
  utilities and search.
- Added five original, verified worked examples for existing PDF and image
  tools, with measured source/output facts, reproduction steps and limitations.
- Added publisher About and Contact Us pages, plus the direct Resend contact
  integration. Source code does not configure external Resend or Vercel
  settings. Production was configured independently and operationally verified
  on 2026-10-21: the contact API returned HTTP 200, delivery to the configured
  inbox was confirmed from the verified `contact@iworkhere.space` sender, and
  the Production Firewall rate limit was verified enabled.
- Added Resend 6.16.0 for direct contact email.
- Added the expanded footer action order Contact Us, conditional Report Issues,
  and Privacy Policy, with privacy disclosure and accessibility improvements.
- Added `/about` and `/contact` to the canonical public sitemap, bringing it to
  30 URLs. Production deployment and Contact delivery were verified separately
  from source integration. Report Issues and advertising remain default-off;
  no AdSense acceptance or activation is claimed.
- Added regression coverage for the new content, routes, contact behavior,
  privacy, accessibility, and existing advertising and footer contracts.

## v0.4.2 — User Reporting & Retractable Site Chrome — 2026-10-20

Published as the numbered GitHub Release on 2026-10-20. GitHub release
publication does not establish the identity or health of the Vercel production
deployment.

- Added anonymous problem reports and suggestions through an accessible dialog,
  with selectable report context and optional contact details with explicit
  follow-up consent. The reporting interface is available only in builds with
  `NEXT_PUBLIC_SUPPORT_ENABLED=true`, which remains disabled by default.
- Added a dedicated support API with strict validation and abuse controls,
  durable support database storage, and an idempotent transactional delivery
  outbox with bounded retries, dead-letter handling and visible delivery
  status.
- Added private GitHub issue and Resend notification adapters, plus protected,
  read-only support dashboard views. These integrations are code capabilities;
  no external provider or production credential is claimed as provisioned.
- Added a retractable header/navigation control and a fixed, retractable footer
  with a persisted preference and report access in both states.
- Improved content clearance, visual viewport and safe-area behavior, and
  keyboard and assistive-technology access across the header, footer and dialog.
- Added integrated browser, database, provider-adapter and regression coverage
  while preserving the existing utility catalog and browser-local utility
  functionality.


## v0.4.1 — UI and Converter updates — 2026-10-11

Published as the numbered GitHub Release on 2026-10-11. PR #32 merged to
`master` at `90a718458e6fd2e3e80eb190cd7d55748bd1f6bb`, which is the
annotated `v0.4.1` tag target. Release publication does not establish the
identity or health of the latest Vercel production deployment.

- Included the post-v0.4.0 privacy page, eligibility-gated AdSense placements,
  tool guides, Slugify accessibility improvements and Le branding. Advertising
  remains subject to external activation requirements.
- The public `/privacy` route brings the registry-derived sitemap from the 27
  URLs in v0.4.0 to 28 canonical URLs.
- Grouped the homepage into accessible, responsive populated registry
  categories, retaining one card for each of the 18 tools and a direct All
  tools link. Geometry regression coverage checks 153 card pairs and 21
  section pairs at desktop and mobile sizes.
- Made Calculator keyboard `=` run the expression, matching Enter and the
  on-screen equals button.
- Added Mineral Research, Oxblood Atelier, Signal Green, Cobalt & Terracotta,
  Amber & Graphite, and Violet & Graphite to the existing appearance system.
  All six support Light, Dark and System modes; fixed-dark One Dark remains,
  and Violet & Graphite / System is the default.
- Replaced public Everyday with `converter`, titled Converters. Length and
  Weight remain there; QR Code Generator moves to Developer.
- Preserved all tool URLs and added a permanent redirect from
  `/category/everyday` to `/category/converter`.
- Migrated category color tokens while preserving values across all palettes.
- Converter expansion remains an unapproved v0.7.0/v0.8.0 proposal; frozen
  v0.5.0/v0.6.0 scope is unchanged.

The historical v0.4.0 decision below is preserved.

## v0.4.0 — Core Text, Data & Sharing Utilities — 2026-10-08

This release completes the canonical developer category and adds three
browser-local utilities. The registry contains 18 tools across seven populated
categories and produced 27 canonical sitemap URLs at release. The privacy route
and converter-category migration were introduced afterward in v0.4.1 source.

### Catalog and categories
- Added the canonical `developer` category with a single runtime category-definition owner; canonical order is document, text, math, everyday, time, image, developer.
- Corrected the related-tools heading so it names the related tools' own category (the JSON Formatter now shows "Related text tools"), with a neutral "Related tools" for mixed sets.

### JSON
- Added the JSON Formatter / Validator: strict RFC 8259 validation, lexical-preserving format and minify, stable positioned errors, a 1 MiB UTF-8 input limit and a pretty-output size guard (Minify stays available). Processing is browser-local.

### Text
- Added the Word / Character Counter: Unicode word, grapheme-cluster character, non-whitespace character and line counts, with a 1 MiB UTF-8 limit. Counts update live without per-keystroke telemetry.

### QR
- Added the QR Code Generator: browser-local generation, fixed error-correction level M, a 2048 UTF-8 byte limit, a fixed 512 × 512 black-on-white PNG preview and download. The encoder loads lazily and creates PNG output synchronously for reliable preview and download.

### Dependencies
- Added exact-pinned production dependency `uqr` 0.1.3 (MIT) and exact-pinned test-only decoder `jsqr` 1.4.0 (Apache-2.0); notices and the retained `uqr` license are recorded.

## v0.3.1 — Vercel Web Analytics — 2026-10-06

### Analytics
- Added automatic Vercel Web Analytics page views for initial loads and client navigation in the public application.
- Added app-owned `beforeSend` redaction for query strings and URL fragments.
- Kept Vercel custom events disabled; existing application observability, Web Vitals, Neon persistence and diagnostics remain authoritative.

### Deployment
- Added explicit Production-only `NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED` activation.
- Local, Preview, CI and container behavior remains disabled by default.

v0.3.1 is released and publicly deployed. Production Web Analytics is enabled
for the public project with Production-only activation; live page-view receipt
and query/hash redaction were verified during launch.

## v0.3.0 — PDF & Document Essentials — 2026-10-06

### Documents
- Added browser-local PDF to JPG/PNG, Images to PDF, Merge PDF, Split PDF, and
  Compress PDF tools with document-category discovery.
- Added bounded PDF resource limits and lazy PDF.js/QPDF runtime loading.
- Compression uses lossless structural optimization; it does not promise a
  smaller output.

### Runtime
- Kept document processing in the browser and loaded heavy PDF runtimes only
  when an operation requires them.

v0.3.0 was released and publicly deployed; this note records the shipped
release content.

## v0.2.0 - 2026-10-02

### Image tools
- Added Image Resizer and Image Compressor.
- Added JPG / PNG / WebP conversion and HEIC to JPG / PNG conversion.

### Interface
- Added compact navigation, discovery/search, homepage tool islands, and four themes.

### Runtime
- Updated to Next.js 16.3.8 and hardened the Docker production runtime.
- Added browser and container validation for production behavior.

### Advertising
- Added production-gated AdSense support, disabled unless external readiness is configured.

### Observability
- Added typed metrics and Web Vitals collection with an opt-in Neon persistence architecture.
- Added a separate observability dashboard designed for read-only database access and Vercel Authentication protection.

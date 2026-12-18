# Roadmap

## Overview

`iworkhere.space` is a documentation-first, registry-driven utility-tool platform built with Next.js, React, and TypeScript.

The current application version is `0.9.0` — Advanced Utilities, published and
deployed on 2026-12-17. It contains 45 tools, eight categories, 13 converters,
four operational workflows and 64 canonical sitemap URLs. The owner confirmed
post-release cleanup complete. The next product phase is the
[existing-tool upgrade program](#existing-tool-upgrade-program), beginning with
v0.10.0 Image Format and Export. These upgrades are planned, not implemented.

Deployment and numbered GitHub Release publication are tracked separately:
v0.8.0 was published and deployed on 2026-12-14,
v0.7.0 on 2026-12-12,
v0.6.1 on 2026-12-09,
v0.6.0 on 2026-12-05 and
v0.5.0 on 2026-12-03. Dashboard and Reporting remain at `0.1.0`.
Historically, version `v0.4.2` was the preceding numbered GitHub
Release when v0.4.3 development began. The v0.4.3 scope is complete and merged to `master` by PR
#39 at `854477488ca5dddad9a47cc4a5036b3fba1bbf37`. Production deployment and
Contact operation were verified separately from source integration. GitHub
Release publication remains a distinct publication record and is not inferred
from a merge or deployment. See [project status](project-status.md) for current
validation and deployment evidence.

> Current maintenance supersession (2026-10-24): the header is fixed and the footer is ordinary document-flow content. Retractable controls and footer preference state have been removed. Older v0.4.2/v0.4.3 statements below preserve their historical decisions.

**v0.4.4 — Site Quality & Search Recovery** was planned on 2026-10-26
and was implemented, validated and published as the numbered GitHub Release
on 2026-11-28.
Browser-title recovery, arithmetic corrections, task examples and guides,
privacy safeguards, and search improvements belong to this release. GitHub
Release publication and Vercel Production deployment are separately verified
records. The v0.5.0 source includes the completed Developer and Text catalog.
The v0.6.0 source completes the 30-tool Priority A+B catalog.

The original v0.1.0 product baseline provides six registered utilities:

- Slugify Text
- HTML Text Extractor
- Calculator
- Length Converter
- Weight Converter
- Time Arithmetic

The v0.2 image family brings the catalog to ten tools. Package version and
implementation scope are tracked separately.

The v0.3 document family brought the catalog to fifteen tools. v0.3.0 was
integrated through PR #9, merged to `master` at
`008458651bc8786b46fcc4b27ef119147e1e2579`, published as GitHub release
`v0.3.0` on 2026-10-06, and is now publicly deployed. Source-release identity
and hosting/deployment identity remain separate records; this planning update
does not invent an unverified Vercel deployment ID.

v0.4.0 was formally released on 2026-10-08 (PR #21 and GitHub Release
`v0.4.0`), completing Priority A at 18 registered tools. v0.4.1 followed on
2026-10-11 (PR #32; annotated tag at
`90a718458e6fd2e3e80eb190cd7d55748bd1f6bb`). It adds the post-release
privacy route and 28-URL sitemap, populated-category homepage, Calculator
keyboard equals, integrated six-palette appearance system, and converter
category migration. Its scope does not alter the original v0.4.0 plan. The
frozen v0.5.0 and v0.6.0 scopes remain unchanged.

The application already provides registry-driven routing and discovery, category pages, query-state support, theme persistence, analytics/logging/observability abstractions, browser storage, SEO helpers, PWA/service-worker behavior, automated tests, and independent CI validation jobs.

Future development must preserve the existing architecture rather than adding parallel registries, routing systems, state systems, persistence paths, provider systems, or tool frameworks.

## Planning model

This roadmap is the canonical version-level planning document.

It owns:

- version goals;
- product capability scope;
- dependencies;
- architectural constraints that affect version scope;
- explicit exclusions;
- version-level acceptance criteria;
- unresolved planning decisions;
- deferred or Version-TBD work;
- concise implementation/release status.

It does not own implementation batches, command transcripts, changed-file lists, test counts, branch bookkeeping, or execution reports.

At the start of each implementation version, after current repository inspection and fresh my-dev-kit retrieval, create a version-specific plan at this private, untracked location:

`.my-dev-kit-workflow/internal/plans/vX.Y.Z-implementation-plan.md`

The version plan may freeze:

- implementation architecture decisions;
- context-sharing batch structure;
- sequencing;
- affected owners/contracts;
- planner-authored test expectations;
- batch acceptance gates;
- validation expectations;
- implementation exclusions;
- documentation-reconciliation and readiness handoff.

A future version's batch plan must not be prewritten in this roadmap. Implementation reports describe what happened; they do not silently rewrite the roadmap or the frozen version plan.

`docs/project-status.md` describes actual current implementation and validation state. Implementation and release evidence may update roadmap status, but must not erase unrelated future scope.

## Product principles

Future versions must preserve the following established principles:

- Keep the architecture explicit and predictable.
- Prefer composition over speculative abstraction.
- Preserve the existing four-layer structure:
  - `src/app`
  - `src/module`
  - `src/component`
  - `src/lib`
- Keep route files focused on routing and composition.
- Keep browser APIs inside client components, effects, or handlers.
- Keep tool/domain logic out of `src/app`.
- Preserve the rule that `src/lib` does not import from `src/module`.
- Keep `ToolDefinition` and `tool_definition_list` authoritative for tool registration.
- Put cross-tool derived queries in the existing metadata layer.
- Use the existing storage abstraction rather than direct parallel `localStorage` access.
- Use the existing theme registry, storage, and runtime mechanisms.
- Use the observability facade rather than bypassing it with direct analytics or logging-provider calls.
- Extend existing provider interfaces when changing analytics or logging behavior.
- Preserve the existing application-shell composition and slots.
- Keep client-side processing preferred where it fits the product.
- Preserve mobile and slow-network usability.
- Complete affected component/module specifications before implementing changes to those units.
- Add reusable tool UI primitives only when repeated product behavior demonstrates a shared need.
- Do not introduce magic tool discovery, a universal tool engine, or premature server/catalog infrastructure.

## Current baseline — v0.1.0

Status: Original product foundation; the v0.1.0 baseline remains documented
here while current root package metadata advances independently.

Version 0.1.0 establishes the original product and architecture.

Baseline capabilities include:

- six working utility tools;
- registry-based tool definition and discovery;
- dynamic tool routes;
- category routes;
- home and discovery interfaces;
- tool metadata and SEO generation;
- local persistent storage abstraction;
- recently-used storage behavior at the module level;
- eight-theme registration and runtime application;
- analytics abstraction;
- logging abstraction;
- observability facade;
- error handling;
- PWA/service-worker support;
- health and log API routes;
- Vitest testing infrastructure;
- continuous-integration workflow definitions;
- documentation-first component/module architecture.

## Version 0.1.1 — Development Validation Hardening

Status: Integrated / accepted validation baseline

### Goal

Restore trustworthy development and continuous-integration validation and retire the obsolete repository-local orchestration predecessor before broader product expansion.

### Scope

- Replace the obsolete Next.js lint path with supported ESLint execution.
- Restore the CI test job as a real blocking gate.
- Correct documentation inventory drift.
- Retire the legacy `script/orchestrator.ts` context/agent-invocation system.
- Preserve project-local aggregate validation through `script/verify.ts` and `npm run verify`.
- Keep the four GitHub Actions validation jobs independent.

### Acceptance

v0.1.1 implementation is accepted when:

- type checking, linting, tests, and production build pass;
- CI test failures block the test job;
- the legacy context/ask orchestrator surface is removed;
- `npm run verify` owns aggregate local validation with shared run/report identity;
- current documentation describes the implemented validation model;
- the integration commit is on `master` and all four required CI jobs pass on
  that exact commit.

At v0.1.1 acceptance, publication/release status was separate and root package
metadata remained `0.1.0`.

### Exclusions

v0.1.1 does not add product utilities, browser E2E capability, new categories, product routes, or unrelated architecture.

## Catalog expansion direction

The next product track is the Priority A+B utility catalog.

The architecture investigation at v0.1.1 found the existing explicit registry, routing, metadata, shared tool frame, storage, observability, and SEO architecture suitable for continued catalog growth with incremental evolution. No registry redesign is required before adding the next several dozen lightweight utilities.

Priority A contains 12 new utilities. Priority B contains 12 new utilities. Completing this roadmap through v0.6.0 yields 24 new utilities and 30 total registered utilities including the six-tool baseline.

Priority C and heavier processing utilities are intentionally outside this concrete sequence.

## Version 0.2.0 — Image Utility Foundation

Status: Implementation, exact-SHA readiness, integration, and production
technical launch are complete. Delivery 2 was merged and deployed on 2026-10-04;
root package metadata remains 0.2.0 and the independent dashboard remains 0.1.0.
Manual Google Search Console and Bing Webmaster actions and the later 28-day
measurement review remain operational follow-up. No ranking or traffic change
is claimed.

### Goal

Establish the first substantial new utility family using the existing `image` category and prove the shared file-processing user experience needed by later catalog releases.

### Scope

Priority A utilities:

- Image Resizer
- Image Compressor
- JPG / PNG / WebP Converter
- HEIC → JPG / PNG Converter

The accepted v0.2.0 repository scope also includes explicitly authorized
implementation extensions: the compact discovery/homepage layout and One Dark
material pilot; production-gated AdSense placement; opt-in production
observability; Neon persistence and daily maintenance; and the separate private
observability dashboard. These extend the original image-utility plan without
changing the future catalog sequence. Delivery 1 is implemented and user-approved. Delivery 2 is
implemented, validated, merged, and publicly deployed as cross-version UI and
discovery enabling work; its technical launch is complete. Manual Google Search
Console and Bing Webmaster submissions remain pending owner account access.

### Dependencies

Requires:

- v0.1.1 as the accepted development base;
- the existing `image` category and registry/routing contracts;
- substantive specifications for affected tools/components before implementation;
- browser-level validation sufficient to protect real file-selection, execution, result, download, hydration, and responsive behavior.

Browser E2E capability is enabling implementation infrastructure for this product release. It is not a standalone product-version goal.

### Constraints

- Reuse the existing `ToolDefinition` → registry → `/tool/[slug]` → `ToolClientFrame` → `ToolErrorBoundary` path.
- Prefer client-side processing where browser capability, memory, dependency size, and output fidelity are acceptable.
- Do not introduce a universal file-tool engine.
- Extract shared file-input/result UI only when repeated behavior demonstrates a stable abstraction.
- Heavy image dependencies must not silently degrade unrelated routes.

### Acceptance

v0.2.0 is complete when:

- all four utilities are usable through normal tool routes;
- each tool participates in existing registry, category, discovery, metadata, SEO, error, and observability paths;
- file validation, processing, result, and download behavior is defined and tested;
- required browser-visible behavior has automated evidence;
- repository validation passes;
- documentation matches the shipped contracts.

### Exclusions

- PDF processing
- EXIF tools
- OCR
- background removal
- server-side processing architecture
- registry redesign
- server-side catalog search

### Unresolved planning decisions

Browser E2E implementation, shared ImageFile source primitives, presentation-only
ImageSourcePanel, real HEIC conversion, dedicated worker architecture and
application-level decoder isolation are resolved and validated. The exact
production decoder is `heic-to@1.5.2`.

The HEIC production-license gate is approved. Production observability,
Neon persistence and maintenance, the protected dashboard, and the public
Delivery 2 deployment are live. The Google and Bing webmaster-console actions
remain pending owner access. No indexing, ranking, or traffic result is implied.

## Version 0.3.0 — PDF & Document Essentials

Status: RELEASED AND PUBLICLY DEPLOYED on 2026-10-06.
Application package metadata is 0.3.0. PR #9 merged the release branch to
`master` at `008458651bc8786b46fcc4b27ef119147e1e2579`; GitHub release
`v0.3.0` is published. Production deployment is owner-confirmed. Exact Vercel
deployment metadata remains an operational record and is not guessed here.

Frozen implementation contract: v0.3.0 implementation plan.

### Goal

Establish the `document` utility family and provide the highest-priority PDF workflows using the file-processing experience proven in v0.2.0.

### Scope

Priority A utilities:

- PDF → JPG / PNG
- Images → PDF
- Merge PDF
- Split PDF
- Compress PDF

### Dependencies

Requires:

- v0.2.0 file-processing and browser-validation foundation;
- the existing `document` category;
- an approved PDF-processing approach demonstrated to be viable for the planned operations.

### Constraints

- Prefer browser/local processing where it produces acceptable fidelity and resource usage.
- Do not create generic server-processing infrastructure solely because PDF operations are complex.
- Escalate to a server/service boundary only when concrete browser limitations block an approved capability.
- Measure heavy dependency and route-bundle effects before changing component-loading architecture.
- PDF compression must represent meaningful, measurable compression rather than a nominal rewrite.

### Acceptance

v0.3.0 is complete when:

- all five utilities implement their documented operations;
- supported and unsupported file/error cases are explicit;
- outputs preserve the documented fidelity/order/page semantics;
- applicable browser/regression evidence passes;
- existing registry/routing/discovery architecture remains authoritative;
- repository validation and documentation reconciliation pass.

### Exclusions

- OCR
- PDF editing
- PDF signing
- Office-document conversion
- cloud file storage
- user accounts
- generic background-job infrastructure

### Unresolved planning decisions

NONE THAT BLOCK IMPLEMENTATION. The frozen plan resolves dependency/runtime
selection, resource limits and browser-local processing for all five operations;
SERVER_BOUNDARY: NOT_REQUIRED. Ordinary batch-local engineering details remain
constrained by the implementation plan.

## Version 0.3.1 — Vercel Web Analytics

Status: RELEASED AND PUBLICLY DEPLOYED — 2026-10-06.

Frozen implementation contract:
v0.3.1 implementation plan.

The readiness-passed candidate was
`3d0dc49a9f850f35f4b75709aa8cffa50768c49d`; release preparation produced
`f0b26c00852fe048cb15839ddfc59504a8453de4`. PR #10 merged v0.3.1 to
`master` at `2c8c1dec611b228a73137c5ee8ae0a5cd60caab0`. The exact merged
source is deployed to the public `iworkhere-space` Vercel project, Web
Analytics is enabled for Production only, live query/hash redaction and
file-input privacy passed, and tag/GitHub Release `v0.3.1` are published.
Detailed production evidence is in
[the launch report](reports/V0_3_1_VERCEL_WEB_ANALYTICS_LAUNCH_REPORT.md).

### Goal

Add Vercel Web Analytics to the public `iworkhere-space` project as a bounded
traffic-measurement integration without changing the utility catalog or
replacing the existing application observability system.

### Scope

- automatic page views and client-side navigation traffic through
  `@vercel/analytics` version 2;
- one app-owned Analytics wrapper composed from the root layout;
- explicit production-only opt-in;
- `beforeSend` sanitization that removes query strings and URL fragments before
  transmission;
- preservation of the existing analytics facade, Neon metrics, Web Vitals,
  diagnostics and protected observability dashboard;
- focused unit/browser/container validation and normal release/deployment
  validation.

### Dependencies

Requires:

- released and deployed v0.3.0;
- the existing analytics/observability abstractions;
- the public `iworkhere-space` Vercel project;
- Web Analytics enabled in that Vercel project before the first
  Analytics-enabled production deployment.

### Constraints

- Do not add a second application-domain event system.
- Do not call Vercel `track()` from tools in v0.3.1.
- Do not send file/input/output data, query strings, fragments, raw diagnostics,
  storage/authentication data or object URLs to Vercel Analytics.
- Preview, Development, local E2E and container validation remain disabled by
  default.
- Provider-specific imports remain isolated behind an app-owned wrapper.
- Do not change the independent protected dashboard project.
- Do not combine this infrastructure release with v0.4 catalog implementation.

### Acceptance

The implementation scope is complete when:

- an exact compatible `@vercel/analytics` v2 release is pinned;
- automatic page views work for initial loads and client navigation without
  duplicate wrappers/manual page-view calls;
- production activation is explicit and default-off elsewhere;
- outgoing Analytics URLs contain no application query/hash data;
- no Vercel custom events are emitted;
- the existing application observability/Neon/diagnostic contracts continue to
  pass;
- full repository validation passes;
- the exact release candidate passes the separate pre-release readiness and
  production smoke stages;
- the package version is bumped to 0.3.1 only during release preparation.

### Exclusions

- new utilities;
- Vercel custom events;
- Speed Insights;
- Vercel Web Analytics API ingestion;
- analytics replication into Neon;
- analytics cards in the private dashboard;
- Google Analytics;
- session replay;
- analytics-provider replacement;
- advertising changes.

This release does not alter the planned v0.4.0–v0.6.0 catalog sequence.

## Version 0.4.0 — Core Text, Data & Sharing Utilities

Status: RELEASED — 2026-10-08. PR #21 merged the release content; the GitHub
Release and tag are published. The frozen implementation plan remains the
historical authority for the original scope. Later privacy and post-v0.4
updates are not part of that release.

Frozen plan: v0.4.0 implementation plan.

### Goal

Complete the Priority A catalog with lightweight, frequently used browser utilities and resolve the durable category model needed by the upcoming developer-tool family.

### Scope

Remaining Priority A utilities:

- JSON Formatter / Validator
- Word / Character Counter
- QR Code Generator

At completion of v0.4.0, all Priority A utilities are implemented.

### Dependencies

Requires:

- stable tool/catalog contracts from earlier releases;
- the bounded pre-v0.4 canonical-host configuration check, now complete
  (2026-10-07): Vercel permanently redirects `www.iworkhere.space` and HTTP
  variants to the canonical HTTPS apex host with no parallel application
  redirect layer; Google recrawl/index inclusion continues as measurement and
  does not block v0.4 unless it reveals a real canonical production defect;
- the category decision for developer-oriented utilities, now resolved (see
  below).

### Constraints

- JSON formatting/validation must preserve data semantics and report parse errors explicitly.
- Word/character metrics must have deterministic documented definitions.
- QR generation should begin with approved core input modes rather than an unbounded specialized QR suite.
- If a `developer` category is introduced, category identity must have one canonical owner rather than duplicated hardcoded lists.

### Acceptance

v0.4.0 is complete when:

- all three utilities are routed, registered, discoverable, documented, and tested through existing contracts;
- the selected category model is canonical and covered by contract tests;
- Priority A catalog completion is reflected in current-state documentation;
- repository validation passes.

### Exclusions

- recommendation algorithms
- personalized ranking
- broad discovery redesign
- analytics-provider replacement
- server persistence

### Resolved planning decisions

- `developer` becomes a canonical `ToolCategory`, with one canonical runtime
  category-definition owner (no duplicated category lists);
- JSON Formatter / Validator belongs to `developer`;
- Word / Character Counter belongs to `text`; QR Code Generator belonged to
  `everyday` at v0.4.0 release. The post-release migration moves it to
  `developer` without changing the original v0.4.0 decision.

The three-tool v0.4.0 scope and the exclusions above are unchanged. Detailed
contracts, dependency decision, batch structure and test responsibilities live
in the frozen implementation plan.

## Version 0.4.1 — UI and Converter updates

Status: RELEASED — 2026-10-11. PR #32 merged to `master` at
`90a718458e6fd2e3e80eb190cd7d55748bd1f6bb`; the `v0.4.1` annotated tag
and GitHub Release are published. This is post-v0.4 maintenance and product UI
improvement, not a new catalog expansion. The current Vercel production
deployment identity is tracked separately and is not asserted here.

Scope: retain the 18-tool catalog; add the privacy route and post-v0.4 AdSense
eligibility, guide, accessibility and Le-branding improvements; present seven
populated homepage category sections; support keyboard `=` in Calculator;
add six palettes with Light/Dark/System and retained One Dark; rename public
`everyday` to `converter` (Converters) with a permanent old-category redirect;
move QR Code Generator to Developer while preserving its tool URL. The current
sitemap contains 28 canonical URLs. The original v0.4.0 release-day catalog
and category assignments remain historical facts.

Acceptance: application validation, desktop/mobile layout and Observer checks,
exact-commit hosted CI, and the separate publication workflow completed for
v0.4.1. External AdSense activation and exact live deployment identity are not
inferred from the GitHub Release. The v0.5.0 and v0.6.0 catalogs are unaffected.

## Version 0.4.2 — User Feedback & Retractable Site Chrome

Status: RELEASED as GitHub Release `v0.4.2` on 2026-10-20. Implementation
readiness passed at `16b04696d99a2f176f99b8f2606fb62800aed3aa`; release-PR and
master CI validated their exact commits. Production deployment is tracked
separately. No production migration or provider activation is claimed. See
[project status](project-status.md).

### Goal

Give every visitor a trustworthy way to report functional defects, incorrect outputs, access/layout problems, privacy/security concerns and improvement ideas, while keeping header navigation and the footer available through compact, retractable viewport controls. Treat reporting as a durable support/triage capability, not merely an email form or another technical-telemetry event.

### Scope

- One accessible, site-wide "Report a problem or suggestion" flow with explicit categories: incorrect result, tool failure, unusable/corrupt output, interface/accessibility, performance/compatibility, incorrect content/link, privacy/security, suggestion, other.
- Tool/route context from existing registry and pathname, plus category-dependent expected/observed details, optional contact email and affirmative follow-up consent; no automatic user-input/file/output capture, screenshots, attachments or session replay.
- Validated same-origin server intake, a separate least-privilege Neon support schema, durable idempotent report receipts and transactional delivery outbox. Private triage through an operator-controlled private issue tracker, operator email notifications through Resend, bounded retries and visible delivery failure states. No public issue mirroring.
- Private, read-only support-report viewing through the existing independently deployed protected dashboard, using separate support SELECT-only credentials. Preserve the existing observability role and telemetry data model.
- A top "Show navigation" control only after the normal-flow header leaves the viewport; expand the same header into a temporary fixed top overlay without jumping the scroll position or duplicating the navigation landmark. (Superseded 2026-10-24: the header is now permanently fixed and the footer is ordinary document-flow content; see docs/DESIGN.md.)
- A compact fixed-bottom footer, expanded by default for first-time visitors, collapsible to a small bottom control that retains direct reporting access; expanded/collapsed preference survives navigation/reload through existing storage. The regular footer advertising slot stays in document flow. (Superseded 2026-10-24: the header is now permanently fixed and the footer is ordinary document-flow content; see docs/DESIGN.md.)
- Updated privacy disclosure, abuse defenses, accessibility, operator/runbook requirements, mobile/desktop browser acceptance, and complete independent failure/retry testing.

### Dependencies and architecture boundaries

Requires the released v0.4.1 application and reconciled release documentation; existing AppShell/Header/Footer and design system; existing registry and storage abstraction; preserved Next.js server/client split; separate Neon observability/dashboard projects and strict data-collection boundaries. Support data is NOT observability telemetry. User reports must not be sent to /api/metric or /api/log, and the existing dashboard observability credential must never gain write privileges.

Owner-selected external integrations for this patch: Resend for transactional mail, a PRIVATE GitHub issue repository for triage state, and Cloudflare Turnstile for anonymous abuse protection, plus proven server-side rate limiting. Provisioned credentials and safe provider configuration are separate production gates, not assumptions made by code. New persistence/security contracts must receive a full architecture-context gate before implementation. Full report submission, persistence, private triage delivery and browser feedback must be verified as one integrated vertical slice.

### Acceptance

- A valid anonymous report persists once, returns a real opaque receipt, is privately visible to the operator, and is retried through independent notification/tracker outbox jobs. DB failure never returns success; mail/tracker failure never discards a saved report or duplicates it.
- All report types, validation/error/abuse conditions, input/file/privacy exclusions, contact consent, operator-only viewing, private triage and deployment dependencies have explicit test evidence. No public raw report exposure.
- Header stays in normal flow at the top, exposes a compact top control only when out of view, and expands/collapses accessibly without duplicate navigation, page jump or broken skip link.
- Footer remains anchored to the browser viewport, retracts/restores without navigation jumps, keeps report access in both states, respects viewport/safe-area/keyboard conditions and permits all tool content, focused controls and bottom-of-page actions to scroll into view.
- Browser and integration tests cover desktop/mobile, short/long pages, overlays, themes, keyboard/assistive semantics, existing ads slots, image/document download flows, privacy, and performance/CLS. At the v0.4.2 planning checkpoint, eight GitHub Actions workflow files defined nine required jobs; public E2E, support-enabled E2E, support database, support full-stack E2E, Container, Dashboard and Observability database validation remain distinct gates.
- Documentation/specifications, private-provider setup, support retention and production security controls pass independent review before release. Exact deployed source and end-to-end real (synthetic) report delivery are verified after separately authorized deployment.

### Exclusions

No new registered utility, user account, public report status page, file uploads, screenshots, Sentry installation, automatic error-report conversion, analytics-provider replacement, second tool registry, footer-ad relocation, new independent main scrollbar, or changes to the frozen v0.5.0/v0.6.0 catalog feature lists.

The v0.4.2 implementation plan preserves the field/API/data and layout contracts, named owners/paths, execution batches, test matrix and external production gates. Current implemented behavior is described by the owning specifications; this roadmap entry does not authorize production activation.

## Version 0.4.3 — Utility Value, Trust & Discoverability

Status: SCOPE COMPLETE and merged to `master` by PR #39 at
`854477488ca5dddad9a47cc4a5036b3fba1bbf37`; readiness passed for implementation
source `73a4998c93ccb8809ea9541516f278a36c4e905e`. Production deployment and
Contact operation are recorded separately in [project status](project-status.md).
GitHub tag and Release publication are distinct records and must be verified
from GitHub. The version order remains after v0.4.2 and before the unchanged
v0.5.0 catalog; AdSense resubmission remains a separate operational action.

### Goal

Demonstrate substantial original visitor value in the existing 18-tool product through real before/after utility evidence, task-centered guidance, distinct category pages and transparent publisher/contact information. Treat genuine search demand and user feedback as measured post-launch facts, not features or approval guarantees.

### Scope

- Original, reproducible example content for Compress PDF, PDF to Image, Images to PDF, Image Resizer and Image Converter, with verified actual outcomes, source attribution and clearly stated limits.
- Clear task-first homepage with five truthful featured use cases, preserving all registered utilities, search and seven category entry points.
- Helpful task/selection guidance on all seven populated category pages; special scrutiny for low-density category pages rather than invented filler or blanket redirects.
- A publisher About page and `/contact` with the owner-selected `my-website-2026` direct Resend email-form mechanism (required email/title/message, honeypot, server-side validation, verified sender and visitor Reply-To). In the *expanded existing fixed footer*, show a compact top-to-bottom **Contact Us → Report Issues → Privacy Policy** link/action group, with the middle action using the existing conditional report trigger and no permanent underline on Privacy Policy. Preserve the collapsed Report/Show footer controls and keep general inquiries independent of the default-off issue-reporting backend; do not create another report backend or database.
- Source-backed curation, accurate examples, public maintenance provenance and a bounded post-release Search Console/real-feedback review. No invented engagement claims.

### Dependencies and architectural constraints

Reuse the current registry, existing ToolGuide/ToolPageTemplate, SEO/sitemap, AppShell, storage and design system. Preserve F-01/F-02 advertising eligibility, privacy disclosure, existing browser-local file processing and the v0.4.2 header/footer when present. New example data belongs under src/module/tool/valueExamples.ts, presentation under src/component/tool/ToolExamplePanel.tsx, original approved assets under public/examples/v0.4.3/, and operator-verified public identity under src/module/content/siteInformation.ts. Routes /about and /contact use src/app and existing metadata helpers; `/api/contact` and its server-only direct Resend sender use the exact owners in the detailed v0.4.3 plan. They require verified publisher copy, sender/inbox configuration and privacy disclosure before public contact activation; Production operation was verified on 2026-10-21 as recorded in [project status](project-status.md). Do not create a parallel tool registry, new support-report backend, analytics/CMS or contact database.

### Acceptance

- Five original demonstrations have independently measured, reproducible source/output facts; no fabricated compression percentages, testimonials, sample provenance or capabilities.
- Visitors can find, use and understand the real tools and all seven categories on desktop/mobile; informative copy is distinct, accurate and server-visible where relevant.
- About/Contact are truthful, reachable, accessible, indexable only when appropriate and correctly reflected in route inventory/sitemap; the standalone contact form's direct Resend delivery and sender/Reply-To behavior are verified without exposing an unauthorized personal address or changing issue-report data handling. Desktop/mobile tests protect the expanded-footer vertical order, default-off report omission, non-underlined Privacy Policy focusable link, and unchanged compact collapsed footer behavior.
- Existing 18 tools, guide/accessibility contracts, privacy/ad exclusions, branding and prior version scopes are preserved, with full browser/CI regression proof.
- Post-launch curation and indexing/user-interest evidence is recorded only from real sources. Passing tests never claims AdSense approval or an automatic traffic threshold.

### Exclusions and handoff

No new tools, article farm, fake user-interest metrics, new tracking provider, server content service, ad activation or review submission. Do not alter frozen v0.5.0/v0.6.0 scopes or proposed converter waves. The detailed v0.4.3 implementation plan owns Batches 1–5, path responsibilities, original example standards, case coverage, publisher decisions and validation gates. Implementation, readiness and operational evidence are recorded in [project status](project-status.md); source integration, Production deployment and GitHub publication remain separately verifiable records.

## Version 0.4.4 — Site Quality & Search Recovery

Status: IMPLEMENTED in application package `0.4.4`. The original site-quality
scope was approved on 2026-10-26. The integrated refresh added searchable Home,
four browser-local workflows, an interactive Guide finder, legacy guide
redirects and 36 canonical routes. See the [changelog](../CHANGELOG.md) for
the cumulative release scope. GitHub Release and Production deployment have
separate records.

### Goal

Correct observable product defects and strengthen useful, original task
outcomes and search discovery across the existing utility website. Google
retains the approval decision; no traffic, word-count or article-count
threshold is implied.

### Scope in priority order

1. Restore distinct HTML browser titles, including Merge PDF Files Online - iworkhere.
2. Correct signed calculator arithmetic, converter nonfinite output and unsafe duration totals.
3. Verify all 18 existing tools through actual results, output inspection and relevant failures.
4. Preserve truthful privacy/ad exclusions and explicitly deny advertising on Vercel previews.
5. Add verified examples for Merge PDF, Split PDF, Image Compressor and HEIC, plus useful JSON/counter/QR examples.
6. Publish four original task guides and their useful hub: an ordered PDF packet, an upload-ready image, HEIC photos to PDF and PDF pages for slides.
7. Connect the guides and existing tools with descriptive navigation and relevant internal links.
8. Extend crawl/metadata coverage and verify service-worker freshness, mobile usability and performance.
9. Complete exact-deployment evidence, real measurement setup and the AdSense resubmission handoff.

All new implementation scope is immediate; later traffic observations require
elapsed time but are not deferred product additions. The detailed plan
owns the precise contracts, routes, paths, batches and tests. The [dated audit](reports/ADSENSE_QUALITY_AUDIT_2026-10-26.md)
separates confirmed findings from recommendations and unverified external state.

### Dependencies and constraints

Build on completed v0.4.3 and subsequent master maintenance, including the
fixed header, normal-flow footer and approved About copy. Reuse registry,
metadata, ToolGuide, ValueExample, ToolPageTemplate, content, SEO and ad owners.
Add only the bounded authored task-guide node and five specified public routes.
Preserve the five homepage featured examples while expanding file-example
coverage to all nine file-processing tools.

Do not add a CMS, processing engine, analytics vendor, account system, automatic
file handoff or generic article program. Do not reactivate old chrome, publish
placeholder guides or assign the new work to future catalog releases.

### Acceptance

All 18 tools complete their advertised tasks correctly within stated limits;
nine file tools have reproduced examples; four distinct guides help complete
real outcomes; 35 public route identities have truthful distinct titles and
correct metadata; existing trust, privacy, ad and offline boundaries hold;
and the required browser/runtime/CI checks pass on the actual candidate.
Production verification and a requested AdSense review are separate recorded
outcomes. A green test run does not establish approval or traffic growth.

### Exclusions and handoff

No new registered utilities, v0.5.0/v0.6.0 scope changes, arbitrary keyword
landing pages, fabricated traffic/reviews, ad activation or automatic account
submission. After the immediate release and verified review handoff, resume
the frozen v0.5.0 Developer & Text Utility Suite. Preserve old plans as history.

## Version 0.5.0 — Developer & Text Utility Suite

Status: Published on 2026-12-03.

The roadmap adds 24 tools to the original six-tool baseline. The sequence
is 18 at v0.4.4, 27 at v0.5.0 and 30 at v0.6.0.

### Goal

Build the main Priority B developer/text utility family using the existing registry, metadata, route, shared UI, storage, and observability contracts.

### Scope

Priority B utilities:

- Password Generator
- UUID Generator
- Base64 Encode / Decode
- URL Encode / Decode
- JWT Decoder
- Regex Tester
- Text Diff
- Markdown → HTML
- Hash Generator

Authorized amendments retained the original scope and routes. R1 corrected
production Markdown worker resolution and completed catalog acceptance. R2
expanded Markdown → HTML to the bidirectional Markdown / HTML Converter and
included a separately authorized Next.js security update. R3 expanded the
existing HTML Text Extractor into the bidirectional Text / HTML Converter.
R4 integrated TinyAdz into the existing right and footer slots, with live
activation disabled. These amendments add no further tool registrations.

### Dependencies

Requires:

- the category decision from v0.4.0;
- stable shared tool UX and browser-validation infrastructure;
- existing catalog/discovery architecture.

### Constraints

- Security-sensitive utilities must state their actual guarantees.
- Password generation must use cryptographically appropriate randomness.
- JWT decoding must not be presented as signature verification.
- Hash algorithms must identify relevant security limitations.
- Markdown rendering must have an explicit safe-rendering boundary.
- Regex execution must not knowingly expose the primary UI to uncontrolled pathological execution.
- Do not create a separate developer-tool registry or routing framework.

### Acceptance

v0.5.0 is complete when:

- all nine utilities use the canonical category, registry, routing, discovery, metadata, SEO, and validation paths;
- transformation/security semantics are explicit and covered by tests;
- browser-visible workflows have proportionate browser evidence;
- repository validation passes;
- current documentation accurately describes the developer/text catalog.

### Exclusions

- code execution sandboxes
- secret storage
- JWT signing infrastructure
- authentication
- cloud developer workspaces
- generic plugin systems

## Version 0.6.0 — Time & Everyday Calculators

Status: Implemented; source version 0.6.0

- Architecture checkpoint: accepted with targeted follow-up
- Pre-release readiness: passed for the implementation commit recorded in [project status](project-status.md)
- GitHub Release and deployment records: verified separately

The version title retains the original roadmap wording. The public `everyday`
category was replaced by `converter` in v0.4.1; this planned version's time
and percentage tools still use the existing time/math architecture, not an
`everyday` category.

### Goal

Complete the Priority B catalog with common time/date and percentage utilities while reusing the existing `time` and `math` architecture.

### Scope

Priority B utilities:

- Timestamp / Date Converter
- Age Calculator
- Percentage Calculator

At completion of v0.6.0:

- Priority A is complete;
- Priority B is complete;
- 24 new catalog utilities have been added;
- the product contains 30 registered utilities in total, assuming the six-tool baseline remains.

### Dependencies

Requires:

- the preceding catalog releases;
- established shared UI, browser-validation, registry, metadata, and testing conventions.

### Constraints

- Date/time utilities must make timezone, unit, and calendar semantics explicit.
- Ambiguous date/time input must not be silently reinterpreted.
- Percentage operations should remain one coherent utility unless future product/SEO evidence justifies separate pages.
- Reuse existing calculation/time patterns rather than create another calculation framework.

### Acceptance

v0.6.0 is complete when:

- all three utilities are implemented through existing architecture;
- Priority A+B catalog completion is documented;
- tests cover defined date/time/calculation semantics;
- repository validation passes;
- a post-catalog architecture checkpoint is completed before planning substantially larger catalog expansion.

### Exclusions

- scheduling services
- calendar/account integration
- financial calculators outside separately approved scope
- server-backed saved history

## Version 0.6.1 — Correctness, Security and Architecture Maintenance

The source is integrated and all three Production deployments are Ready
(2026-12-09); merged-master CI passed 18/18 and CodeQL analysis completed.
The numbered GitHub Release was published on 2026-12-09. Production acceptance
on 2026-12-10 was initially partial with no demonstrated application defect;
subsequent owner-attended functional checks passed. The maintenance plan retains
the authenticated header-evidence limitation and deferred work. Step 8 and
historical storage compaction are complete as of 2026-12-10; v0.6.1 is closed.
See [project status](project-status.md).

### Goal

Resolve the complete known defect backlog recovered from the v0.6.0 evidence
before any further catalog expansion.

### Scope

The v0.6.1 implementation plan is the
sole authoritative maintenance plan and defect ledger (DEF-01 onward). Its
frozen sequence is M0 evidence admission, M1 missing-resource robots metadata,
M2 security headers and authenticated Dashboard/Reporting acceptance, M3
route-level component loading, M4 service-worker lifecycle (coordinated with
M3), M5 clipboard and physical-device acceptance, M6 test and CI reliability,
M7 build-time and authorized resource cleanup, M8 remaining findings, and M9
closure audit. Readiness, release preparation, publication and closeout follow
M9 separately.

### Exclusions

- new tools, categories or other product features;
- the separate unreleased TinyAdz/v0.5.1 provider work;
- any move of Version TBD feature items other than the security-header
  defect (DEF-02).

## Version 0.7.0 — Converter Utility Expansion (Wave 1)

**Status: released 2026-12-12.** See [project status](project-status.md). The v0.7.0 implementation plan owns P0 evidence, architecture, scientific contracts, batches and acceptance.

### Goal and scope

Add Temperature, Volume, Area, Speed and Data Storage Converters to the existing Converters category. Deliver 35 tools, seven categories, four existing workflows and 53 canonical sitemap URLs. Reuse the metadata registry and lazy component bindings, preserve Length/Weight and QR behavior, and keep all five tools browser-local with no persisted or shared input. Both live advertising providers remain off.

### Acceptance and exclusions

Prove exact defining ratios and domain bounds with independent numerical tests, complete each tool's catalog and browser integration, preserve the v0.6.1 loading/offline/privacy contracts, and validate independent inventories and required CI. No universal conversion engine, new runtime dependencies, existing converter migration, new backend or category, staging provisioning, v0.8.0 wave, currency, authentication, payments or live advertising activation. Address operational prerequisites separately before applicable readiness gates.

## Version 0.8.0 — Converter Utility Expansion (Wave 2)

**Status: v0.8.0 published and deployed on 2026-12-14** with the limits recorded
in [project status](project-status.md).

### Goal and scope

Add Pressure, Energy, Power, Fuel Economy and Angle Converters to the existing
Converters category, each running entirely in the browser with no persisted or
shared input. The catalog is 40 tools, 12 of them in Converters, seven
categories, four workflows and 58 canonical sitemap URLs. The existing registry,
lazy component bindings and converter family are reused.

### Acceptance and exclusions

Prove the defining ratios and domain bounds with independent numerical tests,
label approximate results, complete each tool's catalog and browser integration,
preserve the loading, offline and privacy contracts, and pass the independent
inventories and required CI. No new runtime dependencies, backend, API, database
or category, no universal conversion engine, no changes to existing converter
behavior, and no currency, authentication, payments, appearance work, staging
provisioning or advertising activation.

### Implementation status

All five converters are implemented within this scope and these exclusions, and
the implementation was reconciled against its public specifications. See
[project status](project-status.md) and the [changelog](../CHANGELOG.md).

## Version 0.9.0 — Advanced Utilities

**Status: published and deployed 2026-12-17.** The [v0.9.0 release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.9.0) includes 45 tools, eight categories, thirteen converters, 64 canonical sitemap URLs and 27 explicitly advertising-ineligible tools. The [third-party notices](../THIRD_PARTY_NOTICES.md) record the admitted distribution materials and terms. Publication and production verification are recorded in [project status](project-status.md#v090-advanced-utilities).

- **EXIF Viewer / Remover** inspects supported metadata in baseline JPEGs and
  verifies the rewritten bytes before offering a download. It preserves image
  encoding, required orientation and validated color-profile bytes.
- **Image-to-Text / OCR** recognizes printed English in JPEG, PNG and WebP
  locally using an exact same-origin worker, engine and language dataset.
- **Currency Converter** uses ECB reference rates, exact local arithmetic and
  disclosures for the rate date, acquisition time and freshness.
- **Background Remover** uses the owner-admitted U2NETP artifact with its
  attribution and license. Conversion-provenance and dataset uncertainty remain
  recorded; this roadmap does not reopen the completed release admission.
- **MP4-to-MP3** uses the reduced FFmpeg/LAME engine with published notices,
  corresponding source and recipient relinking materials.
- **HEIC Converter** uses the admitted `heic-to 1.5.2-rebuild.1` replacement
  with published source and recipient materials. Historical source correspondence
  for the previous decoder remains a separate remediation obligation.

Earlier Priority A+B planning deferred the four file utilities because of their
heavier processing and runtime requirements. They were later assigned to v0.9.0.

Independent utility, integration and runtime evidence is recorded in [TESTING.md](TESTING.md). The [deployment documentation](DEPLOYMENT.md) tracks distribution verification and development preparation.

## Existing-tool upgrade program

**Status: planned, following completed v0.9.0 release and owner-confirmed cleanup.**
The [45-tool review](UTILITY_UPGRADES.md) records each tool's released capability,
useful upgrade, competitive precedent and observable acceptance boundary. The
program deepens existing tools and four operational workflows. It does not
increase the catalog for its own sake or imply that these features are unique.

Prioritize complete tasks: prepare a logo/icon package, satisfy a file's selected
requirements, assemble readable documents, inspect data without changing it,
and export calculations with units and assumptions. SVG/ICO conversion is the
first delivery because it addresses a concrete current gap. Privacy, basic
conversion and tool chaining already exist both here and elsewhere; practical
controls and predictable output must make the improvements worthwhile.

The existing upload-preparation workflow already supports byte/dimension limits,
HEIC Photos to PDF already batches photos, PDF Packet already selects/reorders
pages, and PDF Pages for Slides already supports per-image byte limits. Extend
and expose those owners rather than recreate them. Preserve existing tool URLs,
simple modes, registry boundaries, precision, privacy, worker lifecycle and
advertising eligibility unless a later version explicitly changes a contract.

| Planned version | Product outcome | Existing tools covered |
| --- | --- | ---: |
| v0.10.0 — Image Format and Export | SVG/ICO/BMP interoperability, exact output layout and batch image downloads | 4 |
| v0.11.0 — Document and Image Finishing | Print layout, scan assembly, reviewed OCR, metadata comparison and mask correction | 8 |
| v0.12.0 — Developer and Text Workflows | File verification, structured exports and precise data/text inspection | 14 |
| v0.13.0 — Applied Unit Conversion | Mixed measurements, table conversion and explicit real-world assumptions | 12 |
| v0.14.0 — Time, Calculation and Rate Records | Duration lists, named zones, calculation sheets and dated currency exports | 6 |
| v0.15.0 — Media Extraction Controls | Chosen track/segment and qualified audio output options | 1 |

All 45 tools have an assignment. Version scope is public product direction;
private implementation plans are prepared only when that version begins.
Preserve earlier versions and unrelated Version-TBD work. A failed feasibility
check must return its specific unresolved capability for a planning decision,
without silently dropping scope or reclassifying an unimplemented feature as done.

### Common acceptance and exclusions

- Match actual output bytes, dimensions, page/frame order and selected constraints;
  state when a requested combination cannot be achieved.
- Preserve source input and show loss or interpretation before export. Batches
  need per-item failures, stable names, bounded memory and cancellation.
- Keep file and text content local; retain existing privacy and security policies.
  Currency may acquire shared reference data, while entered amounts stay local.
- Keep simple single-item controls usable. Add advanced modes progressively;
  no new universal tool engine, site redesign, account system or paid service.
- Use current bounded my-dev-kit retrieval and complete only affected contracts
  before implementation. Qualify each new codec, dataset, browser behavior and
  changed distribution artifact; do not repeat accepted qualification of unchanged bytes.
- Verify independent utility behavior before assembled integration and browser/
  package acceptance. Required hosted checks remain mandatory on their actual commits.
- Use existing aggregate events and real worked examples to evaluate use. No
  claim of search demand, conversion uplift or AdSense approval follows from this plan.
- Keep per-batch cleanup and version closeout mandatory under the existing
  [storage lifecycle](#planned-operational-maintenance--development-storage-lifecycle).

## Version 0.10.0 — Image Format and Export

**Status: planned; next implementation version.**

### Goal and scope

Make Image Converter, Image Resizer, Image Compressor and HEIC Converter produce
files ready for their intended destination. Add the following explicit directions:
SVG to PNG/JPEG/WebP; selected ICO frame to PNG/JPEG/WebP; PNG/JPEG/WebP to
multi-size ICO; a qualified 24/32-bit BMP input subset; and explicit opaque
24-bit BMP output. The [format direction matrix](UTILITY_UPGRADES.md#image-conversion-directions)
owns the distinction between reading, writing and later qualification.

Add fit/crop/pad, a manual focal point, no-upscale control and named output sizes.
Provide a logo/icon export package within the existing tool/workflow surfaces.
Make existing upload-target processing accessible from the image tools, adding
explicit locked constraints, a quality floor, preview and a bounded sequential
image queue. Add bounded sequential HEIC
batch image outputs and ZIP delivery, reusing the admitted decoder. These are
new image downloads; the existing HEIC-to-PDF workflow remains operational.

### Dependencies and acceptance

Qualify SVG rendering, fonts/unsupported resources, ICO frame encodings, BMP
variants and ZIP output under current browser/security constraints. Validate
actual encoded format, dimensions, alpha/background, requested frames and byte
limits with independent readers. An impossible target is a clear refusal, not
silent degradation. Reuse current image processing and upload verification;
preserve cancellation, route-exit cleanup, names and individual errors.

### Exclusions

No raster-to-SVG wrapper presented as vectorization, universal TIFF/RAW/PSD
support, animation preservation, HEIC encoding, unqualified AVIF/JPEG XL codec,
model replacement or new public category. True tracing and heavier formats
remain named qualification work below. No automatic claim that meeting file
limits guarantees acceptance by an external application or website.

## Version 0.11.0 — Document and Image Finishing

**Status: planned.**

### Goal and scope

Upgrade Merge PDF, Split PDF, Images to PDF, PDF to JPG/PNG, Compress PDF,
EXIF Viewer/Remover, Image to Text and Background Remover. Reuse current packet
and slide workflows. Add visual page ordering, duplex-scan interleaving,
named split groups and ZIP downloads; A4/Letter/Legal/custom paper, margins,
fit/crop and contact sheets; and exact pixel-size page export.

Add metadata before/after comparison, bounded cleaning batches and qualified
PNG/WebP metadata removal. Add OCR crop/rotate, editable review with uncertain
regions, selected-page PDF OCR and a small measured language expansion. Add
erase/restore, undo, edge preview and chosen backgrounds to the existing mask.
Extend Compress PDF's existing suitability/no-reduction feedback with an optional
maximum-byte check, measured pass/not-met status and useful next-step links.
Retain lossless processing without promising that every byte target can be met.
Lossy scan optimization remains separately qualified future work.

### Dependencies and acceptance

Use admitted image-format/layout capabilities from v0.10.0 and existing PDF,
OCR and background-removal boundaries. Check physical page geometry, selected
order, interleaving mismatches, archive contents, metadata preservation/removal
and edited alpha. Freeze language choices and accuracy/resource criteria before
implementation; PDF input requires rendering before OCR. Preserve the current
JPEG byte-level removal semantics and identify retained orientation/profile data.

### Exclusions

No universal PDF editor, silent rasterization, handwriting/translation promise,
model replacement, assumed perfect OCR, unrestricted batch size or new heavy
offline-cache claim. Searchable-PDF generation, table reconstruction, target-byte
PDF splitting and lossy PDF optimization remain separately qualified work.

## Version 0.12.0 — Developer and Text Workflows

**Status: planned.**

### Goal and scope

Upgrade all nine Developer and five Text tools in the [tool review](UTILITY_UPGRADES.md).
Prioritize file checksum verification/manifests, binary Base64, print-ready
structured QR exports, exact-token JSON diagnostics/comparison, query/form-data
inspection, collision-aware bulk slugs, HTML table/link extraction and invisible-
character/text-budget diagnosis. Extend diff precision and downloadable results;
add explicit GFM conversion, passphrases, UUID v7 inspection, JWT claim timelines
and local regex case packs with literal replacement preview.

### Dependencies and acceptance

Retain current strict parsers, JSON token fidelity, grapheme counting, secure
randomness, worker bounds and unverified JWT status. Independently verify raw
file bytes, checksums, QR payload/geometry, UUID fields, exact comparison and
ordered duplicate query parameters. Exported rows need explicit quoting,
spreadsheet interpretation and collision semantics. Qualify any incremental
hash engine, passphrase word list and inert Markdown preview before admission.

### Exclusions

No password/token retention, signing or key retrieval, server-side file processing,
automatic URL fetching, executable regex replacement, dynamic QR redirect
service, general code execution or silent content normalization. No migration
to a generic developer-workflow framework.

## Version 0.13.0 — Applied Unit Conversion

**Status: planned.**

### Goal and scope

Upgrade the twelve non-currency converters: mixed length and mass measurements;
temperature reading/change modes; named cooking-measure systems and recipe
volume scaling; dimensions-to-area totals; running pace; transfer-time estimates;
absolute/gauge pressure; entered energy/runtime/cost and appliance-use worksheets;
trip fuel/cost comparison; and degrees/minutes/seconds.

Add bounded paste/table conversion with original input, interpreted units,
per-row errors and export. Extend the existing exact arithmetic only where
appropriate, with explicit compatibility treatment for older Length/Weight
behavior. Tool-specific assumptions remain visible rather than hidden in a
universal unit parser.

### Dependencies and acceptance

Preserve exact defining factors and label rounded/estimated outputs. Test mixed
unit carries, fractions, reciprocals, zero/negative domains, temperature intervals,
pressure references, decimal/binary prefixes and aggregate rounding against
independent examples. Tables preserve row order and never silently discard errors.
Share presentation only where repeated behavior justifies it.

### Exclusions

No live tariffs/fuel prices, location or altitude inference, route service,
ingredient-density assumptions, emissions or fitness prediction, survey-grade
accuracy claim, universal conversion framework or Currency provider change.

## Version 0.14.0 — Time, Calculation and Rate Records

**Status: planned.**

### Goal and scope

Upgrade Time Arithmetic with duration lists, seconds and decimal-hour export;
Timestamp/Date Converter with named-zone table conversion; Age Calculator with
milestones and optional local tables; Calculator with a local calculation sheet
and deliberate sharing; Percentage Calculator with reverse/sequential/percentage-
point modes; and Currency Converter with a dated batch export and bounded
historical-date acquisition from the existing ECB source.

### Dependencies and acceptance

Keep durations separate from wall-clock times. Freeze named-zone data freshness,
range and daylight-saving ambiguity behavior; preserve existing offset mode.
Retain calendar-anniversary rules and old calculator shared-link reading while
making new entry local by default. One currency batch uses one rate snapshot;
date fallback must be visible and chosen. Verify formulas, inverse singularities,
rounding, missing rates, date boundaries and downloadable records independently.

### Exclusions

No calendar/scheduling service, legal-age determination, jurisdictional tax rules,
transaction-rate quote, account/history backend, arbitrary expression execution
or guessed locale/time-zone interpretation. Exact decimal/fraction calculator
semantics require a separate explicit contract before replacing existing arithmetic.

## Version 0.15.0 — Media Extraction Controls

**Status: planned.**

### Goal and scope

Extend MP4-to-MP3 with supported-track selection, a chosen start/end segment,
local preview and a small set of speech/music output presets. Preserve the
existing simple conversion mode and bounded local processing.

### Dependencies and acceptance

Qualify every new command/option on the exact reduced engine, not an upstream
full-build feature list. Independently check selected track, channels, sample
rate, bitrate and segment duration/completeness, including cancellation and
failure withholding. Preserve source/relink delivery for any changed artifacts.

### Exclusions

No streaming-site download, URL ingestion, general video editor, unlimited media
size or arbitrary FFmpeg command surface. Other containers/codecs require their
own useful-task evidence and engine/resource/distribution qualification.

## Upgrade qualifications — Version TBD

Keep these explicit follow-ons without representing them as supported or making
them blockers for unrelated upgrades:

- TIFF selected-page conversion; animation-aware GIF/APNG/WebP; useful AVIF,
  JPEG XL, PSD/RAW pairs; and HEIC output, each with a defined format subset.
- Actual PNG/JPEG logo tracing to SVG, with approximation/detail controls;
  never substitute a raster embedded in SVG for vector output.
- OCR table reconstruction/searchable PDFs, target-byte/bookmark PDF splitting,
  embedded-image extraction and explicitly lossy scanned-PDF optimization.
- New automatic segmentation models and broader media codecs only after a
  measured improvement justifies their resource and distribution costs.

The version-level decision must name supported behavior, realistic limits,
failure handling and the evidence needed before assigning any of these items.

## Planned operational maintenance — persistent isolated staging

**Status: proposed, not provisioned.** Prioritize this before requiring another
authenticated Preview runtime acceptance gate. Version assignment and external
resource creation require separate planning/owner authorization; do not expand
the released application scope.

- Establish a dedicated Neon staging database or isolated branch seeded with
  synthetic observability data. Use the existing schema and least-privilege
  writer and read-only roles; never copy Production credentials or real user
  data into Preview.
- Bind Preview-only configuration to an explicitly selected stable protected
  staging environment for Public and Dashboard; keep ordinary previews
  fail-closed by default. Exercise authenticated Dashboard rendering and
  read-only permissions with representative data.
- For Reporting, reuse the existing protected Stytch Test OAuth and synthetic
  aggregate fixture contract where applicable. Any database-backed staging
  acceptance must use an isolated reader; do not combine database credentials
  with the existing fixture mode that rejects them.
- Define exact staging identity, access protection, configuration, acceptance,
  cost and resource lifecycle before implementation. No new resources or
  secret changes follow from this roadmap entry.
- Freeze release-critical and feature-activation gates before readiness.
  Qualify new governance/scanning before the release PR. Preserve native
  failures and use bounded evidence-based recovery rather than changing
  application code to obtain green instrumentation checks.

See [deployment policy](DEPLOYMENT.md), [Dashboard deployment](../dashboard/DEPLOYMENT.md)
and [Reporting authentication](../reporting/README.md).

## Planned operational maintenance — development storage lifecycle

**Status: proposed preventive improvements; v0.6.1 and v0.7.0 closeouts complete.**
The accepted v0.6.1 compaction report reduced the whole project from 25.80 GB
to 4.97 GB logical (5.26 GB allocated). Do not reopen that completed cleanup
campaign. The 2026-12-12 v0.7.0 closeout reduced allocation from 8.21 GB to
6.22 GB. Retiring the separately protected v0.6.1 verification environment
requires an explicit change to its retention contract.

Storage is managed by artifact lifecycle, not by size (policy corrected
2026-12-11). The earlier planning thresholds (5 GB target, 6 GB warning, 8 GB
review, and the v0.7.0 7.5 GB ceiling) are withdrawn; no fixed project size
blocks execution.

- Measure the whole project (decimal GB, logical and allocated bytes, free
  disk space) as resource information, and account for new major allocations.
- At the end of each completed batch, retire superseded build outputs,
  disposable diagnostic scripts, redundant temporary copies, obsolete caches
  and reproducible bulk that has no active consumer. Keep dependencies the next
  batch needs.
- After each version, perform a comprehensive resource closeout.
- Cleanup is required even when disk space is plentiful. Preservation and
  active-resource requirements take precedence, and there are no automatic
  deletion triggers or implemented CI gates.
- Assess actual volume capacity before large campaigns, keep one active
  implementation environment per version and reuse compatible dependencies,
  tools and browsers.
- Before every destructive operation, verify path containment, ownership and
  the absence of active consumers, name the evidence that is retained, write the
  retirement intent to the receipt and verify that it persisted; then execute
  and record the actual outcome.
- Verify a lossless archive independently before removing its original files.

Recorded cleanup: on 2026-12-11 the v0.7.0 B1-R1 targeted CI-R1 cleanup took the
project from 7,137,491,903 to 5,448,322,477 logical bytes (7,525,965,824 to
5,743,763,456 allocated) by removing reproducible bulk and losslessly
compressing diagnostic output. The local receipt is
`.my-dev-kit-workflow/tmp/v0.7.0/implementation/b1/cleanup/ci-r1-cleanup-receipt.json`.

| Improvement | Responsible owner |
| --- | --- |
| One required live verification environment for the latest release; additional live environments need an explicit consumer | Global Planner |
| Retire disposable/superseded workspaces after each campaign; reuse compatible dependencies where safe | my-dev-kit-orchestrator and readiness harness |
| Retain meaningful failure evidence and limit routine screenshot/video/trace bulk | Browser test harness |
| Preserve immutable final build identities and exact required verification dependencies | Release workflow |
| Compact superseded historical evidence; preserve original manifests and record retired members, rather than archiving reproducible bulk by default | Closeout workflow |
| Account for storage before large campaigns and verify cleanup afterwards | Orchestrator and Global Planner |

Retain meaningful historical reports, unique inputs/patches, original manifests,
recovery material and the current final-verification closure. Superseded full
historical replay is no longer a default requirement. Never silently retire an
active or final-verifier dependency. Keep the registered my-centcom inputs
until separately authorized. Standardized shared workflow/starter-kit changes
require their own work outside this repository; this entry does not implement
them.

## Post-v0.6 catalog architecture checkpoint

After the 30-tool A+B catalog is complete, reassess the current architecture before planning a much larger catalog.

The checkpoint should inspect measured evidence for:

- registry size and static import fan-in;
- production route/client bundle output;
- catalog payload size;
- search/filter responsiveness;
- build time;
- shared-tool UI maturity;
- storage-key ownership/versioning needs;
- SEO crawl/discovery infrastructure;
- dependency cost of file-processing tools.

The v0.6.0 [checkpoint](reports/V0_6_0_CATALOG_ARCHITECTURE_CHECKPOINT.md) is complete with disposition
`CONTINUE_WITH_TARGETED_FOLLOWUP`. At that checkpoint the deferred work was
shared client-bundle scalability (route-specific component loading and metadata ownership that keep one
canonical registry), the workspace-associated build overhead, shared clipboard behavior, Merge PDF
timing reliability under load, and authorized cleanup of benchmark resources.
The v0.6.1 ledger tracks subsequent
maintenance and the open workspace build-overhead investigation.

This checkpoint does not presume a redesign. The v0.1.1 architecture investigation found the current architecture appropriate for the next several dozen utilities and identified larger-scale catalog/search/component-loading evolution as a later evidence-driven concern.

## Cross-version enabling work

The following capabilities support product versions and should be implemented when the first owning product version needs them. They are not standalone product versions in this roadmap.

### Browser end-to-end validation

Browser-level validation is implemented in v0.2.0 with separate production desktop/mobile Chromium and CI gates. Extend it proportionately for later browser-visible releases.

Static/unit checks must not be presented as browser proof when the acceptance requirement is browser-visible behavior.

### Shared tool UI primitives

The platform may gain shared file-input, result, download, text-output, validation, or action primitives as repeated implementations demonstrate stable common behavior.

Do not pre-design a universal tool engine or speculative component hierarchy.

### Bundle and dependency measurement

Measure production bundle/dependency impact when image/PDF/developer tools introduce materially heavier dependencies. Do not change registry/component-loading architecture without evidence.

### SEO/catalog growth support

Existing per-tool/category metadata is a foundation, not evidence that discovery is complete. The 2026-10-01 repository review identified script-button catalog navigation, an inactive header search field, minimal tool-page presentation, and no sitemap/robots implementation in the inspected app/public listings.

The bounded discovery work subsequently added crawlable links, server-rendered
guide content, metadata/canonical consistency, and a registry-derived
sitemap/robots policy. After the v0.3 document family, the live sitemap contains
23 canonical HTTPS apex URLs. A 2026-10-07 Search Console redirect notice was
investigated: the known redirected variants are intentional HTTP/HTTPS and
trailing-slash normalization, while all 23 current sitemap URLs passed a live
direct-200, indexable, self-canonical audit. The current sitemap was re-submitted
to Google for re-download. The remaining pre-v0.4 infrastructure check is to
verify the Vercel `www` → apex redirect because Google retains historical
`www` crawl/index evidence. Search-engine recrawl and index inclusion remain
measurement, not a product-version gate unless they expose an actual canonical
production defect.

See UI, discovery, and measured growth and
the [pre-v0.4 indexing checkpoint report](reports/PRE_V0_4_INDEXING_CHECKPOINT_2026-10-07.md)
for the bounded operational evidence and remaining follow-up.

This changes the priority of a bounded discovery subset, not the catalog version sequence. Broader ranking/recommendation systems, new analytics vendors, and server-backed search remain deferred. Neither search eligibility nor modern styling guarantees rankings, traffic, or LLM citations.

### Near-term UI and discovery pilot

Status: Delivery 1 is implemented and user-approved. Delivery 2 is implemented,
validated, merged, and publicly deployed. Delivery 3 technical launch is
complete. Google Search Console now has the production sitemap submitted and
re-submitted after the catalog expanded to 23 canonical URLs; canonical recrawl
and indexing remain under observation. Bing Webmaster submission and the later
measurement review remain operational follow-up.

Goal: make the existing tools more useful and visually distinct before expanding the amount of redesign work. Start with the homepage and Image Resizer, proposing compact top navigation and a settings-plus-preview workspace rather than repeating the existing permanent-sidebar composition. Preserve the registry, routes, themes, local-processing/privacy contracts, and existing banner decisions unless explicitly revised.

Delivery 2 extends the accepted pattern across the other three image tools and
adds the bounded search foundation above. Its public production technical
launch completed on 2026-10-04. Google Search Console sitemap submission has
since been completed and the then-current 23-URL sitemap was re-submitted on
2026-10-07 after redirect/canonical verification. Bing Webmaster submission
remains operational follow-up; measurement is future evidence collection, and
owned-site distribution remains a separate optional task. The owner approved
the HEIC production-license gate for v0.2.0.

The detailed plan owns this enhancement's delivery boundaries. It is not a retroactive v0.2 implementation plan or a new numbered catalog version. No new utility, bulk processing, target-size compression, generic file framework, large content program, or AI-specific integration is added to the first delivery.

## Documentation and specification debt policy

The repository currently contains a substantial generated component/module specification layer, including many thin stubs.

This debt must not become a standalone requirement to rewrite every specification before productive work can continue.

The rule remains:

> Complete the specification for an affected component or module before that unit enters implementation scope.

Therefore:

- targeted specification completion is part of version preparation;
- unrelated stubs remain outside the version;
- global completion of all stubs is not a planned catalog release;
- generated inventory artifacts are not canonical product plans;
- each version implementation plan should identify only the affected specification owners.

## Theme specification debt

Production supports six selectable palettes in Light, Dark and System modes,
plus fixed-dark One Dark. The [design specification](DESIGN.md) owns the
current appearance contract.

Theme implementation is functional. Theme/design documentation must remain current before future visual-system behavior changes.

No standalone catalog version is assigned solely to theme documentation debt.

## Planned work — Version TBD

The following planned items remain preserved but are not assigned to the concrete Priority A+B version sequence.

They must not be silently folded into a catalog version without an explicit planning decision. The About page was previously unassigned and was completed in v0.4.3; no additional publisher page work is assigned here.

### HTTP security-header hardening

The security-header policy was assigned to DEF-02 in v0.6.1, batch M2, and
implemented across the public application, Dashboard and Reporting. The
maintenance plan retains the residual
direct authenticated header/cache-policy evidence limitation and future
provider-activation qualification. Existing qualified controls were accepted
for v0.6.1 closeout; the residual is not a new release gate. Define any future
policy expansion, ownership, environment differences, compatibility and
validation evidence before assigning additional work.

### Recently-used tool integration

The recently-used module exists but requires product/UI ownership before its runtime integration or presentation is scheduled.

Do not add a recently-used UI surface without an explicit product decision.

### Metadata and discovery enrichment

Tags/popularity support exists in the current architecture, but consumer/ranking/featured semantics remain unresolved.

Do not introduce recommendation/ranking behavior until the consumer surface and semantics are explicitly defined.

The near-term UI/discovery plan defines only functional search entry, real destination links, populated-category discovery, a curated image-tool group without popularity claims, related image-tool links, and basic SEO. It does not authorize personalized ranking, a new recommendation engine, or the full deferred enrichment workstream.

### RustLogProvider startup activation

The provider and `/api/log` endpoint exist. Startup owner, environment behavior, network/privacy expectations, fallback behavior, and validation remain unresolved.

### Analytics provider swap

The analytics abstraction still supports a future replacement of the provider
used for application-generated events. That work remains deferred. The planned
Vercel Web Analytics integration is explicitly additive traffic analytics; it
does not authorize replacing the existing analytics/observability providers or
duplicating canonical tool events.

### Advertising provider integration

AdSense and TinyAdz integration capabilities exist; both live providers remain
disabled. The [advertising contract](ADVERTISING.md) owns current eligibility,
privacy and loading boundaries. Live activation, consent, provider-specific
security and acceptance remain separate unassigned operational work, not
implemented or approved activation.

### Server-side storage backend

The current storage abstraction is browser-backed. Any durable/server-backed evolution requires explicit decisions for backend technology, state ownership, migration, synchronization, authentication relationship, offline behavior, and compatibility.

### Authentication

Authentication is not required for the Priority A+B catalog. It requires separate product/security/API/state planning before version assignment.

### Payments

Payments remain future/unresolved and require independent provider, business, authentication, API, and security decisions before version assignment.

## Version sequence

The current concrete product sequence is:

```text
v0.1.0  Original product baseline

v0.1.1  Development Validation Hardening
        integrated / accepted validation baseline
        ↓
v0.2.0  Image Utility Foundation
        ↓
v0.3.0  PDF & Document Essentials
        ↓
v0.3.1  Vercel Web Analytics (released 2026-10-06)
        ↓
v0.4.0  Core Text, Data & Sharing Utilities (released 2026-10-08)
        Priority A complete
        ↓
v0.4.1  UI and Converter updates (released 2026-10-11)
        ↓
v0.4.2  User Feedback & Retractable Site Chrome (released 2026-10-20)
        ↓
v0.4.3  Utility Value, Trust & Discoverability (released 2026-10-21)
        ↓
v0.4.4  Site Quality & Search Recovery (released 2026-11-28)
        ↓
v0.5.0  Developer & Text Utility Suite (released 2026-12-03)
        ↓
v0.6.0  Time & Everyday Calculators
        Priority A+B complete
        ↓
v0.6.1  Correctness, Security and Architecture Maintenance (released 2026-12-09)
        Closeout complete 2026-12-10
        ↓
v0.7.0  Converter Utility Expansion (Wave 1)
        ↓
v0.8.0  Converter Utility Expansion (Wave 2) (released 2026-12-14)
        ↓
v0.9.0  Advanced Utilities (released 2026-12-17; cleanup owner-confirmed complete)
        ↓
v0.10.0 Image Format and Export (planned)
        ↓
v0.11.0 Document and Image Finishing (planned)
        ↓
v0.12.0 Developer and Text Workflows (planned)
        ↓
v0.13.0 Applied Unit Conversion (planned)
        ↓
v0.14.0 Time, Calculation and Rate Records (planned)
        ↓
v0.15.0 Media Extraction Controls (planned)
```

Items under **Planned work — Version TBD** remain outside this sequence until explicitly assigned.

## Cross-version dependencies

### Validation foundation

v0.1.1 is the prerequisite development baseline for later implementation work.

### Documentation-first implementation

Every implementation version must inspect current repository state, use current my-dev-kit evidence before source/test edits, and complete affected specifications before production implementation.

This does not require global completion of unrelated stubs.

### Browser evidence

v0.2.0 establishes the browser-validation capability required by the first file-processing product workflows. Later versions extend that evidence only as needed.

### Architecture preservation

Later versions must continue to use established owners:

- tool registration → `ToolDefinition` / `tool_definition_list`;
- tool queries → metadata layer;
- persistence → storage abstraction;
- themes → existing theme registry/storage/runtime;
- logging → existing log/provider abstraction;
- analytics → existing analytics abstraction;
- tool lifecycle → `ToolClientFrame`;
- observability → observability facade;
- layout → `AppShell`;
- navigation → explicit navigation data;
- SEO → registry metadata and existing SEO helpers.

Refresh architecture assimilation before implementation when a version introduces a new canonical state store, new persistence architecture, major route/state redesign, new framework/service boundary, new public contract family, major subsystem replacement, or substantial repository restructuring.

### Catalog-scale architecture evolution

Do not redesign the registry/search/component-loading architecture merely because the catalog is growing.

Measure first. The post-v0.6 checkpoint decides whether further evolution is justified.

## Global validation expectations

Every implementation version must preserve the repository's required validation chain.

At minimum:

- type checking passes;
- linting passes;
- unit/contract/integration tests pass;
- browser tests pass when the version's acceptance depends on browser-visible behavior;
- production build passes;
- `npm run verify` passes;
- documentation is reconciled with implemented behavior;
- affected component/module specifications match the final implementation.

A version is not release-ready merely because implementation code is complete. Implementation completeness, documentation reconciliation, readiness, release/integration, and publication/deployment remain separate workflow states.

## Roadmap boundaries

This roadmap does not authorize a coding agent to:

- invent behavior for any listed utility;
- prewrite implementation batches for future versions;
- add Priority C utilities to the Priority A+B sequence;
- introduce new categories without resolving the documented planning decision;
- introduce server processing merely because browser processing is inconvenient;
- implement Version-TBD work without explicit assignment;
- select external analytics, advertising, storage, OCR, background-removal, or media providers;
- implement authentication or payments;
- complete unrelated specification stubs;
- reorganize the version sequence without an explicit planning decision.

Where a version has unresolved planning decisions, resolve them before its implementation plan is frozen.

## Next planning action

Current checkpoint (2026-12-17): v0.9.0 is published and deployed, and the owner
has confirmed cleanup complete. Review the [existing-tool upgrade inventory](UTILITY_UPGRADES.md),
then prepare the private v0.10.0 Image Format and Export implementation plan
using current bounded repository retrieval. Qualify the specified format
directions and affected workflow contracts before freezing implementation.
This roadmap update authorizes product planning; it does not claim that any
new tool behavior, codec or later version is implemented or release-ready.

Previous checkpoint: v0.8.0 delivered the second converter wave (40 tools,
seven categories, 58 sitemap URLs) on 2026-12-14. v0.7.0 was published,
deployed and closed out on 2026-12-12. Currency was subsequently delivered
in v0.9.0.

Previous checkpoint (2026-12-10, historical): v0.6.1 is published, and closeout documentation was integrated by PR #76. Do not reopen maintenance or repeat cleanup/qualification. P0 architecture retrieval was admitted with notes, and the first converter wave is assigned to v0.7.0 under the frozen implementation plan. The next implementation action is B1 — Temperature Converter, after baseline and plan integration verification. Preserve residual ledger obligations and storage controls. Staging must be established before requiring another authenticated Preview gate. No production release or external resource provisioning is authorized by this planning record.

Historical checkpoint (2026-12-05): v0.6.1 maintenance followed the
v0.6.1 implementation plan. M0 and M1
are recorded there; M2 is next and needs its own authorization. The v0.6.0
record below is historical.

The v0.6.0 implementation plan
records the planner-defined feature contracts, architecture, test responsibilities
and measured catalog checkpoint following bounded repository retrieval.
P0 and P0-R1 prepared the baseline and acceptance infrastructure. The agent
reported B1-F1 corrected and B1, B2 and B3 accepted. All three planned tools
are implemented in the 30-tool v0.6.0 source. B4 and the matched B4-R1
diagnostic are accepted on the reported evidence, with targeted performance and
shared-bundle follow-ups; no material source-attributable build regression was
demonstrated. B5 (implementation completeness and documentation
reconciliation), the bounded B5-R1 correction and the later pre-release
correction and readiness records are in [project status](project-status.md).
Preserve accepted behavior, future scope and all historical measurements, and
exclude the separate blocked v0.5.1 maintenance work. The approved catalog
scope remains Timestamp / Date Converter,
Age Calculator and Percentage Calculator, preserving the existing time/math
architecture, seven categories and all 27 existing tools. The post-catalog
architecture checkpoint was subsequently completed in v0.6.0. Converter expansion proposals and
Version-TBD work remain outside this release. External advertising and deployment
follow-up remains separate from the catalog scope.


The complete v0.4.4 Site Quality & Search Recovery plan
shipped in v0.4.4. The v0.5.0 source expands the catalog to 27 tools. The [2026-10-26 quality audit](reports/ADSENSE_QUALITY_AUDIT_2026-10-26.md)
remains historical evidence of the original priorities. Actual publication
and deployment identity are recorded separately in [project status](project-status.md)
and external release records; live advertising and AdSense review are not
implied by implementation.

Historical handoff at the 2026-10-20 planning checkpoint: GitHub Release `v0.4.2` is published and its tag matches the then-current `master` commit `106cc1bfe3d1e40a9be2469fc28061c8d3e09d87`; this does not verify Vercel production activation. The next planned product version is `v0.4.3 — Utility Value, Trust & Discoverability`, governed by its existing five-batch plan. Before Batch A, verify the latest source/owners and establish original fixture provenance and measurable facts; verify truthful public publisher identity and the selected direct-Resend contact sender/inbox before Batch D, without blocking earlier example and discovery work. Preserve the current 18-tool catalog and the frozen later versions; treat support-service activation and any AdSense re-review as separate operational decisions.

Verified planning state (2026-10-19): PR #33 reconciled the v0.4.1 release
record, PR #34 integrated the v0.4.2 plan, and PR #35 integrated the v0.4.3
plan into `master`. Both patches were planned and unpublished at that point. At the 2026-10-19 update checkpoint, v0.4.2 implementation was complete in the feature worktree and publication had not yet occurred; v0.4.3 remained planned.
v0.4.2 followed the existing frozen plan and preflight;
v0.4.3 follows without moving its product-value scope into v0.4.2.

Product-value planning update (2026-10-18): keep v0.4.2 reporting/chrome as its own planned release and add v0.4.3 as the bounded site-value response to the publisher-reported AdSense Low value content rejection. The new v0.4.3 plan defines truthful original file-processing demonstrations, homepage/category differentiation, operator-confirmed About/Contact, and real follow-up evidence. Do not treat the Google rejection as a technical CI defect or promise approval. Website improvements can be designed independently of v0.4.2's support backend; any numeric release-order change requires explicit approval, not an implicit new dependency.

Historical planning checkpoint (2026-10-14): this note recorded the priority to
prepare and implement v0.4.2 after v0.4.1 post-release documentation PR #33,
using the patch plan. That work is now
complete; the frozen v0.5.0 catalog expansion and its nine-tool scope remain
unchanged.

The following v0.3.1 release-preparation handoff text is historical and superseded by the completed 2026-10-06 release; it is retained for planning traceability:

v0.3.1 implementation, documentation reconciliation, readiness and release
preparation are complete. The next workflow is release integration and
production launch. The v0.3.1 frozen plan
and [implementation report](reports/V0_3_1_VERCEL_WEB_ANALYTICS_IMPLEMENTATION_REPORT.md)
record scope and implementation evidence.

Delivery 1 is implemented and user-approved. Delivery 2 is implemented,
validated, merged, and publicly deployed. Delivery 3 technical launch is
complete. Remaining operational follow-up is owner-authenticated Google Search
Console and Bing Webmaster sitemap/priority-URL work, followed by the planned
28-day measurement review. These steps do not imply ranking or traffic
improvement. Current v0.3.0 production state is recorded in project-status.md.

Historical v0.2 implementation and exact-SHA readiness record: the eight hosted
workflows passed at 339091c5aaf4ad31be656756a7f4e4c121cc37de on the immutable
validation/v0.2.0-heic-license-339091c5 ref. The owner approved the HEIC
production-license gate. Root package metadata remained 0.2.0; dashboard package
metadata remained independently versioned at 0.1.0.

Historical process debt: the referenced
`docs/plans/v0.2.0-implementation-plan.md` is absent from the repository and its
available history. No retroactive version plan was created. Future versions
should freeze their implementation plan before coding prompts are issued.

## Post-release category migration and converter expansion proposal — 2026-10-11

The new category migration replaces public Everyday with Converters (converter),
keeps Length/Weight and all tool URLs, moves QR to Developer, and permanently
redirects /category/everyday. This records a later decision; the historical v0.4
decision is unchanged. The migration shipped in v0.4.1 (verified from tag source: the
`v0.4.0` category definition is `everyday`, the `v0.4.1` definition is `converter`); the
converter waves below were originally proposals. The first wave is now assigned to v0.7.0; the second remains unapproved.

The original first wave (Temperature, Volume, Area, Speed and Data Storage)
is assigned to v0.7.0 by the implementation plan.
A second wave is proposed for v0.8.0: Pressure, Energy, Power, Angle and Fuel Economy.
The second wave remains a proposal, not frozen scope or a release promise. v0.5.0 and v0.6.0 are
unchanged. Units, accuracy, feasibility, user value, tests and a possible shared
interface are recorded in the catalog proposal.
Update 2026-12-14: the second wave is assigned to v0.8.0 and is implemented. See
the v0.8.0 section above.
Before v0.9.0, Currency was deferred until its data/freshness/cache/failure/disclosure
contract could be designed and approved.

Historical status note (2026-10-27): v0.4.4 Batch 5 (four task guides, the `/guide` hub and their discovery links) is implemented locally on `feature/v0.4.4-site-quality`; the release, container gate and whole-site reconciliation remain Batch 6 work. Batch 6 verification (2026-10-27) found the container gate and one complete browser run still not green, so v0.4.4 is not release ready; see [project status](project-status.md) and the [implementation report](reports/V0_4_4_SITE_QUALITY_IMPLEMENTATION_REPORT.md).

## Production status of the sitewide refresh

The sitewide redesign (searchable 18-tool Home, working browser-local workflows, interactive Guide finder, 36 canonical URLs, seven art-directed palettes) shipped through PR #51 within v0.4.4. The separate A3 test patch remains unintegrated. The workflows supersede the four original manual task guides. The v0.5.0 source extends that catalog. The v0.6.0 scope was subsequently implemented and published; its original ordering remains unchanged.


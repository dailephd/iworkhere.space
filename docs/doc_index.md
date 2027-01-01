# docs/doc_index.md

## v0.11.1 maintenance documentation

[Testing](TESTING.md#application-integrity-checks) describes registry-driven regression coverage. [Deployment](DEPLOYMENT.md) describes distribution contracts, checkout attributes and release-source validation. [Roadmap](ROADMAP.md#planned-operational-maintenance--development-storage-lifecycle) describes development storage retention.

# Documentation Index

For v0.9.0, see [architecture](architecture.md#v090-advanced-utility-boundaries) for shared boundaries, [advanced utility contracts](modules/AdvancedUtilities.md) for file operations, [OCR](modules/ImageOcr.md) and [Currency](modules/CurrencyConverter.md) for their module contracts, [testing](TESTING.md#v090-private-acceptance) for evidence scope, and [deployment](DEPLOYMENT.md#v090-worker-preparation-and-distribution) for preparation and distribution.

For planned improvements to all 45 existing tools, start with the
[upgrade program](ROADMAP.md#existing-tool-upgrade-program),
[tool-by-tool decisions](UTILITY_UPGRADES.md) and
[complete research](UTILITY_RESEARCH.md). These are public product
scope and research; version implementation plans remain private.

For planned bioinformatics and scientific utilities, start with the next release,
[v0.13.0 — Molecular Biology and Sequence Essentials](ROADMAP.md#version-0130--molecular-biology-and-sequence-essentials).
See the [scientific utility program](ROADMAP.md#scientific-utility-program) and
[BIOINFORMATICS.md](BIOINFORMATICS.md) for all 23 tool-level methodology references,
commercial/redistribution screening, reference data and advertising privacy
requirements. The remaining existing-tool upgrades follow in v0.14.0–v0.20.0;
later scientific releases remain v0.21.0–v0.24.0.

### docs/modules/CalendarDate.md

**Summary:** v0.6.0 B1 private Gregorian calendar primitive for Time tools:
integer day ordinals for years 0001–9999, strict YYYY-MM-DD parsing and clamped
month addition, with no clock, zone or `Date` access.
**When to read:** Changing any Time tool's calendar arithmetic.

### docs/modules/TimestampDateConverter.md

**Summary:** v0.6.0 B1 pure conversion between Unix seconds/milliseconds,
explicitly offset dates and UTC; strict grammar, supported range, error codes
and the browser-local description contract.
**When to read:** Changing Timestamp / Date Converter logic.

### docs/components/TimestampDateConverterTool.md

**Summary:** v0.6.0 B1 client UI for Timestamp / Date Converter: modes, Use
now, Reset, per-field errors and focus, Copy, telemetry and privacy.
**When to read:** Changing the converter's interface or its browser tests.

### docs/modules/AgeCalculator.md

**Summary:** v0.6.0 B2 pure Gregorian calendar age between a date of birth and
an Age on date: strict two-date validation, direct clamped monthly
anniversaries, elapsed days and weeks, the February 29 birthday convention and
the year-9999 limit.
**When to read:** Changing Age Calculator logic.

### docs/components/AgeCalculatorTool.md

**Summary:** v0.6.0 B2 client UI for Age Calculator: post-mount browser-local
today, Use today, Reset, per-field errors and focus, Copy summary, telemetry
and privacy.
**When to read:** Changing the age calculator's interface or its browser tests.

### docs/modules/PercentageCalculator.md

**Summary:** v0.6.0 B3 private exact percentage arithmetic: the bounded
decimal grammar, five frozen formulas, BigInt rational arithmetic under the
ES2017 target, single rounding to 12 places with ties away from zero, and the
30-digit defensive bound.
**When to read:** Changing Percentage Calculator logic.

### docs/components/PercentageCalculatorTool.md

**Summary:** v0.6.0 B3 client UI for Percentage Calculator: calculation type,
adjustment direction, relabelled values, per-field errors and focus, result,
formula and rounding notice, Copy result, Reset, telemetry and privacy.
**When to read:** Changing the percentage calculator's interface or its browser tests.

### docs/modules/ConverterArithmetic.md

**Summary:** v0.7.0 B1 exact rational arithmetic private to the Converter tool
family: input grammar and bounds, reduced BigInt fractions, 18-significant-digit
display and the unsupported-arithmetic path.
**When to read:** Changing converter parsing, arithmetic or number display.

### docs/modules/TemperatureConverter.md

**Summary:** v0.7.0 B1 pure temperature domain: Celsius, Fahrenheit and Kelvin,
exact formulas, absolute-zero validation, NIST source and the result interface.
**When to read:** Changing Temperature Converter logic.

### docs/components/TemperatureConverterTool.md

**Summary:** v0.7.0 B1 client UI for Temperature Converter: explicit Convert,
Swap units, Reset, errors and focus, Copy result, telemetry and privacy.
**When to read:** Changing the temperature converter's interface or its browser tests.

### docs/components/ConverterForm.md

**Summary:** v0.7.0 B2 controlled, presentation-only converter form shared by
the ten converter-family tools: props, stable ids, accessibility semantics and
its no-module boundary.
**When to read:** Changing the shared converter form or adding a converter.

### docs/modules/VolumeConverter.md

**Summary:** v0.7.0 B2 pure volume domain: metric, US liquid and Imperial
units, exact defining factors, negative rejection and sources.
**When to read:** Changing Volume Converter logic.

### docs/components/VolumeConverterTool.md

**Summary:** v0.7.0 B2 client UI for Volume Converter on ConverterForm:
defaults, messages, copy payload, telemetry and privacy.
**When to read:** Changing the volume converter's interface or its browser tests.

### docs/modules/AreaConverter.md

**Summary:** v0.7.0 B2 pure area domain: squared exact length factors,
hectare, international acre and square mile, negative rejection and sources.
**When to read:** Changing Area Converter logic.

### docs/components/AreaConverterTool.md

**Summary:** v0.7.0 B2 client UI for Area Converter on ConverterForm:
defaults, messages, copy payload, telemetry and privacy.
**When to read:** Changing the area converter's interface or its browser tests.

### docs/modules/SpeedConverter.md

**Summary:** v0.7.0 B3 pure speed domain: m/s, km/h, mph, ft/s and knots from
exact mile, foot, nautical-mile and hour definitions, negative rejection and
sources.
**When to read:** Changing Speed Converter logic.

### docs/components/SpeedConverterTool.md

**Summary:** v0.7.0 B3 client UI for Speed Converter on ConverterForm:
defaults, messages, copy payload, telemetry and privacy.
**When to read:** Changing the speed converter's interface or its browser tests.

### docs/modules/DataStorageConverter.md

**Summary:** v0.7.0 B4 pure data storage domain: bit, byte, decimal kB–PB and
binary KiB–PiB from exact bit counts, case-sensitive ids, always-exact output
bounds, fraction semantics and sources.
**When to read:** Changing Data Storage Converter logic.

### docs/components/DataStorageConverterTool.md

**Summary:** v0.7.0 B4 client UI for Data Storage Converter on ConverterForm:
defaults, messages, copy payload, telemetry, privacy and offline use.
**When to read:** Changing the data storage converter's interface or its browser
tests.

### docs/modules/PressureConverter.md

**Summary:** v0.8.0 pure pressure domain: eight units, nonnegative absolute pressure, exact factors and sources.
**When to read:** Changing Pressure Converter logic.

### docs/components/PressureConverterTool.md

**Summary:** v0.8.0 client UI for Pressure Converter on ConverterForm: defaults, messages,
copy payload, telemetry, privacy and offline use.
**When to read:** Changing the pressure converter's interface or its browser tests.

### docs/modules/EnergyConverter.md

**Summary:** v0.8.0 pure energy domain: eight units, signed values, thermochemical calorie and International Table BTU.
**When to read:** Changing Energy Converter logic.

### docs/components/EnergyConverterTool.md

**Summary:** v0.8.0 client UI for Energy Converter on ConverterForm: defaults, messages,
copy payload, telemetry, privacy and offline use.
**When to read:** Changing the energy converter's interface or its browser tests.

### docs/modules/PowerConverter.md

**Summary:** v0.8.0 pure power domain: five units, signed values and two distinct horsepower units.
**When to read:** Changing Power Converter logic.

### docs/components/PowerConverterTool.md

**Summary:** v0.8.0 client UI for Power Converter on ConverterForm: defaults, messages,
copy payload, telemetry, privacy and offline use.
**When to read:** Changing the power converter's interface or its browser tests.

### docs/modules/FuelEconomyConverter.md

**Summary:** v0.8.0 pure fuel economy domain: four units, positive values, reciprocal conversion and display bounds.
**When to read:** Changing Fuel Economy Converter logic.

### docs/components/FuelEconomyConverterTool.md

**Summary:** v0.8.0 client UI for Fuel Economy Converter on ConverterForm: defaults, messages,
copy payload, telemetry, privacy and offline use.
**When to read:** Changing the fuel economy converter's interface or its browser tests.

### docs/modules/AngleConverter.md

**Summary:** v0.8.0 pure angle domain: six units, signed multi-turn values and the certified pi enclosure.
**When to read:** Changing Angle Converter logic.

### docs/components/AngleConverterTool.md

**Summary:** v0.8.0 client UI for Angle Converter on ConverterForm: defaults, messages,
copy payload, telemetry, privacy and offline use.
**When to read:** Changing the angle converter's interface or its browser tests.

### docs/modules/CompressPdf.md

**Summary:** Lossless structural QPDF compression, strict independent PDF.js
verification, truthful byte comparison and local lifecycle/privacy.
**When to read:** Changing Compress PDF.

### docs/modules/PdfToImage.md

**Summary:** Selected-page PNG/JPEG export, DPI/quality, atomic viewport preflight,
native image verification and local cancellation/download ownership.
**When to read:** Changing PDF to JPG / PNG.

### docs/modules/ImagesToPdf.md

**Summary:** Atomic ordered JPEG/PNG selection, intrinsic page sizing, direct
worker embedding, independent alpha/content verification and local lifecycle.
**When to read:** Changing Images to PDF.

### docs/modules/MergePdf.md

**Summary:** Atomic ordered PDF selection, existing worker merge operation,
independent verification, local lifecycle/download/privacy and accessibility.
**When to read:** Changing Merge PDF.

### docs/modules/SplitPdf.md

**Summary:** Explicit parsed output groups, existing worker split operation,
ordered verification/downloads, local lifecycle/privacy and accessibility.
**When to read:** Changing Split PDF.

### docs/modules/PdfFile.md

**Summary:** Batch 1 document source validation, frozen limits, bounded PDF
inspection/errors, page selection and pure ordered-file transitions.

### docs/modules/PdfProcessing.md

**Summary:** Batch 1 lazy PDF.js/native worker, short-lived pdf-lib/QPDF workers,
pinned supply chain/assets/notices and independent browser/container acceptance.

### docs/modules/HeicConverter.md

**Summary:** Batch 5 HEIC/HEIF worker-only decoding, bounded inspection,
JPEG/PNG composition, lifecycle, privacy, synthetic MIT fixture identity and separate
production-license release gate. The generated positive fixture is within the frozen decoded-area limit.

## 1. Overview

The latest numbered release is v0.12.0 Animation and Multipage Images, published on 2026-12-30. See [project status](project-status.md#v0120-animation-and-multipage-images) for separate deployment and validation records. The
[Image Converter documentation](modules/ImageConverter.md) covers its formats and limits. The [Workflow and Guide
instructions](modules/TaskGuide.md#workflow-and-guide-instructions-in-v0120)
describe the four operational workflows, PDF pages for slides ZIP limits and
operation-specific finder navigation.
It has 45 tools, eight categories, 13 converters, four operational workflows
and 64 canonical sitemap URLs. The five image-tool upgrades were published on 2026-12-25.
See [project status](project-status.md#v0110-image-conversion-and-photo-preparation).
GitHub Release and deployment records are verified separately. v0.11.1 was published on 2026-12-27. v0.10.0 was
published on 2026-12-21. v0.8.0 was published on 2026-12-14 and v0.7.0
on 2026-12-12. v0.6.1 was published on 2026-12-09 and its
closeout completed on 2026-12-10 with documented limitations; v0.6.0 was
published on 2026-12-05 and v0.5.0 on 2026-12-03. Earlier releases include v0.4.4 (2026-11-28) and
v0.4.3 (2026-10-21); publication and Vercel deployment remain separate records. The v0.4.3 frozen five-batch plan
preserves historical scope. v0.4.4 Site Quality & Search Recovery
records the preceding site-quality milestone. The v0.5.0 source includes the
Developer and Text catalog. The v0.6.0 source adds Timestamp / Date Converter,
Age Calculator and Percentage Calculator, giving 30 tools and 48 sitemap URLs.
The v0.7.0 source adds, in batch order: (B1) Temperature Converter, giving 31 tools,
three converters and 49 sitemap URLs. Batch B2 adds Volume and Area Converters,
giving 33 tools, five converters and 51 sitemap URLs. Batch B3 adds Speed
Converter, giving 34 tools, six converters and 52 sitemap URLs. Batch B4 adds
Data Storage Converter, giving 35 tools, seven converters and 53 sitemap URLs;
which completes the v0.7.0 feature inventory. v0.8.0 adds Pressure, Energy,
Power, Fuel Economy and Angle Converters, giving 40 tools, twelve converters and
58 sitemap URLs.

The historical `v0.4.1` GitHub Release was published 2026-10-11; its annotated tag
points to the release-time `master` commit
`90a718458e6fd2e3e80eb190cd7d55748bd1f6bb`. The subsequent v0.4.3 planning PR #35 merge commit is
`d48e5fcf3d9015db5677d0a7410236a70979db58`; newer documentation commits
may advance `master` without changing the numbered release tag.
The v0.5.0 source contains 27 tools, seven populated categories
and 45 sitemap URLs. The historic pre-redesign inventory had 18 tools and
30 URLs after About and Contact, up from 28 in v0.4.1. The v0.4.1 release
introduced homepage category sections, Calculator keyboard equals, the earlier
appearance system and the converter category migration. The current Home is a
searchable catalog of 45 tools and the current appearance system offers seven
palettes (six with Light/Dark/System plus fixed-dark One Dark). See `CHANGELOG.md`, `project-status.md` and
`ROADMAP.md`. Current category ownership is described in `modules/Category.md`;
homepage membership in `components/HomeClient.md`; and appearance behavior in
`modules/ThemeRegistry.md`, `modules/ThemeRuntime.md` and `modules/ThemeStorage.md`.
See the [current utility contracts](modules/Registry.md#v050-utility-contracts),
[internal worker messages](SCHEMA.md#browser-local-worker-messages) and
[provider eligibility and operating modes](ADVERTISING.md).

Current v0.3.1 Vercel Web Analytics lifecycle references:

- `reports/V0_3_1_VERCEL_WEB_ANALYTICS_IMPLEMENTATION_REPORT.md`: durable
  implementation and test evidence at the exact implementation SHA.
- `reports/V0_3_1_DOCUMENTATION_RECONCILIATION_REPORT.md`: documentation
  reconciliation, frozen-plan completeness matrix and scope audit.
- `reports/V0_3_1_VERCEL_WEB_ANALYTICS_LAUNCH_REPORT.md`: final release
  integration, exact production deployment, live Analytics acceptance,
  existing-observability regression and release identity.
- `project-status.md` and `ROADMAP.md`: current source and version-level plan.
  v0.4.3 was published on 2026-10-21; production deployment status is tracked
  separately. Master includes later maintenance. v0.4.4 is implemented and
  validated as release source. The v0.6.0 source expands the catalog to 30 tools.
  Deployment identity and health require
  their own evidence; historical launch records remain date-scoped.

Current persistent-observability references:

- `OBSERVABILITY.md`: diagnostic/measurement split, bounded error metrics,
  viewport classification, Neon configuration, daily maintenance and privacy.
- `../database/observability/README.md` / `001-schema.sql`: dedicated schema,
  90-day raw retention, indefinite aggregates, transactional SQL and read-only role.
- `../dashboard/README.md`: independent app, seven ranges, sources, UTC bins,
  honest percentile semantics, empty/failure states and isolated visual smoke.
- `../dashboard/DEPLOYMENT.md`: two Vercel projects, one Neon database, exact
  external authentication/secret/domain setup while the public site stays public.
- `TESTING.md` / `CI_CD.md`: root/database/dashboard validation and unique artifacts.

Current integration and deployment authority:

- `ROADMAP.md` owns version-level scope, including historical v0.2.0 and
  explicitly authorized repository extensions. `project-status.md` owns current implementation/deployment/release
  state and the next workflow.
- `DESIGN.md` is the canonical visual authority, including the current
  workspace-first layout, six palettes, Light/Dark/System modes, fixed-dark
  One Dark and scoped material pilot.
- `DEPLOYMENT.md` owns root runtime, safe environment templates and the variable
  matrix. `ADVERTISING.md` owns AdSense code/configuration and external activation
  gates. `OBSERVABILITY.md` owns telemetry/privacy/persistence contracts.
- `API.md` and `SCHEMA.md` describe public route/schema contracts;
  `database/observability/README.md` owns SQL/migration/role details.
- `dashboard/README.md` and `dashboard/DEPLOYMENT.md` own the isolated app and
  its separate Vercel deployment/protection steps.

This documentation system defines the architecture, development standards, and
operational procedures for the Modular Utility Platform. Documentation is
organized by function: architectural contracts, development workflows, testing
standards, and operational guides.

The governance philosophy is explicit and contract-driven. Every module boundary
is defined by a TypeScript interface or a schema document. Changes to code must
be preceded by changes to documentation.

---

## 2. Planning, Architecture & Design Documents

### ROADMAP.md
**Summary:** Canonical version-level planning authority. It owns version goals,
product capability scope, dependencies, constraints, exclusions, acceptance
criteria, unresolved planning decisions, deferred/Version-TBD work, and concise
status. It must not become an implementation-batch log, command transcript,
changed-file inventory, or execution report.
**When to read:** Before planning any version or deciding whether work belongs
in the current release.
**Relations:** Version-specific implementation plans derive from the roadmap but
do not replace or silently rewrite it. The v0.3.1 plan remains frozen historical
planning authority; implementation, reconciliation and launch evidence live in
their respective reports. v0.3.1, v0.4.0 and v0.4.1 remain historical GitHub
Releases; v0.4.2 and v0.4.3 were published on 2026-10-20 and 2026-10-21.
Production activation and deployment state are tracked separately. Completed
v0.4.3 source and later maintenance are on master. v0.4.4 is the implemented and validated
site-quality release source. The v0.5.0 source includes the subsequent catalog expansion.

### UTILITY_UPGRADES.md

**Summary:** Decision inventory for all 45 released tools, with ranked additions,
dated demand distinctions, selected upgrade scope and the complete bidirectional
image-format matrix. Supersedes the narrow PR #87 future review.
**When to read:** When choosing what should be added and checking whether an
existing tool/workflow already solves it.
**Relations:** ROADMAP.md owns version sequence, scope and acceptance;
UTILITY_RESEARCH.md retains broader candidates and source evidence. This is
public product direction, not a private implementation plan.

### UTILITY_RESEARCH.md

**Summary:** Full research for every existing tool: current behavior, ranked
candidate additions, official feature references, country/date-specific demand
ledgers, recommendations, alternatives and qualification limits. Separates
measured new-task demand from parent-task popularity and product inference.
**When to read:** When evaluating an upgrade, challenging its priority or refining
an explicitly provisional recommendation before version planning.
**Relations:** Supplies evidence to UTILITY_UPGRADES.md and ROADMAP.md. Candidate
coverage is broader than selected shipping scope; no runtime qualification or
implementation is implied.

### reports/HISTORY_REWRITE_2026-12-13.md

**Summary:** Records the 2026-12-13 history rewrite, how to read commit hashes quoted
in older records, and the current commit of each release tag.
**When to read:** When a commit hash in a historical record does not match the branch or tag history.
**Relations:** project-status.md and the release records.

### Internal planning records

**Summary:** Version implementation plans and other planning records are private and
are not published in this repository. Public documents may still name them; those
names are historical references, not repository paths.
**Relations:** ROADMAP.md owns public version scope; project-status.md owns current state.

### reports/V0_6_0_CATALOG_ARCHITECTURE_CHECKPOINT.md

**Summary:** [Measured post-catalog checkpoint](reports/V0_6_0_CATALOG_ARCHITECTURE_CHECKPOINT.md)
comparing v0.5.0 with the 30-tool candidate, test-reliability findings, the
B4-R1 build diagnostic, disposition, follow-ups and limitations.
**When to read:** Before catalog growth, bundle-loading changes or build-time investigation.

### reports/ADSENSE_QUALITY_AUDIT_2026-10-26.md

**Summary:** Source-grounded audit of master 59396b224157ad290e768c7f70998a9c947bda42
plus separate public HTTP observations. Distinguishes confirmed title/arithmetic
defects, existing content strengths, source risks and unverified account/traffic
state. Includes official Google references and nine prioritized recommendations.
**When to read:** To understand why v0.4.4 was prioritized and what evidence supports it.
**Relations:** [Audit](reports/ADSENSE_QUALITY_AUDIT_2026-10-26.md),
the v0.4.4 plan and current project status. Earlier dated audits are historical.

### reports/V0_3_0_PDF_DOCUMENT_ESSENTIALS_IMPLEMENTATION_REPORT.md

**Summary:** Complete five-tool v0.3 implementation, exact implementation SHA,
six-batch evidence, runtime ownership, final limits, canonical QPDF identities
and inherited final validation. This is implementation evidence, not a release
report or hosted readiness claim.
**When to read:** Auditing v0.3 completeness or preparing its separate readiness
workflow after documentation reconciliation.

### project-status.md
**Summary:** Tracks actual current implementation, validation state, open
decisions, and exact next action. It does not own future version scope.
**When to read:** To establish the current repository state before planning or
implementation.
**Relations:** Implementation evidence may update roadmap status but must not
erase unrelated future scope.

### architecture.md
**Summary:** Defines the high-level four-layer structure (`app`, `module`,
`component`, `lib`) and the strict dependency rules between them. It details the
tool registry system, the server/client split, and the data flow for tool
rendering.
**When to read:** First read for any new contributor. Essential before creating
new modules or changing layer boundaries.
**Relations:** Enforces the boundaries tested in `TESTING.md`.

### DESIGN.md

**Approved direction (2026-10-28), since carried forward by the integrated sitewide refresh (Home is the 18-tool catalog without featured-task cards; see project-status.md):** [Colorfield homepage adaptation](DESIGN.md#approved-homepage-colorfield-adaptation--2026-10-28) preserves the existing registry-driven catalog, makes its icon/name/description cards visually colorful, removes visitor-facing tool counts, and places the catalog above featured tasks and guides. The original visual proposal remains a dated design record, and the integrated refresh belongs to v0.4.4. The frozen future utility catalog roadmap is unchanged. See [HomeClient component contract](components/HomeClient.md).
**Summary:** The canonical product design and styling contract, including
visual identity, themes, layout, scrolling, accessibility, performance, and
current implementation boundaries. Separates the current implemented shell from the completed, user-approved
Delivery 1 workspace pilot and the deployed Delivery 2 rollout.
**When to read:** Before changing product visual design, styling, interaction
presentation, responsive behavior, or visual accessibility rules.
**Relations:** Works with `architecture.md`, agent guidance, and
`code-generation-guidelines.md`.

### SCHEMA.md
**Summary:** The central source of truth for data contracts. It defines the
exact shape of `ToolDefinition`, analytics events, log records, storage keys,
and API responses.
**When to read:** Whenever you need to consume data across a module boundary or
add a new field to a shared object.
**Relations:** Directly referenced by `API.md` and enforced by `TESTING.md`.

### API.md
**Summary:** Lists the stable public interfaces of the platform. It distinguishes
between what is safe to import (stable contracts) and what is internal
implementation detail.
**When to read:** When building a new feature that needs to interact with core
platform services like the registry, observability, or storage.
**Relations:** Implements the contracts defined in `SCHEMA.md`.

### modules/ImageConverter.md
**Summary:** Local JPEG/PNG/WebP conversion in all six distinct directions,
quality for JPEG/WebP, alpha preservation, white JPEG compositing, exact MIME
verification, lifecycle/privacy and real completed-state scrolling acceptance.
**When to read:** Implementing or validating Image Converter.
**Relations:** Reuses ImageFile.md and ImageSourcePanel.md; registry and E2E owners.

### modules/ImageSourcePanel.md
**Summary:** Presentation-only common source panel proven across independently
passing Resizer, Compressor and Converter. No domain imports or lifecycle ownership.
**When to read:** Editing image source presentation.
**Relations:** All three image tool UIs pass display-ready data and keep lifecycle local.

### modules/ImageCompressor.md
**Summary:** Local JPEG/PNG/WebP compression with actual byte comparison,
JPEG/WebP quality controls, native PNG re-encoding, truthful no-reduction outcomes,
safe telemetry and resource cleanup.
**When to read:** Implementing or validating Image Compressor.
**Relations:** Uses ImageFile.md and the existing registry/browser validation owners.

### modules/ImageFile.md
**Summary:** Narrow source-file primitives proven equivalent by independent
Resizer/Compressor implementations: signatures, metadata, limits, formatting,
basename, native decode and inspection. No shared React framework or encoder.
**When to read:** Changing common source validation or decoding.
**Relations:** Shared by ImageResizer.md, ImageCompressor.md and ImageConverter.md.

### modules/ImageResizer.md
**Summary:** Browser-native JPEG/PNG/WebP resizing, authoritative signatures,
25 MiB and 30 MP limits, original aspect ratio, local state, fixed encoding,
preview/download ownership, privacy and validation evidence.
**When to read:** Before changing or testing Image Resizer.
**Relations:** Implements ImageFileProcessing.md through the existing registry.

### modules/ImageFileProcessing.md
**Summary:** Frozen browser image-file validation, privacy, state, resource-limit,
Blob/download and object-URL lifecycle contracts. No shared production engine is
authorized. Includes production HEIC worker isolation, local actionable errors and separate
production-license release boundaries.
**When to read:** Before implementing or testing any v0.2 image tool.
**Relations:** Uses TESTING.md and the deterministic image-fixture convention;
preserves registry, storage and observability contracts in architecture.md.

---

## 3. Development & Code Governance

### code-generation-guidelines.md
**Summary:** Strict rules for AI agents and developers generating code. It
forbids speculative implementation, enforces singular naming, and requires
my-dev-kit bounded retrieval before broad source reading.
**When to read:** Mandatory for coding agents. Useful for humans to understand
the expected code quality.
**Relations:** Enforces the philosophy in `DESIGN.md`.

### AGENTS.md and CLAUDE.md
**Summary:** Root-level coding-agent guidance. Both documents must stay
semantically aligned with the retrieval-first policy in
`code-generation-guidelines.md` and must not require users to manually paste
repository files that are already available to the coding environment.
**When to read:** At coding-agent session start.
**Relations:** Repository-specific execution guidance subordinate to the
architecture, roadmap, and version plan.

### CI_CD.md
**Summary:** Defines seven required public-application jobs across six primary workflow files (typecheck, lint, test,
build, E2E and Container) plus independent dashboard and observability-database
workflows. It documents `npm run verify` as the first four local checks, with
separate browser/container commands, report discipline, and the prohibition on
suppressing errors.
**When to read:** When setting up a PR or debugging a CI failure.
**Relations:** Enforces the standards defined in `TESTING.md`.

---

## 4. Testing & CI

### TESTING.md
**Summary:** The comprehensive testing strategy. It defines the current Vitest
unit/contract/integration disciplines and implemented Playwright E2E browser
discipline, the requirement for unique test reports, and the rules for SSR
safety and hydration mismatch detection.
**When to read:** Before writing any code. Every new feature must have
accompanying tests as defined here.
**Relations:** The practical enforcement of `SCHEMA.md` and `architecture.md`.

---

## 5. Operational / Debugging Documents

### DEPLOYMENT.md

Authoritative Docker and self-hosted runtime guide: standalone image, optional
local preview, runtime requirements, browser assets, and release boundaries.

### debugging.md
**Summary:** A systematic protocol for isolating root causes. It mandates
reading code before reasoning, classifying failures, and applying the smallest
possible fix.
**When to read:** Immediately when a bug is found or a build fails.
**Relations:** Provides the methodology for resolving issues found by `CI_CD.md`
and `TESTING.md`.

---

## 6. Reading Paths

### For new contributors
1. `architecture.md` - Understand the system structure.
2. `DESIGN.md` - Review the canonical product design and styling contract.
3. `project-status.md` - See what is actually built now.
4. `ROADMAP.md` - Understand the approved product/version direction.
5. `TESTING.md` - Learn how to verify your work.

### For UI and discovery planning
1. `project-status.md` - Establish actual implementation and release state.
2. The internal UI/discovery plan - Review source evidence, proposed pilot,
   research, delivery boundaries and measurement limits.
3. `DESIGN.md` - Separate current layout from the pilot requiring approval.
4. Refresh affected source/contracts through my-dev-kit before implementation;
   approve the visual reference before rollout.

### For planning a version
1. `ROADMAP.md` - Preserve the approved version goal, scope, dependencies,
   exclusions, acceptance, and unresolved decisions.
2. `project-status.md` - Establish current implementation and validation
   state.
3. Refresh repository evidence with my-dev-kit.
4. Resolve the version's open planning decisions.
5. Create and freeze the private version plan (never committed).

### For implementing a planned version
1. Read `ROADMAP.md` and the current version implementation plan.
2. `SCHEMA.md` - Check whether shared data contracts are affected.
3. `API.md` - Identify stable interfaces and extension points.
4. Read affected `docs/components/*.md` and `docs/modules/*.md` contracts.
5. `DESIGN.md` - Review UI rules when
   applicable.
6. `TESTING.md` - Apply the required test layers and validation evidence.

### For debugging a production issue
1. `debugging.md` - Follow the strict isolation protocol.
2. `architecture.md` - Trace the data flow.
3. `API.md` - Verify interface contracts.

### For modifying CI or governance rules
1. `CI_CD.md` - Understand current gates.
2. `TESTING.md` - Ensure new rules don't break test integrity.
3. `code-generation-guidelines.md` - Update if generation rules change.

---

## 8. Component & Module Specification Layer (docs/components/, docs/modules/)

Current v0.4.3 specifications:

- `components/ToolExamplePanel.md` and `components/ContactForm.md`: presentation and form behavior.
- `modules/SiteInformation.md` and `modules/ContactEmail.md`: publisher content and the independent server-only contact contract.
- `public/examples/v0.4.3/README.md`: original asset provenance and measured example procedures.
- `public/examples/v0.4.4/README.md`: v0.4.4 example provenance (including the upstream-licensed HEIC fixture), generator command and reproducibility limits.


**Summary:** A separate implementation/design-contract layer, one file per
component (`docs/components/*.md`, 18 files plus `TimeArithmeticTool.md` added
2026-08-07 = 19) or module/logical-unit (`docs/modules/*.md`, 27 files). Each
file identifies representative/member source files and (where reconciled)
a real contract: exported functions, storage keys, dependencies, and known
implementation/documentation gaps.

**When to read:** Before modifying a specific component or module — check
whether its `.md` file already documents a contract you must preserve.

**Relations:** Complements `architecture.md` (system-level) and `API.md`
(cross-cutting contracts) without duplicating them; this layer is
per-unit detail.

**Status as of 2026-08-07 reconciliation:** all 46 files were produced by an
automated "Milestone 1 / Milestone 12" ingestion pass
(`log/iworkhere-timearith-prepared/`) and, except where noted below, contain
only generation metadata (representative file, member files, inferred role,
merge signals) with **no real contract content** — every unreconciled file
ends with "Manual review and updates are encouraged to add implementation
details." This reconciliation pass added a `## Contract` section with real
exported signatures, storage keys, dependencies, and known implementation gaps
to the files judged most architecturally load-bearing: `Registry.md`,
`Metadata.md`, `Storage.md`, `RecentlyUsed.md`, `Observability.md`, `Seo.md`,
`ThemeRegistry.md`, `ThemeStorage.md`, `ThemeRuntime.md`, plus a newly created
`TimeArithmeticTool.md` (previously undocumented despite being a registered
tool). The remaining ~36 files (all `docs/components/*.md` except
`TimeArithmeticTool.md`, and `docs/modules/{Analytics,Button,ExtractHtmlText,
Input,Layout,NavData,Page,Provider,Route,RustLogProvider,StatusPanel,
ThemeProvider,ThemeToggle,ToolSearch,Type,Types,Util,Logger}.md`) remain thin
generation stubs. This is recorded as an open documentation gap, not silently
fixed — see the Architecture Assimilation Report handoff for the full list.

---

## 9. Layer Inventories (docs/features/)

**Summary:** Four files (`src-app.md`, `src-component.md`, `src-lib.md`,
`src-module.md`) that are raw, auto-generated per-`src/`-subdirectory file
listings from the same ingestion pass, not component specs (their original
titles named an arbitrary member file, e.g. "Component: HomeClient" for the
whole `src/app` group — corrected 2026-08-07 to accurate layer-inventory
titles).

**When to read:** As a cross-check of file membership per layer, or to spot
files not yet covered by an individual component/module doc. Not for
authoritative responsibility descriptions — use `architecture.md` for that.

**Relations:** Subordinate to `architecture.md`; describes file locations
grouped by classifier heuristics rather than directory structure.

---

## 10. Generated Reports

### EXISTING_PROJECT_INVENTORY_REPORT.md
**Summary:** Machine-generated inventory (Milestone 1 v1, generated
2026-04-01) of every source file, its inferred unit/role, and merged logical
units. This is the report that originally proposed the `docs/components/`,
`docs/modules/`, and `docs/features/` doc targets listed above.
**When to read:** To understand how the component/module doc set was derived,
or to see the classifier's raw file-role output.
**Relations:** Upstream of every file in section 8 and section 9.
**Do not hand-edit:** regenerate via the ingestion tool rather than editing by
hand; treat as a point-in-time snapshot (2026-04-01), not a live index.

---

### THIRD_PARTY_NOTICES.md and license copies

**Authority:** Factual third-party dependency notices, not legal release approval.
Production license copies are under public/licenses; the synthetic MIT fixture
license and provenance are under test/fixtures/images.

### Historical reports and inventories

EXISTING_PROJECT_INVENTORY_REPORT.md and ignored batch/validation reports are
historical snapshots. Their old counts do not override project-status.md,
TESTING.md, current module contracts or final Batch 6 evidence. The absent v0.2
version plan remains historical process debt; no retrospective plan was authored.

## 11. Gaps & Observations

- **Overlap:** `API.md` and `SCHEMA.md` both define contracts, but `SCHEMA.md`
  focuses on data shapes while `API.md` focuses on function signatures and
  module boundaries. This separation is clean but requires checking both.
- **Overlap:** `TESTING.md` and `CI_CD.md` both discuss test reporting, but
  `CI_CD.md` focuses on the pipeline mechanics while `TESTING.md` focuses on
  test content.
- **Completeness:** Architecture, design, testing, and operations are well
  covered at the system level. The per-unit `docs/components/` and
  `docs/modules/` layer is largely unreconciled generation stubs (see section
  8) — a known, tracked gap rather than a completeness claim.
- **Naming:** Consistent use of singular naming is enforced in
  `code-generation-guidelines.md` and visible in the file structure.
- **Browser validation:** `TESTING.md` documents the implemented production
  desktop/mobile Chromium gate and current image-tool browser proofs. Hosted
  E2E passed on the exact v0.4.0 implementation candidate; release pull
  requests independently validate their release-content commits.
- **Theme token detail remains implementation-owned:** `DESIGN.md` records the
  cross-theme contract; exact per-theme token values remain defined in
  `src/style/theme.css`.

## Production integration contracts

- [OBSERVABILITY](OBSERVABILITY.md): safe telemetry, explicit activation, provider boundaries, Web Vitals, client error/navigation instrumentation and structured runtime logs.
- [ADVERTISING](ADVERTISING.md): frozen AdSense identities, conditional responsive slots, verification, CLS reservation, default network-safe tests and external CMP/readiness gate.

## Delivery 2 guide and crawl evidence

- [Guide contract](modules/Guide.md): server-consumed guide content for image, document and v0.4 tools, and related-ID ownership.
- [Delivery 2 implementation report](reports/UI_DISCOVERY_DELIVERY_2_IMPLEMENTATION_REPORT.md): bounded image rollout, crawl foundation, validation and limitations (created by this delivery).
- [Delivery 2 launch report](reports/UI_DISCOVERY_DELIVERY_2_LAUNCH_REPORT.md): merge, exact-SHA CI, production technical checks, webmaster action status, and measurement follow-up.

## v0.4.0 Batch 1 specifications

- [Category contract](modules/Category.md): canonical category-definition owner, order, titles/descriptions and validation.
- [JsonFormat contract](modules/JsonFormat.md): strict, token-preserving, iterative JSON scanner/emitter and error contract.
- [JsonFormatterTool](components/JsonFormatterTool.md): JSON Formatter / Validator UI, interaction and privacy contract.
- [v0.4.0 Batch 1 implementation report](reports/V0_4_BATCH_1_IMPLEMENTATION_REPORT.md): Batch 1 evidence (created at batch completion).

## v0.4.0 Batch 2 specifications

- [TextMetric contract](modules/TextMetric.md): pure four-metric counting rules, `Intl.Segmenter` handling and the 1 MiB limit.
- [WordCharacterCounterTool](components/WordCharacterCounterTool.md): Word / Character Counter UI, behavior, telemetry and privacy contract.
- [v0.4.0 Batch 2 implementation report](reports/V0_4_BATCH_2_IMPLEMENTATION_REPORT.md): Batch 2 evidence (created at batch completion).

## v0.4.0 Batch 3 specifications

- [QrCode contract](modules/QrCode.md): pure payload limit, fixed ECC M encoder options, quiet-zone and 512×512 raster rules, and the independent-proof boundary.
- [QrCodeGeneratorTool](components/QrCodeGeneratorTool.md): QR Code Generator UI, PNG/object-URL lifecycle, stale-result safety, telemetry and privacy contract.
- [v0.4.0 Batch 3 implementation report](reports/V0_4_BATCH_3_IMPLEMENTATION_REPORT.md): Batch 3 evidence (created at batch completion).
- [v0.4.0 related-tool label correction report](reports/V0_4_RELATED_TOOL_LABEL_CORRECTION_REPORT.md): completeness-audit correction making the related-tools heading reflect the related tools' categories.
- [v0.4.0 implementation-completeness and reconciliation report](reports/V0_4_IMPLEMENTATION_COMPLETENESS_RECONCILIATION_REPORT.md): final audit of the assembled v0.4 candidate against the frozen plan and the documentation reconciliation (implementation complete and documentation reconciled; pre-release readiness was completed in a later run).
- [v0.4.0 pre-release readiness correction report](reports/V0_4_PRE_RELEASE_READINESS_CORRECTION_REPORT.md): fixes for the first readiness run (QR encoder bundle isolation, `dev:check` stale paths, deployed-state wording) and the QR preview-latency finding.

Historical v0.4.4 Batch 5 specifications:

- `modules/TaskGuide.md`: the four authored task guides, their queries and editorial rules.
- `components/TaskGuidePage.md`: the presentation-only guide detail component and its props.
- `reports/V0_4_4_SITE_QUALITY_IMPLEMENTATION_REPORT.md`: v0.4.4 Batch 6 whole-site acceptance report: boundary evidence, mode-specific gates, container diagnosis and remaining release gates (not release readiness).


# iworkhere.space

Browser tools for files, images, text, calculations and conversions.
See [Getting Started](#getting-started) to run the application locally.

The latest numbered release is **[v0.12.0 — Animation and Multipage Images](https://github.com/dailephd/iworkhere.space/releases/tag/v0.12.0)**, published on 2026-12-30. See [project status](docs/project-status.md#v0120-animation-and-multipage-images) for separate validation and production deployment records.

[v0.12.0 — Animation and Multipage Images](docs/ROADMAP.md#version-0120--animation-and-multipage-images) extends Image Converter with GIF editing and extraction, qualified APNG and animated WebP interchange, TIFF page operations and MP4 clip-to-GIF. See the [Image Converter format limits](docs/modules/ImageConverter.md).

The same update adds worked examples and output checks to all four workflows.
PDF pages for slides can save verified PNG or JPEG images together in a ZIP. The
Guide finder starts with eight categories and recommends tools by the
operation you want to perform. Its recommendations and browse sections share the
same practical instructions. File processing stays in the browser. See the
[Workflow and Guide instructions](docs/modules/TaskGuide.md#workflow-and-guide-instructions-in-v0120).

The next planned release is [v0.13.0 — Molecular Biology and Sequence Essentials](docs/ROADMAP.md#version-0130--molecular-biology-and-sequence-essentials), introducing seven scientific utilities. The remaining general-purpose upgrade milestones follow in v0.14.0–v0.20.0.

[GitHub Release v0.11.1](https://github.com/dailephd/iworkhere.space/releases/tag/v0.11.1), published on 2026-12-27, improves catalog discovery, application guidance and release-source integrity.

[GitHub Release v0.11.0](https://github.com/dailephd/iworkhere.space/releases/tag/v0.11.0) was published on 2026-12-25. It expands Image Converter, Image Resizer, Image Compressor, HEIC Converter
and Background Remover with additional formats, sizing and compression controls,
verified batch downloads and editable cutouts. Processing stays in the browser.
The catalog has 45 tools across eight categories, including 13 converters, with four
operational workflows, 64 canonical sitemap URLs and 27 advertising-ineligible
tools. See [project status](docs/project-status.md#v0110-image-conversion-and-photo-preparation)
and the [third-party notices](THIRD_PARTY_NOTICES.md).

Version 0.10.0 adds privacy-preserving traffic classification and versioned usage measurements. Dashboard and Reporting use the same aggregate definitions. The four workflows remain available, and AdSense stays disabled. It was [published](https://github.com/dailephd/iworkhere.space/releases/tag/v0.10.0) on 2026-12-21. See [observability](docs/OBSERVABILITY.md) and [advertising](docs/ADVERTISING.md).

v0.8.0 adds five converters to the Converters category:

- **Pressure Converter**: Pa, kPa, MPa, bar, mbar, standard atmospheres, psi and
  Torr, as nonnegative absolute pressure (no gauge conversion or mmHg).
- **Energy Converter**: J, kJ, MJ, Wh, kWh, thermochemical calories and
  kilocalories and International Table BTU; positive, negative or zero.
- **Power Converter**: W, kW, MW, and mechanical and metric horsepower as two
  distinct units; positive, negative or zero.
- **Fuel Economy Converter**: US mpg, Imperial mpg, km/L and L/100 km for values
  greater than zero; efficiency and consumption convert reciprocally.
- **Angle Converter**: degrees, radians, gradians, turns, arcminutes and
  arcseconds; signed and never wrapped to one revolution.

The five use exact rational arithmetic. A result whose decimal expansion ends
within the display limit is shown exactly; a result that does not end is rounded
to 18 significant digits and marked. Nonzero angle conversions between radians
and other units depend on pi, are computed from a certified rational enclosure of
it and are labelled approximate. None of this is a statement about the accuracy
of a measurement. Input is processed in the browser, is not stored, placed in the
page address or sent to analytics, and the five tools are excluded from
advertising. They are not precached: a converter works offline after its page
has been loaded online under the current deployment.

v0.7.0 adds five converters to the Converters category:

- **Temperature Converter**: Celsius, Fahrenheit and kelvin absolute
  temperatures, refusing values below absolute zero.
- **Volume Converter**: metric units plus distinct US liquid and Imperial fluid
  ounces, pints, quarts and gallons.
- **Area Converter**: metric units, hectares, square inches, feet and yards,
  international acres and square miles.
- **Speed Converter**: m/s, km/h, mph, ft/s and knots.
- **Data Storage Converter**: bits, bytes, decimal kB to PB and binary KiB to
  PiB, with exact terminating decimal results.

All five use exact rational arithmetic on the entered decimal and the defining
unit ratios. This is mathematical exactness, not a statement about the accuracy
of a measurement; a result that does not terminate is rounded to 18 significant
digits and marked as rounded. Input is processed in the browser, is not stored,
placed in the page address or sent to analytics, and the five tools are excluded
from advertising. Each converter's code loads only on its own page, and a page
that has been loaded once can be used offline.

Source version, numbered GitHub Release, Vercel Production deployment and
runtime acceptance are separate records. See
[project status](docs/project-status.md), [the changelog](CHANGELOG.md) and the
[releases page](https://github.com/dailephd/iworkhere.space/releases).

v0.6.0 adds three browser-local tools:

- **Timestamp / Date Converter** converts Unix seconds or milliseconds to UTC
  and browser-local time, and converts a Gregorian date, time and explicit UTC
  offset back to a timestamp. Named time zones and leap seconds are not
  supported.
- **Age Calculator** gives calendar age, completed periods and the next
  birthday between two Gregorian dates. It is not a legal-age decision.
- **Percentage Calculator** performs five percentage calculations with bounded
  exact decimal arithmetic, rounded once to at most 12 decimal places.

None of the three stores input, puts it in the page address or sends it to
analytics, and all three are excluded from advertising. Percentage Calculator
operands request the text keyboard so that negative values can be typed; the
keys shown on physical iPhone and Android devices have not been verified.
v0.6.0 also keeps long Time Arithmetic results inside the result panel.

GitHub Release and deployment records are verified separately from the source
version.

## Published v0.6.1 release

v0.6.1 was published and initially deployed to Vercel Production on 2026-12-09.
That maintenance version contains 30 utilities and covers correctness, security,
reliability and deployment safeguards. Its 2026-12-10 closeout is complete with
documented evidence limitations and owner deferrals. See the
[numbered release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.6.1).

## Published v0.5.0 release

The published v0.5.0 source contains 27 utilities across seven categories,
four browser-local workflows and a Guide finder. It added nine Developer and
Text utilities, including bidirectional Markdown / HTML and Text / HTML
conversion. See the
[utility contracts](docs/modules/Registry.md#v050-utility-contracts)
for supported inputs and limits. The numbered
[v0.5.0 GitHub Release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.5.0)
was published on 2026-12-03.

## Published v0.4.4 and earlier releases

The v0.4.4 application release contains 18 registered utilities
across seven populated categories, nine verified worked file examples, a
searchable Home, Discover navigation, category guidance, a Guide finder and four browser-local workflows,
publisher About and Contact pages, privacy improvements, and 36 canonical
public routes. The header is fixed and the footer is ordinary document-flow
content with its conditional Report Issues action. Contact uses the direct
Resend integration
with a sender and recipient configured externally; Production delivery was
verified on 2026-10-21. The v0.4.2 issue-reporting entry remains conditional on
`NEXT_PUBLIC_SUPPORT_ENABLED=true`; Report Issues and advertising remain
default-off. Source integration, GitHub Release publication, and Vercel
Production deployment are distinct release records. Production deploys from
`master`.
The earlier v0.4.1 release introduced a homepage that grouped tools by
category. The current application retains those utilities and Calculator accepts
keyboard `=`; the existing appearance system includes six named palettes with
Light, Dark and System modes plus fixed-dark One Dark; and Converters owns
Length and Weight while QR Code Generator belongs to Developer. The historical
v0.4.0 release added the canonical `developer` category, JSON Formatter /
Validator, Word / Character Counter, and QR Code Generator. JSON formatting
and counter input remain browser-local; QR generation and PNG download are
browser-local. The private dashboard and authenticated Reporting MCP service are separate applications at version `0.1.0` each. The public Vercel project continuously deploys `master`;
deployed application source and numbered GitHub releases are distinct. The
historical `v0.4.1` release tag points to `master` commit
`90a718458e6fd2e3e80eb190cd7d55748bd1f6bb` (PR #32). Vercel Web Analytics
measures automatic page views only in
public Production with URL query/hash redaction; application observability is
separate and no Vercel custom events are sent. See [deployment documentation](docs/DEPLOYMENT.md)
and [the changelog](CHANGELOG.md).

## v0.4.4 — Site Quality & Search Recovery

Version 0.4.4 combines browser title and metadata fixes, calculator, converter
and time arithmetic corrections, preview advertising safeguards, network-first
service-worker navigation and nine verified file examples. It adds searchable
Home and Guide discovery, four browser-local workflows, legacy guide redirects
and sitewide appearance and accessibility improvements. The tool page frame
owns tool-open telemetry and avoids duplicate events on query changes.

Authenticated aggregate Reporting MCP and durable operational health evidence
use separate operational boundaries. The production collector is restricted to master, and the documented health state is `INSUFFICIENT_EVIDENCE`. The
public and dashboard applications use Next.js 16.4.6. See the
[changelog](CHANGELOG.md) for the cumulative scope and the
[October implementation report](docs/reports/V0_4_4_SITE_QUALITY_IMPLEMENTATION_REPORT.md)
for the initial checkpoint.

## Sitewide redesign and current catalog

The separately validated A3 appearance test patch remains unintegrated.
The redesign entered `master` through PR #51 at `f8407b8`, the baseline for
this milestone. The redesign baseline contained 18 individual tools. The current
catalog extends the same navigation:

- Home (`/`) is the searchable catalog of the 45 individual tools in eight
  categories; it has no task, guide or workflow cards. `/discover` is the
  single-list search page, and each category has a page under `/category/<id>`.
- `/workflows` and four detail pages (`prepare-image-for-upload`,
  `heic-photos-to-pdf`, `assemble-pdf-packet`, `pdf-pages-for-slides`) are
  working, browser-local workflows with one Process action each, run through
  one typed dispatcher in `src/module/workflow/`. Files are not uploaded.
- `/guide` is an interactive finder (a fixed decision graph in
  `src/module/content/toolFinder.ts`) that recommends a tool or a workflow. The
  four former `/guide/<slug>` URLs permanently redirect (HTTP 308) to the
  matching workflow; any other `/guide/<slug>` is a 404.
- The sitemap lists 64 canonical URLs (Home, Discover, About, Contact,
  Privacy, `/guide`, `/workflows`, 4 workflow pages, 45 tools, 8 categories).
  v0.8.0 had 40 tools and 58 URLs; v0.7.0 had 35 tools and 53 URLs.
- Seven palettes (Original, Mineral, Oxblood, Signal, Cobalt, Amber, One Dark)
  resolve to 13 appearances: six palettes in light and dark, plus fixed-dark
  One Dark; System follows the operating system. Themes may differ in color,
  typography, material and decoration, but not in content, DOM semantics or
  control reachability. See [the design contract](docs/DESIGN.md).

See [project status](docs/project-status.md#production-and-publication-checkpoint--2026-11-18)
for the dated Production baseline. The numbered release and the commit deployed
to Production are verified through their separate records. The protected dashboard and
[authenticated MCP reporting service](reporting/README.md) run separately.

## Getting Started

```bash
npm ci
npm run dev
```

## Development Commands

```bash
npm run dev              # Check the environment, then start local Next.js
npm run dev:web           # Start raw Next.js dev server
npm run dev:check         # Validate Node 24 and repository prerequisites
npm run dev:docker        # Optional production-style Docker preview
npm run dev:docker:down   # Stop the optional Docker preview
npm run build             # Production build
npm run lint              # ESLint
npm run typecheck         # TypeScript type checking
npm run test              # Vitest tests
npm run verify            # Aggregate local validation with shared reports
npm run support:migrate   # Apply database/support migrations (operator credential required)
npm run test:support-db   # Support database tests (disposable PostgreSQL)
npm run test:support-e2e  # Support-enabled browser journey (disposable PostgreSQL, provider doubles)
```

`npm run dev` checks the local development environment and starts the normal
host Next.js dev server on port 3000. Docker remains optional; `npm run dev`
does not start or check Docker.

`npm run verify` runs typecheck, lint, test, and build in order. It generates
one unique `RUN_ID`, stops on the first failure, and captures each executed
command's stdout and stderr under `test-report/<RUN_ID>/command/`. The test
step receives `VITEST_RUN_ID`, so its JSON and JUnit reports use the same run
directory.

## CI

Persistent technical measurements optionally use Neon through `/api/metric`.
`/api/log` remains the compatible diagnostic path. The independently deployable
private dashboard lives in [dashboard/](dashboard/README.md); it must use a
read-only role and external Vercel Authentication → All Deployments on its own
project only. The public site remains public. See [database schema/maintenance](database/observability/README.md)
and [exact later deployment setup](dashboard/DEPLOYMENT.md). Run
`npm run observability:migrate` only with an explicitly configured development
or operator database; migrations never run on startup. Local SQL validation is
`npm run test:observability-db` with disposable Docker Postgres 17. Dashboard
CI/verify is independent and requires no production secret. Production services and deployment settings are configured separately; see [deployment documentation](docs/DEPLOYMENT.md) for their requirements.

The six public-app validation workflows define ten job definitions before
matrix expansion:

- `typecheck.yaml` — `npm run typecheck`
- `lint.yaml` — `npm run lint`
- `test.yaml` — `npm run test`
- `build.yaml` — `npm run build`
- `e2e.yaml` — ordinary E2E and telemetry, the support-only lane, a four-lane provider matrix (AdSense, preview, support-providers and discovery-enabled), and service-worker transition coverage
- `e2e-support-database` in `e2e.yaml` runs both native support database and submission checks with disposable PostgreSQL.
- `container.yaml` — `npm run test:container` (Docker production runtime and browser gate)

Separate dashboard, observability database and reporting workflows add four
job definitions, yielding fourteen definitions and seventeen expanded application
jobs across nine validation workflows. CodeQL is a separate required
master protection check. The operational collector is separate. See [CI/CD](docs/CI_CD.md).

All nine validation workflows run on pull requests and pushes to `main`, `master`, and
`validation/**`. The validation namespace is reserved for immutable exact-SHA
pre-release checks; see [CI/CD](docs/CI_CD.md).

`npm run verify` runs typecheck, lint, test and build; E2E remains separate.
`npm run test:container` reuses the browser suite against a built Docker image.
Neither E2E nor Container is part of `npm run verify`. Historical v0.2.0
readiness passed at the implementation SHA recorded in [CI/CD](docs/CI_CD.md).
v0.3.0 local implementation validation is recorded in its
[implementation report](docs/reports/V0_3_0_PDF_DOCUMENT_ESSENTIALS_IMPLEMENTATION_REPORT.md).

All required validation jobs must pass for a pull request. The local aggregate
command does not replace them.

Docker is optional for local development. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
for the production-style preview, readiness helper, and container validation commands.

## Architecture

The application preserves four layers:

- `src/app` — routes and page composition
- `src/module` — domain and platform modules
- `src/component` — reusable UI components
- `src/lib` — generic helpers

Tool definitions are registered through the canonical tool registry. Browser
persistence uses the existing storage abstraction, and analytics/logging use
their existing provider abstractions.

## Testing Reports

Each Vitest run writes JSON and JUnit output under a unique
`test-report/<RUN_ID>/` directory. The `test-report/` directory is gitignored.

## Documentation

- [v0.6.0 catalog architecture checkpoint](docs/reports/V0_6_0_CATALOG_ARCHITECTURE_CHECKPOINT.md) — measured before/after results and follow-ups
- `docs/ROADMAP.md` — canonical version-level goals, scope, dependencies,
  exclusions, acceptance, and deferred work
- [Scientific utility plan and methodology references](docs/BIOINFORMATICS.md) — planned v0.13.0 and v0.21.0–v0.24.0 tools, licensing and privacy requirements
- `docs/project-status.md` — actual current implementation and exact next action
- `docs/doc_index.md` — documentation ownership and planning/implementation
  reading paths
- `docs/architecture.md` — architectural boundaries
- `docs/CI_CD.md` — continuous-integration gates
- `docs/TESTING.md` — testing strategy
- `docs/DEPLOYMENT.md` — Vercel/runtime contracts and environment variable matrix
- `docs/ADVERTISING.md` and `docs/OBSERVABILITY.md` — opt-in integrations and privacy
- `dashboard/README.md` — independent dashboard application
- `dashboard/DEPLOYMENT.md` — external dashboard protection/deployment steps

When an implementation version begins, its concrete batch/validation plan is
prepared privately after current repository inspection and fresh my-dev-kit
retrieval. Implementation plans are internal records and are not published in
this repository.

## Production telemetry and advertising

Application observability and advertising have separate explicit build-time
activation gates; Vercel Web Analytics is independently enabled in public
Production. See [observability](docs/OBSERVABILITY.md) and [advertising](docs/ADVERTISING.md) for explicit build-time flags, privacy contracts and activation gates. Verification meta and /ads.txt are available without enabling ads. Repository validation does not prove AdSense account readiness, CMP configuration, real serving or revenue.

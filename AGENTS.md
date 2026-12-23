# AGENTS.md

This file provides repository-specific guidance to coding agents working with code in this repository.

## Mandatory repository structure manifest

Before planning, retrieving source for, editing, testing, or moving any repository file,
read this file AND the root `manifest.txt` AND the other tracked agent entrypoint
(`AGENTS.md` or `CLAUDE.md`) together. The actual tracked names use `.md`,
not `agents.txt` or `claude.txt`. If supplementary local `.txt` agent
instructions exist, read those too without treating them as a replacement for
the tracked contracts.

Use `manifest.txt` to select the existing directory owner and avoid scattering
new code, tests, reports, worktrees, scripts or generated artifacts. Current
Git/source and the relevant architecture/specification documents govern
implementation facts; the manifest is an evidence-backed directory map, not
permission to restructure the project. If a proposed new directory or file
location conflicts with the manifest, stop and obtain a planner-owned ownership
decision before editing. Every authorized directory creation, move or removal
must update the manifest in the same change. Do not run large cleanup, remove
tracked files or merge distinct source roots just because they look similar.

**Mandatory pre-write gate:** BEFORE generating or writing any application code,
test, script, configuration or new directory, confirm in the task record that
`manifest.txt` was read at the current branch/ref; name the verified existing
directory/behavior owner and affected paths; retrieve the relevant current
source/contract/closest test with my-dev-kit; and confirm the planned paths obey
the naming rules below. If `manifest.txt` is absent on the target branch
(e.g., governance changes are still in an open PR), retrieve its exact proposed
revision read-only and explicitly note that it is not yet merged authority.
Never silently bypass the gate because a prior agent or chat read the manifest.

## File and directory naming conventions (mandatory)

Follow the established **singular-name preference** for every newly created
identifier, folder and file where the framework does not require another name.
Prefer one descriptive, narrowly owned unit over new plural catch-all folders
(e.g., choose an existing `src/module/tool/developer/` owner instead of
inventing `src/modules/`, `src/tools/` or `src/helpers/`). Never rename a
pre-existing directory just to make it singular; existing `docs/`, `scripts/`,
`test/fixtures/`, `.github/workflows/` and other fixed paths stay as they are.
The names of established packages, APIs and external contracts are not changed
by this policy.

- **Directories:** Use the existing directory hierarchy and its naming form
  first. For a genuinely approved new non-framework folder, choose a concise,
  descriptive singular noun in lowercase; use `kebab-case` only when a
  multiword folder is necessary and no local convention overrides it.
- **React components and component files:** `PascalCase`, with the
  `.tsx` extension (e.g., `JsonFormatterTool.tsx`,
  `ToolClientFrame.tsx`). Named React components/types/interfaces follow
  `PascalCase`. Keep operation-specific UI under the established
  `src/module/tool/<category>/` folder, not in an invented common tool folder.
- **Plain TypeScript modules and functions:** `camelCase` source filenames,
  functions and variables (e.g., `jsonFormat.ts`, `textMetric.ts`,
  `getToolBySlug`). Preserve explicitly established API/export names such as
  `tool_definition_list`; do not rename existing names to enforce aesthetics.
- **Tests:** Use the exact related source stem with `.test.ts` or
  `.test.tsx` next to the relevant source. Browser specifications follow the
  existing `test/e2e/<kebab-case-tool-slug>.spec.ts` pattern. Do not create a
  parallel `tests/` root or move existing fixture/test owners.
- **Browser-only and worker modules:** Follow the owning subsystem's existing
  suffixes, such as `.client.ts`, `.server.ts`, and `.worker.ts`, only
  when the runtime boundary really requires them; preserve the existing
  casing/stem pattern.
- **Tool ids, slugs and URLs:** Use lowercase `kebab-case` for user-facing
  tool ids/slugs and `/tool/<slug>` URLs (e.g., `json-formatter`).
  Next.js reserved route filenames and dynamic segment folders
  (`page.tsx`, `layout.tsx`, `route.ts`, `[slug]`, `[category]`)
  must retain their framework-defined spellings.
- **Documentation and scripts:** Follow the existing owner's convention:
  `docs/modules/JsonFormat.md`, `docs/components/JsonFormatterTool.md`,
  `docs/plans/vX.Y.Z-implementation-plan.md`, `script/verify.ts` and
  `scripts/Start-Dev.ps1` are distinct established patterns. Do not force
  one casing rule onto all file types.
- **No duplicate or speculative name:** Before creating any file or folder,
  search for a current equivalent and inspect the closest precedent. Do not
  append `New`, `V2`, `Manager`, `Service`, `Utils`, `Helpers`, or a
  version directory without a proven requirement and planner authorization.

The manifest decides **where** a change belongs; existing source and specs
decide **what** it is named and how it integrates. If an established local
pattern differs from an example above, preserve that pattern and document the
reason. A new directory requires explicit approval and a matching
`manifest.txt` update in the same change.

## Build & Development Commands

npm run dev          # Start dev server (localhost:3000)
npm run build        # Production build (script/build.ts: creates the build's offline generation)
npm run lint         # ESLint
npm run typecheck    # TypeScript type checking (tsc --noEmit)
npm run test         # Unit tests (vitest run)
npm run verify       # Aggregate local validation with shared reports
npm run test:container # Optional Docker production-runtime gate

Public app CI has six core gates: typecheck, lint, test, build, E2E, and Container.
`npm run verify` runs the first four; `npm run test:e2e` and `npm run test:container`
are separate. Docker is optional for normal development. Active CI uses Node 24;
production Docker packaging uses Next standalone output. Do not bypass the
container gate for deployment-runtime changes. Normal development uses
`npm run dev`; Docker preview is opt-in through `npm run dev:docker`.
Nine validation workflows define 17 application jobs on pull requests
and pushes to `main`, `master`, and `validation/**`. Active master ruleset
29116025 also requires CodeQL. See
`docs/CI_CD.md` for the current check policy. The public app runs typecheck, lint,
unit tests, build, container acceptance, and browser and telemetry validation.
E2E also runs independent support navigation, a provider and preview lane matrix,
deployment transitions, and disposable PostgreSQL support database and submission
jobs. Dashboard verification, observability database
acceptance, Reporting verification and runtime, and Reporting permissions
complete the roster. The operational-health collector is a separate master-only
production workflow. The validation namespace is for immutable exact-SHA checks.

## Mandatory Repository Retrieval Rule (No Guessing)

Before generating or modifying code that depends on existing repository files:

1. Use my-dev-kit against the current repository state to identify the existing
   behavior owner, extension point, relevant contracts, and closest tests.
2. Retrieve bounded context first: search -> lookup -> slice when relationships
   matter -> source -> continuation or local dependency expansion when needed.
3. Read a complete source or test file only when bounded retrieval cannot supply
   the required context, and record why the fallback was necessary.
4. If ownership, contracts, or the requested behavior remain materially
   ambiguous after bounded retrieval, stop and report the exact unresolved
   question instead of guessing.

Forbidden:
- Do NOT guess imports, export names, or type shapes.
- Do NOT assume ownership from file names or paths alone.
- Do NOT broadly dump the repository for orientation.
- Do NOT ask the user to paste repository files that are already available to
  the coding environment.
- Do NOT write placeholder or "most likely" implementations.
- Do NOT create a parallel subsystem when an existing owner can be extended.

## Development workspace retention

Apply the project-specific [storage lifecycle](docs/ROADMAP.md#planned-operational-maintenance--development-storage-lifecycle).
There is no fixed project-size ceiling, and size alone never blocks work.
Measure logical bytes, allocated storage and volume free space to manage
resources. Cleanup is mandatory regardless of free disk space: perform
targeted cleanup at the end of each completed batch and a comprehensive
resource closeout after each version.

Preserve user-owned state, immutable final-verifier dependencies, unique
source/evidence and rollback material. Retire qualified disposable workspaces
and reproducible historical bulk under the authorized closeout contract;
do not retain complete historical executable environments by default. Preserve
original historical manifests and explicit retirement records. Never delete
active resources, rerun a verifier merely for cleanup, treat Git-ignored files
as automatically disposable, or purge a shared cache broadly (including
through side effects such as npm `--logs-max=0`). These are
planning/retention instructions, not implemented automation or permission for
unbounded deletion. Before every destructive step, verify path containment,
ownership and the absence of active consumers, write the retirement intent to
the receipt and confirm it persisted; verify a lossless archive independently
before removing its original files. Shared workflow changes require separate authorization.

## Internal planning documents

Implementation plans and other internal planning records are private. Never
commit them to this public repository, and never quote their private detail in
tracked documentation, commit messages, issues or pull requests.

- Write every implementation plan, present and future, only under
  `.my-dev-kit-workflow/internal/plans/` (ignored, local only).
- Never add `.my-dev-kit-workflow/internal/` or
  `.my-dev-kit-workflow/history-sanitization/` to Git, even with `--force`.
- `docs/plans/` and `doc/plans/` must not exist in any tracked tree or commit.
- `script/internalPlanGuard.ts` enforces this; never bypass or weaken it.
- Do not merge, rebase onto or cherry-pick from history that predates the
  removal of `docs/plans/`; recreate the change on current history instead.

## Design Philosophy

Clarity over cleverness. Code should look like it was written by a careful senior engineer.

- Explicit over implicit
- Boring over clever
- Readability over brevity
- Composition over abstraction
- Separation of concerns at all costs
- Straight-line logic, no deep nesting, minimal indirection
- No over-generalization, abstract factories, meta-programming, or auto-discovery
- No eval, no dynamic execution
- Assume mobile plus slow network; avoid large dependencies

## Architecture

Next.js 16 App Router with React 19, TypeScript 5, Tailwind CSS v4.

The app is a collection of client-side utility tools organized as a PWA with offline support.

### Path alias

@/* maps to src/* as configured in tsconfig.json.

### Layer responsibilities

Layer: app
Path: src/app
Role: Routing, layouts, pages
Rules: Composition only. No business logic. No tool logic. Server Components by default.

Layer: module
Path: src/module
Role: Domain logic, tools, registries, analytics
Rules: Tool implementations live here. Analytics abstraction lives here. UI allowed only inside tool components. No routing logic.

Layer: component
Path: src/component
Role: Reusable UI
Rules: No knowledge of tools, slugs, or routing. No side effects unless explicitly client-only.

Layer: lib
Path: src/lib
Role: Generic helpers
Rules: No React components. No imports from module layer.

Server vs Client rule:
Pages under app are Server Components. Tool UI components are Client Components. Do not mark layouts or pages as use client.

Forbidden patterns:
- Tool logic inside app
- Implicit magic or reflection-based wiring
- Dynamic imports without explicit intent
- Tight coupling between components and tools
- Business logic in UI components
- Direct analytics SDK usage in tools
- lib importing from module

### Design constraints

- Next.js App Router
- Registry-driven tool discovery
- Server pages plus client tool UI split
- Explicit imports only
- Analytics through abstraction layer only
- Persistence through storage abstraction only

### Tool system

Tools are the core domain concept. registry.ts owns metadata only; componentRegistry.client.tsx owns explicit lazy component bindings.

Adding a new tool:
1. Create the component and pure domain logic under the planner-authorized module path, implementing ToolComponentProp.
2. Append metadata to registry.ts and a literal lazy binding to componentRegistry.client.tsx; preserve loading-boundary checks.
3. Complete category guidance, usage guide, finder, icon, generated reporting identity and independent acceptance inventories. The existing /tool/[slug] route and listings derive from the registry.
4. Follow the frozen version plan for complete tests and runtime acceptance.

v0.7.0: the authorized converter-family arithmetic and controlled presentation boundary are specified in the internal v0.7.0 implementation plan. No universal unit framework or migration of everyday/ is authorized.

Tool component interface:

interface ToolComponentProp {
toolId: ToolId;
query?: Record<string, string>;
setQuery?: (next: Record<string, string>) => void;
}

Tool categories:
document, image, text, math, time, converter, developer

Tool capabilities:
client-only, offline, requires-network

Tool components must be self-contained and must not depend on routing.

### Registry-first policy

- src/module/tool/registry.ts is the single source of truth for all tool data
- src/module/tool/metadata.ts provides higher-level queries over the registry
- Never duplicate tool data outside the registry
- New metadata queries go in metadata.ts

Image guide prose belongs in the typed server-consumed `src/module/tool/guide.ts`
companion keyed by existing ToolId. It is not another identity registry and must
not enter client catalog payloads. Related IDs resolve through metadata.ts;
generic lib/seo never imports guide data.

Gregorian calendar primitives belong in the private
`src/module/tool/time/calendarDate.ts`, shared only by sibling Time tools. It
has no barrel, no `src/lib` abstraction and no clock access; do not create
another date framework.

### Layout composition

AppShell provides the responsive grid and existing header, footer, left and right banner slots. src/app/navData.ts defines four primary links. layout.tsx derives the separate category items and passes them as categoryNavItem. HeaderSearch focuses the existing #tool-search input. UtilityCard is a presentation-only whole-card link used by the Home catalog and must not import registry or category modules. The root layout wraps pages in AppShell, with AdSenseShell managing cross-path navigation when ads are enabled.

### URL state sharing

ToolClientFrame in src/component/tool/ToolClientFrame.tsx supplies query and setQuery to tools and can apply defaultQuery. shareableQuery and persist describe policy. Tool code owns whether it calls setQuery or a storage adapter, and tests verify that private inputs and results stay local.

### Theming

Base CSS custom properties live in src/app/global.css, while registry-defined theme overrides live in src/style/theme.css. The legacy `ThemeId` contract retains System, Light, Dark, and One Dark for compatibility. The current appearance system separately supports six named palettes (`original`, `mineral`, `oxblood`, `signal`, `cobalt`, `amber`) with System/Light/Dark modes, plus fixed-dark legacy One Dark. Palette and mode preferences use the existing theme registry/storage/runtime; selecting an appearance may change presentation and geometry under the Styling Rules below, while preserving content, control order, functionality, persistence and accessibility.

## Analytics and Observability Policy

All observability goes through module observability:

- trackEvent(event, prop)
- logEvent(message, meta)
- captureError(error, meta)
- setLogProvider(provider)
- setLogLevel(level)

Rules:
- Tools call only trackEvent or logEvent
- No direct console usage
- Error boundaries must use captureError
- Logging must be SSR-safe and non-blocking
- RustLogProvider sends logs to /api/log (endpoint implemented)

Defined events:
tool_opened, tool_executed, tool_result_copied, tool_mode_changed

## Persistence Abstraction Policy

All persistent state access goes through storage from lib/storage:

- storage.get(key)
- storage.set(key, value)
- storage.remove(key)

Rules:
- No direct localStorage calls outside the storage adapter
- SSR-safe behavior
- JSON serialization handled internally
- Current backend localStorage
- Future swap to cookies or server

## SEO Automation

Dynamic metadata is generated from ToolDefinition.seo.

- buildToolMetadata in lib/seo
- buildCategoryMetadata for category pages
- Tool pages export generateMetadata using buildToolMetadata
- No hardcoded SEO in page files
- Scales automatically when new tools are added

## Code Generation Rules

- Always use TypeScript with named interfaces
- Use singular naming everywhere
- Do not refactor architecture unless asked
- Do not invent abstractions unless requested
- Do not move files across layers
- Client components must declare use client
- Fail early using notFound
- Ask for clarification if architecture unclear

## Styling Rules

- Use Tailwind classes for styling
- Use only existing CSS variable tokens
- Themes define palette; components consume semantic visual roles; category colors provide catalog identity
- Themes may vary color, typography, spacing, shape, materials, decorative graphics and nonessential motion through the existing theme and shared presentation owners. They must preserve content and control order, route and processing contracts, theme persistence, responsive usability and all required accessibility checks. Theme changes must not steal focus, clear input/results or obscure controls. Identical geometry across different artistic themes is not required. (Supersedes the earlier "Theme switch changes color only" rule; 8V closeout 2026-10-31.)
- Subtle shadow only
- No surprise animations
- Update `docs/DESIGN.md` before design or styling system changes

## Testing Discipline (Mandatory)

All new modules, features, or behavioral changes must include tests.

Requirements:

1. Write tests for all new logic
   - Business logic must have unit tests
   - Edge cases must be tested
   - Error paths must be tested

2. Test file placement
   - Tests must follow existing project convention
   - Do not mix implementation and test in the same file

3. Run tests after implementation
   - Run npm run test
   - Ensure all tests pass
   - Fix failures before finalizing

4. Unique test report artifact
   - Every test run must generate a unique report directory under test-report/<RUN_ID>
   - The RUN_ID must be unique per execution
   - The agent must report the RUN_ID and the path to the generated report files
   - CI must upload the full test-report/<RUN_ID> directory as an artifact

5. No skipping tests
   - Do not skip tests
   - Do not suppress type errors
   - Do not mock core behavior unnecessarily

6. When modifying existing behavior
   - Update affected tests
   - Add regression tests

7. Infrastructure layers must be tested
   - Analytics abstraction
   - Logging module
   - Storage adapter
   - Error boundary behavior
   - SSR safety where applicable

8. Browser tests are provider-isolated
   - Import `test` or `isolatedTest` from `test/e2e/support/fixture.ts`; make extra contexts only with `createIsolatedContext`
   - Automated runs never contact live advertising, support or external providers (docs/TESTING.md, DEF-28)

Testing philosophy:

- Tests verify behavior, not implementation details
- Keep tests readable and explicit
- Avoid brittle snapshot testing
- Avoid over-mocking

CI enforces:
- Typecheck
- Lint
- Test
- Build
- E2E (separate from `npm run verify`)

Agents must assume CI will enforce all four.

## Image error feedback

Recoverable failures stay inside the owning tool with role="alert". Identify the
known processing stage, relevant local size/dimensions/output format, and a
realistic next action. Do not invent corruption, expose raw diagnostics, or
send file details to observability, URL state, storage or network requests.
Cancellation/stale work is not an error. Keep shared source feedback in ImageFile,
operation feedback local, and bounded HEIC error categories at the worker boundary;
do not introduce a global error framework.

## Documentation Discipline

The image family shares only source-file primitives through
`src/module/tool/image/imageFile.ts` and `imageFile.client.ts`, specified in
`docs/modules/ImageFile.md`: encoding metadata, signatures, source limits,
byte/basename formatting, signature reading, decode and inspection. Operation
encoders, state, object URLs, async generations and telemetry stay local.
Only identical source presentation is shared through the presentation-only
`src/component/tool/image/ImageSourcePanel.tsx`, specified in
`docs/modules/ImageSourcePanel.md`. It receives display-ready props, imports no
module-domain behavior and owns no state, File APIs, validation, URLs, Reset,
result or operation controls. All other React UI stays local.
Do not expand these owners into a generic processor or shared React framework.

HEIC decoding is an explicit worker-only exception: only
`src/module/tool/image/heicConverter.worker.ts` may import `heic-to/next`.
Do not import heic-to root/CSP entries on the main thread. Construct one
short-lived worker per operation only after non-empty/25 MiB source prechecks;
terminate on terminal response, stale generation, replacement, Reset and
unmount. Keep HEIC composition and source UI local; do not broaden the shared
image owners. See `docs/modules/HeicConverter.md`. Public distribution
requires documented verification of applicable license conditions and an
explicit owner release decision. Preserve any independently binding approval
requirement. External counsel is recommended where appropriate.

Document/PDF source primitives, limits, selection and ordered-file transitions
belong in `src/module/tool/document/`, specified by `PdfFile.md` and
`PdfProcessing.md`. Keep PDF.js operation-time and same-origin; only the
dedicated pdf-lib worker imports pdf-lib in production source. QPDF is a
project-owned pinned WASM runtime with short-lived workers, manifests and
retained notices. Normal builds consume artifacts; controlled rebuilds belong
to `script/qpdf/`. Do not generalize image owners or introduce a universal PDF
engine. Future tool UI, object URLs and generation state remain operation-local.

- Architecture changes require updating docs/architecture.md first
- Style changes require updating docs/DESIGN.md first
- New abstractions require updating this file
- Project status tracked in docs/project-status.md
- Do not skip documentation when adding new tools


### Island/material pilot

SectionIsland is presentation-only (heading, optional description, children), with no data/search/category/routing ownership. Light/Dark/System remain solid; One Dark selectively uses structural glass and restrained local neomorphic depth. Geometry may differ between artistic themes (see the Styling Rules theme rule). See DESIGN.md for fallbacks and contrast.

### Response security policy (v0.6.1 M2-R1)

Each application's `src/proxy.ts` owns the document Content-Security-Policy,
with a fresh nonce per request. It never reads or changes authorization, and no
other proxy or middleware layer exists. `next.config.ts` owns all other headers
and the policy of paths the proxy does not match, such as the public worker
policy. Never accept a nonce from input, never add `'unsafe-inline'` or
`'unsafe-eval'` to script sources, and never emit a policy from both owners for
one response. See docs/DEPLOYMENT.md.

### Offline generation and service worker (v0.6.1 M4)

`script/build.ts` (`npm run build`) creates one immutable offline generation per
build; `next.config.ts` compiles it into server code and refuses a production
build without it. `src/app/sw.js/workerSource.ts` owns the generation contract
and the worker; `src/app/sw.js/route.ts` alone serves `/sw.js`;
`ServiceWorkerRegister` alone registers it. The worker never calls
`skipWaiting` or `clients.claim`, caches only in
`iworkhere-shell-g1-<generation>`, and stores documents only for its own
generation with a coherent nonce policy. Never read the generation from runtime
environment, use deployment IDs for it, or precache tool implementations. See
docs/components/ServiceWorkerRegister.md.

### Clipboard result lifecycle (v0.6.1 M5)

`src/component/tool/useClipboardResult.ts` is the single owner of a tool's
clipboard write and its asynchronous outcome. Tools pass an opaque toolId,
slug and boundary label, call `copy(target, text)` with their exact payload and
`invalidate()` at every result transition (edit, mode change, new result,
Reset), and derive their own labels and messages from `status`. Only the latest
attempt of the current result of a mounted instance updates status or emits
`tool_result_copied` { toolId, slug } or the fixed
`Error("Clipboard write failed")`. Never call `navigator.clipboard` from a tool,
read the clipboard, add hidden-textarea or `execCommand` fallbacks, or pass raw
clipboard exceptions or copied text to telemetry.

## Production integration policy

Persistent measurements extend module/observability through the server-only
Neon driver pinned to @neondatabase/serverless@1.1.0. `/api/metric` is the only
durable ingestion owner; `/api/log` and RustLogProvider retain diagnostic logging.
Client-error measurements take explicitly typed safe fields, never diagnostic
metadata. Optional deviceClass is CSS viewport width only. Database schema,
transactional rollup and 90-day raw retention live in database/observability;
never prune unrolled days. Daily history retains indefinitely. Cron stays in
the public project and requires CRON_SECRET. `dashboard/` is a separate deployable,
with independent install/build/CI, server-only read-only production credentials,
no app auth and mandatory external Vercel Authentication on All Deployments.
Do not import dashboard into public app source. Public automated tests disable
persistence and never use real Neon. Run test:observability-db for real SQL
changes and independent dashboard verify for dashboard changes. See their READMEs.

See docs/OBSERVABILITY.md and docs/ADVERTISING.md. Existing observability facade/providers own telemetry; production transport uses explicit NEXT_PUBLIC_OBSERVABILITY_ENABLED=true and same-origin validated endpoints. Do not send user/file/input/output/full URL/query/hash/identity data. Public ad configuration belongs to module/ad; slots compose through AppShell. NEXT_PUBLIC_ADSENSE_ENABLED=true additionally requires production and external AdSense/CMP readiness. Defaults and automated/container validation never load live ads; never click ads. Root has no fake footer/right banner. Runtime/API/public asset changes require the container gate. No new vendor SDK is authorized.

Diagnostic hotfix: module/observability owns canonical diagnostic.ts serialization, diagnosticText.ts redaction and diagnostic.server.ts structured server sink. /api/log and src/instrumentation.ts persist only into error_diagnostic; metrics stay separate. Explicit additive 002 migration; detailed retention 30 days; independent SELECT-only dashboard. Never dump arbitrary metadata, user input/files, headers/bodies, environment or storage.

Support reporting (v0.4.2 Batch 1): `src/module/support/` owns the anonymous report contract, validation, route context, client
coordinator, server intake, delivery worker and provider adapters; `src/component/support/` is presentation only; `database/support/` owns the
separate `support` schema and roles; `/api/support/report` and `/api/support/deliver` are thin adapters; the dashboard adds
`/support` pages with a SELECT-only `SUPPORT_DASHBOARD_DATABASE_URL`. The sentence above that `/api/metric` alone writes the durable
metrics database refers to the observability database only; support data is a separate domain and never enters observability,
analytics, logging, advertising, browser storage or service-worker caches. The entry is gated by `NEXT_PUBLIC_SUPPORT_ENABLED`
(default off). See docs/architecture.md, database/support/README.md and docs/DEPLOYMENT.md.

General contact and publisher content (v0.4.3): `src/module/content/` owns the typed publisher identity and authored trust-page content.
`src/module/contact/` owns the public general-contact contract, validation, bounded body reader, origin checks and the server-only
Resend email sender. General contact is separate from support reporting: the support-reporting backend remains the existing v0.4.2 owner
(`src/module/support/`). Contact message content never enters observability, and no contact database is introduced.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

Reporting core: dashboard/src/lib/aggregateQuery.ts owns shared raw/daily selection;
reportingQuery/Model/Health own aggregate-only reporting. No support/diagnostic/UI
imports. reportingIdentity.json is generated by script/reportingIdentity.ts and
checked against canonical metadata in root tests; never edit it independently.
B1 executor has no credentials or connection factory. Future service must use a
separate least-privilege reader and authenticate before calling the core.

The separate reporting/ package owns authenticated MCP transport and its private
OAuth/Neon adapters. Reuse dashboard/src/lib B1 contracts; never import dashboard
UI, support or diagnostic loaders. Run reporting verify and preserve root/Docker
isolation. reporting.yaml is an additional independent CI gate. No production
connection, OAuth provisioning or deployment follows from local implementation.

Operational health evidence: observability persistence owns fixed attempt/outcome logs, containing only a per-operation random identifier, server timestamps and fixed operation/status values. `dashboard/src/lib/reportingMonitoring.ts` owns strict monitoring-summary construction; dashboard operator audit scripts reuse B1 database evidence and classifier. No raw provider logs or operation identifiers enter reporting DTOs. Full health still requires independent complete 24-hour coverage; dashboard/DB availability is not that evidence.

Durable health: database/observability/003-operational-health.sql owns seven-day operational/checkpoint retention and aggregate health_summary. dashboard owns validated collection and health snapshot projection; the hosted GitHub collector is the only new evidence writer. Reporting/dashboard roles receive EXECUTE only on the fixed read-only health_summary function. Health snapshot time may precede analytics report end by at most30 minutes and must align DB/monitor evidence; missing/stale/partial coverage cannot prove health. Never infer idle traffic from an empty journal or fabricate collection history.

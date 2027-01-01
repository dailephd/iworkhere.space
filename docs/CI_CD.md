# CI/CD

## Maintenance regression coverage

The existing native test job executes the catalog, guidance, browser ownership, repository safeguard and distribution contract checks. The existing provider-isolated browser lanes execute the associated journeys and retain native reports. Local distribution verification checks material identity before a private candidate build. Publication also requires release-specific correspondence and an exact artifact decision.

The distribution checks cover release-specific dependency pins and material
bytes, including the GIF encoder source archive and GIF and MP4 notices for
v0.12.0. The existing browser lanes cover operation-specific Guide navigation,
workflow output readback and production metadata.

This document defines the CI discipline for this Next.js project.

CI is not optional.
Every pull request must pass all checks before merge.

v0.3.1 completed the full release lifecycle on 2026-10-06. The
readiness-passed candidate was
`3d0dc49a9f850f35f4b75709aa8cffa50768c49d`; release preparation produced
`f0b26c00852fe048cb15839ddfc59504a8453de4`. PR #10 passed all eight required
workflows and merged with a merge commit to
`2c8c1dec611b228a73137c5ee8ae0a5cd60caab0`. All eight required workflows
then passed again on that exact master SHA before final production acceptance.
Detailed launch/runtime evidence is owned by
[the v0.3.1 launch report](reports/V0_3_1_VERCEL_WEB_ANALYTICS_LAUNCH_REPORT.md).
Historical hosted evidence below remains version-specific.

The distribution transition regression exercises the published v0.11.0
build authorization using byte-exact inputs from its retained application
archive. Separate successor fixtures exercise release-specific authorization,
correspondence and artifact-inventory checks. This suite runs in a shallow
checkout with the retained materials present.

For v0.12.0, [PR #105](https://github.com/dailephd/iworkhere.space/pull/105) merged to master at `285cef429c341381233ed3bd594e6e54cb5e72d4` on 2026-12-30. All 17 application checks and three CodeQL language analyses succeeded on both the release head and the merge commit. Seven separate operational `collect` check runs on the merge commit had failed as of 2027-01-01. See [project status](project-status.md#v0120-animation-and-multipage-images); passing application checks do not establish monitoring health.

For v0.11.1, [PR #102](https://github.com/dailephd/iworkhere.space/pull/102) merged to master at `fa309622f202ec37522366b11403c40263eb63d4` on 2026-12-27. As recorded in [project status](project-status.md#v0111-application-integrity-maintenance), the 17 application checks and three CodeQL analyses passed on the release head and merged master; a separate operational collection check failed on master.

For v0.11.0, [PR #99](https://github.com/dailephd/iworkhere.space/pull/99)
merged to master at `4abb48e57ef260d7a4f121e6525a29b9fde9f5a1` on
2026-12-25. The merged commit's 17 application check runs and three CodeQL
analyses (JavaScript/TypeScript, Actions and Python) all succeeded. Three
separate operational `collect` check runs failed; see [project status](project-status.md#v0110-image-conversion-and-photo-preparation).
These results do not establish operational monitoring health.

All nine validation workflows trigger on `pull_request` and pushes to `main`, `master`,
and `validation/**`. The narrow `validation/**` push namespace exists for
immutable exact-SHA pre-release validation: a validation ref can point to a
frozen candidate commit without changing that commit, opening a PR, or merging.

---

## 1. Objectives

CI enforces:

1. Type correctness across all module boundaries
2. Lint compliance and import discipline
3. Test integrity â€” unit, contract, and integration
4. Build success â€” valid Next.js production output
5. SSR and hydration safety
6. Deterministic, traceable test reporting
7. Layer boundary compliance (enforced by TypeScript)

Deployment must never change behavior silently.

---

## 2. Required CI Jobs

The standalone dashboard has an additional independent
`.github/workflows/dashboard.yaml` workflow on Node 24. It runs
`npm --prefix dashboard ci` and `npm --prefix dashboard run verify` without
database secrets, uploads its full unique dashboard/test-report hierarchy and
does not deploy. The dashboard owns a local PostCSS boundary for its plain CSS
and installs/builds without root `node_modules` or the root Tailwind plugin.
Root jobs do not compile the dashboard application.
`.github/workflows/observability-db.yaml` independently runs the isolated
Postgres 17 schema, rollup, query, and role smoke tests after explicitly pulling
and inspecting the pinned image. It uploads each complete run directory.
Only registry throttling during the initial pull permits one attempt from the
same-digest ECR mirror. The harness uses the image that was acquired and
preserves its own result.
The six primary public-app workflows define ten jobs before matrix expansion.
The dashboard and observability database add one job each. The independent
Reporting MCP workflow adds verification and isolated PostgreSQL permission
jobs. Together these define nine validation workflows, fourteen job definitions
and seventeen expanded application jobs, including a four-lane provider matrix.
CodeQL is an additional required master protection check. The separate operational collector
workflow supports manual dispatch.

The six primary public-app workflows run on pull requests and pushes to
`main`, `master`, and `validation/**`:

| Job | Command | Enforces |
|-----|---------|----------|
| `typecheck` | `npm run typecheck` | TypeScript correctness, interface contracts |
| `lint` | `npm run lint` | ESLint rules, import discipline |
| `test` | `npm run test` | Unit, contract, and integration tests |
| `build` | Private candidate build on validation pushes and PRs, admitted build on master pushes | Next.js production build, RSC correctness |
| `e2e` | `npm run test:e2e` after build | Production desktop/mobile Chromium behavior and diagnostics |
| `e2e-support` | `npm run test:e2e:lane -- support-only` | Support navigation and dialog acceptance using a controlled build and isolated browser contexts |
| `e2e-provider` | `npm run test:e2e:lane -- <lane>` | AdSense, preview denial, support-provider suppression and enabled discovery |
| `e2e-transition` | `npm run test:e2e:transition` | Two standalone production builds and service-worker generation handover |
| `e2e-support-database` (job in `e2e.yaml`) | `npm run test:support-db`, then `npm run test:support-e2e` | Disposable digest-pinned PostgreSQL, isolated provider substitutes, support submission and dashboard query verification |
| `container` | `npm run test:container` | Built Docker runtime, health, image hygiene, and the same browser suite against the container without host `.next` dependencies |

The current required public-app jobs, all four configured provider matrix lanes,
the dashboard, observability database, both Reporting jobs and required CodeQL
checks must pass.
If any job fails, merge is blocked.

The v0.10.0 matrix uses four provider lanes. Master ruleset 29116025 requires
the 17 current application checks and CodeQL (security threshold
`high_or_higher`, alerts `errors`). The retired `e2e-provider (coexist)` check
is no longer required.

The Delivery 2 production launch on master SHA
c8406412301ff382dcf4e10e00789e93caad6f39 satisfied all eight required
workflow responsibilities. The first Observability database run
37198138568 failed with a PostgreSQL socket-not-ready startup error before
any SQL assertion; its exact-SHA failed-job-only retry (attempt 2, job
111431961045) passed. This is retained as a transient CI startup flake, not a
schema/product failure. At that checkpoint all eight workflows remained required. No retry policy
was added.

The `discovery-enabled` lane failed in the same mobile new-tab journey on
2026-12-10, in run 48576203546 (attempt 1; the exact-commit attempt 2 passed) and
run 48610170502. The two error messages differ but share one test-driver race,
corrected in the test support code; see
[TESTING](TESTING.md#modifier-clicked-new-tabs-ci-r1-def-21). Both native
failures keep their results, and no retry policy was added.

For PR #76, run 48576203546 attempt 1 also failed in the `coexist` lane (job
149257265819) beside `discovery-enabled` (job 149257265356). Both passed on the
same-commit retry and are retained as transient flakes.

For local aggregate validation, run `npm run verify`. This command runs the
same four checks sequentially with a shared `RUN_ID` and per-command logs; it
does not include E2E or Container and does not replace the required hosted
application and CodeQL checks. `npm run test:container` is the
production-container gate.

The job definitions are grouped into workflow files under `.github/workflows/`;
E2E includes multiple jobs and the provider matrix.

---

## 3. Job Definitions

### 3.1 Typecheck

Command: `npm run typecheck` (`tsc --noEmit`)

Fails if:

- Type errors in any source file
- Missing required properties on declared interfaces
- Incompatible assignments across layer boundaries
- Invalid `ToolDefinition` shape

No type suppressions (`@ts-ignore`, `@ts-expect-error`) without documented
justification.

### 3.2 Lint

Command: `npm run lint` (ESLint)

Fails if:

- Import from a forbidden layer (e.g., `lib/` importing from `module/`)
- Unused imports
- Missing `"use client"` on Client Components
- ESLint rule violations defined in the project config

### 3.3 Test

Command: `npm run test` (Vitest)

Must include:

- Unit tests for all pure logic
- Contract tests for tool registry, metadata, analytics payloads, and storage SSR
  safety
- Integration tests for API routes and cross-module wiring
- A unique test report written to `test-report/<RUN_ID>/`

Fails if:

- Any test fails
- The `test-report/<RUN_ID>/` directory is not produced
- Registry wiring is broken

### 3.4 Build

Command: `npm run build:private-candidate -- .` on validation pushes and pull
requests. The build checks pinned inputs and records the output inventory.
The build job runs `npm run build` on master pushes, with publication admission.
`npm run verify` uses private qualification for its build step.

Browser lanes compile their own private builds. Provider lanes pass
`--browser-lane` to enable only the public switches needed by their isolated
providers. Transition tests still build the historical release through its
own command and qualify the current source separately.

On Linux CI the container job packages the privately qualified standalone output
into the same runtime base used by the production image and runs the existing
container smoke suite. Run the private build first, then
`npm run test:container -- --private-candidate` on a compatible Linux host.
The default Docker target and master push container gate still build through
publication admission.

Fails if:

- Build errors in any source file
- Invalid Server Component usage (e.g., `"use client"` on a layout)
- Missing `generateMetadata` exports on tool or category pages
- Broken dynamic routes

---

## 4. Test Report Discipline

Every test run must produce a unique report directory under
`test-report/<RUN_ID>/`.

- `RUN_ID` is a timestamp plus random hex suffix, e.g.,
  `2026-02-14T16-14-23-519Z-980e0fe0`
- The report directory must contain `results.json` (JSON) and `results.xml`
  (JUnit format)
- CI must upload `test-report/` as a workflow artifact
- The agent or developer running tests must report the `RUN_ID` and the full
  report path

Violating test report uniqueness is a CI failure.

---

## 5. SSR and Hydration Safety Enforcement

The public application has six primary gate types: Typecheck, Lint, Test, Build,
E2E and Container; E2E defines five job definitions (the provider job is a matrix
of four lanes), so these workflows cover ten public-app job definitions. The repository also runs separate Dashboard
and Observability database workflows and a two-job Reporting MCP workflow.
The nine validation workflows define fourteen job definitions (seventeen expanded
application jobs) and use Node 24. The E2E gate installs pinned Chromium,
builds, and runs `npm run test:e2e`; the Container gate checks Docker, installs
Chromium, and runs `npm run test:container`. All nine validation workflows trigger on
pull requests and pushes to `main`, `master`, and `validation/**`. E2E and
container reports are uploaded with distinct run/attempt artifact names and
30-day retention. Local aggregate verification
remains the original four steps; E2E and Container are separate.

All workflows pin `actions/checkout`, `actions/setup-node` and
`actions/upload-artifact` to commit SHAs of releases that run on Node 24, declare
`permissions: contents: read`, and upload reports even on failure under run and
attempt specific names. `script/ciContract.test.ts` enforces this. The lane table
is in `TESTING.md`. Hosted results exist only for commits that were pushed.

For v0.6.0, exact-SHA hosted readiness passed on 2026-12-05 for
`25f1f52280bac9f775b3bcff0e7bcb76b0d5b6a9`; later commits need
their own checks. CodeQL was unconfigured at that historical checkpoint;
it is now required by the v0.6.1 master ruleset. A
push can create Vercel preview deployments; decide how to control them before
pushing a validation or release branch.

Exact-SHA hosted validation passed at `339091c5aaf4ad31be656756a7f4e4c121cc37de`
on `validation/v0.2.0-heic-license-339091c5`: Typecheck 37092677963, Lint
37092677935, Test 37092678056, Build 37092677967, E2E 37092678000, Container
37092677960, Dashboard 37092678008, and Observability database 37092678028.

**Build-time** (enforced by `npm run build` and type checking):

- Server Components must not use browser APIs
- `"use client"` must not be placed on pages or layouts
- Import violations are caught by TypeScript

**Runtime browser gate** (implemented with Playwright production Chromium):

- No hydration warnings permitted in the browser console
- No `Date.now()` or unseeded `Math.random()` in render paths
- Client-only behavior must render a stable placeholder on the server first

Build and Vitest success alone must not be presented as browser-runtime proof.
The separate browser suite fails on page errors, console errors and hydration
warnings/errors. See TESTING.md for report ownership and diagnostic discipline.

---

## 6. PR Gating Rules

Pull requests must:

1. Pass the 17 required application checks and CodeQL
2. Not skip tests or suppress type errors
3. Include tests for new logic (see TESTING.md)
4. Not introduce direct layer violations

Pull request description should include:

- Summary of the change
- Tests added or updated
- Any contract or schema impact (see SCHEMA.md and API.md)

---

## 7. Branch Discipline

| Branch type | Naming convention |
|-------------|------------------|
| Feature work | `feature/<topic>` |
| Bug investigation | `debug/<topic>` |
| Stable state | `master` |

- `master` is always stable.
- No direct commits to `master` without passing CI.
- No force-push to `master`.

---

## 8. Failure Handling Protocol

If CI fails:

1. Identify the failing job.
2. Read the failing step output.
3. Reproduce locally:
   `npm run typecheck && npm run lint && npm run test && npm run build`.
4. Identify the root cause (see `docs/debugging.md`).
5. Apply the smallest fix.
6. Re-run the full suite before pushing.

Never disable a failing test without documented justification.
Never suppress a type error without documented justification.

---

## 9. Dependency Discipline

Rules:

1. All dependencies must be declared in `package.json`.
2. No hidden transitive reliance.
3. No local path imports.
4. No absolute filesystem assumptions.
5. Avoid large dependencies â€” assume mobile plus slow network.
6. Prefer built-in browser capabilities over third-party libraries.

---

## 10. Absolute Prohibitions

- No skipping tests (`test.skip`, `it.skip`) without justification.
- No suppressing type errors (`@ts-ignore`, `as any` at boundaries).
- No ignoring failing hydration warnings.
- No force-pushing to `master`.
- No weakening lint rules to make CI pass.
- No removing required CI jobs.
- No bypassing the test report discipline.
- No committing `test.only`.

---

## 11. Final Principle

CI enforces:

- Structural integrity
- Type contract compliance
- Test integrity
- Build correctness
- Deterministic, traceable outputs

If CI fails, the architecture contract was violated.

Fix the violation.
Do not weaken the guard.

## Validation branches and preview acceptance

`validation/**` remains the GitHub Actions namespace for immutable candidate
validation. The three Vercel source configs suppress automatic deployments for
`master`, `validation/**` and `release/**`. Use `preview/full/**` when
acceptance requires previews for all three applications. Ordinary previews use
the platform default. Confirm effective branch isolation before merging the
release PR. Production delivery promotes an admitted prebuilt artifact through
the [controlled delivery procedure](DEPLOYMENT.md#controlled-production-delivery).
Full-preview and validation-branch suppression were qualified during v0.6.1.
Actual settings access limitations and deferred runtime acceptance are recorded
in [deployment policy](DEPLOYMENT.md).

## v0.6.1 release gates

R9 passed 18 of 19 jobs on the accepted implementation SHA. The Step 7D owner
decision defers the dedicated TinyAdz Demo lane and all TinyAdz-specific
acceptance to separately authorized activation. The historical failures
retain their original outcomes. At v0.6.1, master ruleset 29116025 required
the other 18 application checks, including ordinary E2E and Coexist, and CodeQL
at the existing thresholds. Require actual release-head results and effective master
protection before release PR merge. Use `preview/full/**`
for separately authorized full previews. Apply the
[production configuration gate](DEPLOYMENT.md#production-configuration-gate-for-release)
before a production-triggering action.

### Verified v0.6.1 integration and governance (2026-12-09)

CodeQL default setup analyzed JavaScript/TypeScript and Actions. On that date,
[master ruleset 29116025](https://github.com/dailephd/iworkhere.space/rules/29116025)
required PR-only integration, resolved conversations, 18 application checks
(bound to GitHub Actions integration 15368) and CodeQL (security threshold
high_or_higher, diagnostics errors). Force pushes and deletion are prohibited;
there are no routine bypass actors. The TinyAdz Demo activation lane is not
required. The repository is public; no paid service was needed.

Final PR head `26b30d861afc861c7612c814de79f86fbf54a83d` passed all 18 checks and CodeQL workflow
[48380098976](https://github.com/dailephd/iworkhere.space/actions/runs/48380098976).
Merged master `9ad55f74359a34ca11b1ea5415c7e6e4fae8a65d` passed all 18 application checks and both CodeQL
analyses. Native earlier attempts remain historical evidence.

| Workflow | Merged-master run |
| --- | --- |
| Build | [48398655248](https://github.com/dailephd/iworkhere.space/actions/runs/48398655248) |
| Lint | [48398655222](https://github.com/dailephd/iworkhere.space/actions/runs/48398655222) |
| Typecheck | [48398655254](https://github.com/dailephd/iworkhere.space/actions/runs/48398655254) |
| Test | [48398655220](https://github.com/dailephd/iworkhere.space/actions/runs/48398655220) |
| Dashboard | [48398655328](https://github.com/dailephd/iworkhere.space/actions/runs/48398655328) |
| Reporting MCP | [48398655295](https://github.com/dailephd/iworkhere.space/actions/runs/48398655295) |
| Observability database | [48398655459](https://github.com/dailephd/iworkhere.space/actions/runs/48398655459) |
| E2E | [48398655334](https://github.com/dailephd/iworkhere.space/actions/runs/48398655334) |
| Container | [48398655218](https://github.com/dailephd/iworkhere.space/actions/runs/48398655218) |
| CodeQL | [48398648561](https://github.com/dailephd/iworkhere.space/actions/runs/48398648561) |

For future releases, establish scanning/ruleset and environment prerequisites
before qualification. Keep acceptance scope stable; a newly discovered defect
needs evidence and a bounded decision, not a blanket readiness restart.
Preview-only or disabled-feature activation evidence must not silently expand
the publication gate. Preserve applicable privacy, security and functional
responsibilities. Documentation-only follow-up PRs remain subject to the
active ruleset; do not move the release tag to their later commits.

### Documentation integration and resource lifecycle (2026-12-10)

PR #75 merged as `77419d5b59a2b6a0176442f9aefd8c64e9b131c7` with only 12
Markdown files changed relative to the tagged v0.6.1 commit. Final PR CI and
merged-master CI each passed all 18 application jobs and both CodeQL analyses.
The merged-master runs include E2E 48534363404, Container 48534360920 and CodeQL
48534361546. The subsequent three Production deployments were Ready with
matching domain aliases; see [project status](project-status.md). The release
tag remains on the original qualified release merge. No additional acceptance
campaign is required solely because a documentation-only build deployed.

Step 8 and historical storage compaction completed. For future campaigns,
follow the [development storage lifecycle](ROADMAP.md#planned-operational-maintenance--development-storage-lifecycle):
account for storage (no fixed project size blocks execution), avoid redundant
dependency/build copies, retain immutable final-verifier dependencies and
meaningful historical results, and retire qualified disposable resources after
each campaign. The lifecycle is a planning control; automated retention
enforcement has not yet been implemented. Existing branch protection, CI jobs, artifact retention and
validation requirements are unchanged by this documentation record.

### v0.8.0 release gates

The release head requires its own 18 application jobs and CodeQL, and merged
master requires its own campaign. Earlier readiness evidence belongs to earlier
commits and does not qualify the release head; see
[project status](project-status.md) for what it covered. For the v0.8.0 release,
head `1048388e51899891a68d7848de04ee4a3566865e` and merged master
`e319fc62ef6a6220d276c3181ae65ba8db2d4b93` each passed all 18 jobs and both
CodeQL analyses at the first attempt. The DEF-21 watch item below stays open.

### v0.7.0 release gates

The implementation candidate `639b5a663706ea5556dec758a4d08cdacd1a7313` passed
all 18 required application jobs on `validation/v0.7.0-readiness-639b5a66` and
on validation-only PR #78 (closed without merge), each at the first attempt,
with CodeQL JavaScript/TypeScript and Actions analyses on the same commit. That
evidence does not qualify a later commit: the release head requires its own 18
jobs and CodeQL, and merged master requires its own campaign. Watch item (DEF-21
responsibility): one earlier local AdSense lane run failed a `compress-pdf` One
Dark 390 px test by a 5 s timeout that did not reproduce. It stays open;
investigate recurrence instead of retrying or weakening the assertion. See the
plan.

Release outcome (2026-12-12): release head
`a7a2f70aa793e1e35f04e446ea7a06a371304a78` (PR #79) and merged master
`754cc7b9957576e667c340e48499947a81d1bf02` each passed 18 of 18
application jobs and CodeQL at the first attempt (CodeQL runs
[48971942511](https://github.com/dailephd/iworkhere.space/actions/runs/48971942511)
and [48979184288](https://github.com/dailephd/iworkhere.space/actions/runs/48979184288)).
The `compress-pdf` watch did not recur; it stays open. Historical alerts
#13 to #21 remain open and were not dismissed.

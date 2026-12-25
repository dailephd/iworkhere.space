# v0.6.0 Catalog Architecture Checkpoint

Status: B4 post-catalog checkpoint of the uncommitted v0.6.0 candidate (27 → 30 tools).
Baseline: v0.5.0 (`a60dbdd`), measured in P0 with the same immutable harness, host, Node 24.20.0,
Chromium 153.0.8010.12 and locked dependencies. Dependency manifests, lockfiles, `tsconfig.json`,
`next.config.ts`, `playwright.config.ts` and `public/sw.js` are byte-identical to the baseline.

## Candidate

| Item | Value |
| --- | --- |
| Branch base | `feature/v0.6.0-time-math-calculators` at `f2c058b` (uncommitted candidate) |
| New tools | Unix Timestamp Converter, Age Calculator, Percentage Calculator |
| Catalog | 30 tools, 7 categories, 12 advertising-denied tools, 4 workflows |
| Frozen candidate | 989 tracked or unignored files; production-source group unchanged since B3 |

## Before/after results

Labels: MEASURED (same harness on both sides), VERIFIED_STATIC (source or index evidence),
NOT_APPLICABLE (new routes have no baseline and are reported as candidate-only).

| Area | v0.5.0 | Candidate | Change | Label |
| --- | --- | --- | --- | --- |
| Registry component imports | 27 | 30 | +3 | VERIFIED_STATIC |
| Registry fan-in | 12 | 12 | unchanged | VERIFIED_STATIC |
| Indexed source files / symbols | 477 / 3,011 | 497 / 3,383 | +20 / +372 | VERIFIED_STATIC |
| Build elapsed, median of 3 | 18.13 s | 30.31 s | +67% | MEASURED |
| `.next/static` bytes | 5,399,413 | 5,436,564 | +0.7% | MEASURED |
| Standalone bytes | 24,645,566 | 24,758,748 | +0.5% | MEASURED |
| JS per route, decoded (desktop) | 732,328–735,786 | 769,284–772,742 | +36,956 (+5.0%) | MEASURED |
| JS per route, encoded (desktop) | 210,803–212,428 | 219,953–221,578 | +9,150 (+4.3%) | MEASURED |
| Script count per route | 10–13 | 10–13 | unchanged | MEASURED |
| HTML `/` / `/discover` | 88,461 / 95,480 | 91,868 / 100,046 | +3.9% / +4.8% | MEASURED |
| Pure search median (9 queries) | 0.269–0.386 ms | 0.313–0.598 ms | sub-millisecond | MEASURED |
| Browser search median (input → 2 frames) | 33.2–33.6 ms | 33.2–33.6 ms | unchanged (frame-quantised) | MEASURED |
| Sitemap URLs / unique titles | 45 / 45 | 48 / 48 | +3 tool routes, 0 defects | MEASURED |
| Heavy runtime bytes after operation | Merge 3,129,052; HEIC 3,014,588; Markdown 341,119 | identical | unchanged | MEASURED |
| Storage keys (index analyzer) | 6 | 6 | no new keys | VERIFIED_STATIC |

Search ran against the historical source in the same session, giving medians of 0.269–0.349 ms.
These reproduce the P0 values, so the search growth belongs to the candidate (30 items, longer keyword
lists) and does not come from host drift. It remains well under one frame.

## Findings

1. **Route-level bundle isolation: potential concern, pre-existing pattern.** Every route grows by the
   same +36,956 decoded bytes because tool UI components share one client chunk that every route loads.
   The v0.5.0 chunk already held unrelated tool UIs (HEIC, Merge PDF, Markdown, JSON). The three new
   tools added roughly 12 kB decoded each to that chunk. Growth is linear in tool count. No budget is
   exceeded and no heavy engine entered the shared chunk.
2. **Build time: potential concern, attribution unresolved.** The median build is 67% slower, with both
   compile and TypeScript phases longer. Output size grew under 1%, and dependencies and configuration
   are identical. The same-session search control rules out general CPU slowdown. The candidate
   worktree also contains many untracked workflow and report files that the baseline worktree lacks.
   A clean-checkout build control would be needed to attribute the change. It was not authorized here.
3. **Heavy-runtime isolation: stable.** HEIC (`libheif`), Markdown compiler/serializer and the HTML
   parser load only in their dedicated workers after a real operation. None appears on any of the 11
   cold routes measured, including the three new tools. A permanent regression spec now enforces this.
4. **Registry and SEO: expected growth.** Registry fan-in is unchanged. New tools enter through the
   registry and metadata owners only. Sitemap, canonical, robots and the not-found or redirect probes
   behave identically for existing routes.
5. **Storage: stable.** The new tools do not persist state. Their statePolicy is `persist: "none"` and
   `shareableQuery: false`. No storage key was added.
6. **Shared UI maturity: expected growth with repetition.** All three tools use `ToolSurface`, the
   shared control and action classes, alerts, statuses, Reset with focus restoration and stale-result
   guards. Each repeats the clipboard copy and stale-copy guard locally. That repeated pattern now
   spans 12 tools.

## Test reliability

- **Advertising journeys** (`test/e2e/v060-catalog-privacy.spec.ts`): the B3 failures were test
  synchronization defects. Inputs were filled before hydration, and the document identity was read
  before DOMContentLoaded. A test-only helper now waits for the document stamp and the existing
  hydration signal, which is the enabled Themes control. Non-execution is re-checked after network
  idle. No assertion was weakened. The ads-enabled lane then passed three consecutive runs with
  1 worker and 0 retries.
- **Merge PDF 10-file limit** (`test/e2e/pdf-page-copy.spec.ts`): the B3 failure, seen with 4 workers,
  was a 5-second visibility wait on a second 10-file batch. The trace shows the files were listed late,
  not lost. Three consecutive runs with 1 worker and 0 retries passed 8/8. No correction was made.
  Load-sensitive ingestion latency remains an open risk for parallel runs.
- **New coverage**: `test/e2e/v060-heavy-runtime-isolation.spec.ts` (cold routes, HEIC, Markdown in
  both directions, Text/HTML extraction) passed on desktop and mobile.

## Disposition

**CONTINUE_WITH_TARGETED_FOLLOWUP.** The registry-driven architecture absorbed three tools with linear,
bounded growth. Heavy-runtime isolation, SEO and storage ownership are intact. Follow-up:

1. Attribute the build-time increase with a clean-checkout build of the candidate and the baseline.
2. Decide whether per-tool UI should leave the shared all-routes chunk before catalog growth continues.
3. Consider a shared owner for clipboard copy and stale-copy guarding.
4. Keep parallel-run timing risk in the Merge PDF limit tests under observation.

## Limitations

Mobile is viewport emulation only. Browser search timing is frame-quantised. RSC byte sizes and
container image size were not measured. The build-time comparison is measured, not attributed.

## B4-R1 build-performance diagnostic (2026-12-04)

This addendum keeps the original B4 observation above unchanged. B4 compared v0.5.0 (P0, 2026-12-03,
median 18.13 s) with the candidate (B4, median 30.31 s, +67.2%). The two builds ran in different
sessions and different worktrees, and the cause was not established.

### Method

Three conditions were built in one session, sequentially, with balanced order (A→B→C, B→C→A, C→A→B).
B's range was 17 s under external CPU load, so one additional reversed round (C→B→A) was run.
Every build used the P0 method: `.next` absent, `npm run build`, wall-clock timing.

| Condition | Source | Workspace |
| --- | --- | --- |
| A | v0.5.0 release | new clean detached worktree |
| B | exact accepted candidate (HEAD plus all 82 approved uncommitted files) | new clean detached worktree |
| C | the same candidate | existing implementation worktree with its accumulated workflow and test-report files |

Equivalence was verified before every build:
- B matches C on all 990 non-ignored files (SHA-256).
- A matches the v0.5.0 baseline worktree on all 961 files.
- All three share the same lockfile, all 524 resolved packages (version and integrity), the
  Next.js, TypeScript and Tailwind versions, and the build configuration files.

### Results (seconds)

| Condition | Primary samples | Primary median (range) | Additional round |
| --- | --- | --- | --- |
| A v0.5.0, clean | 37.48, 34.24, 34.11 | 34.24 (3.37) | 22.09 |
| B candidate, clean | 42.38, 36.74, 25.12 | 36.74 (17.26) | 23.94 |
| C candidate, accumulated workspace | 47.01, 43.93, 44.65 | 44.65 (3.08) | 30.58 |

Within-round paired differences, read from Next.js's default build trace:

- **Workspace effect (C − B):** C was slower in 4 of 4 rounds (median +6.92 s). The excess is
  entirely in Turbopack's module-graph phase: +5.6 to +7.5 s every round. Emit, cache persistence,
  TypeScript, static generation and standalone output do not differ. Persisted Turbopack cache size
  was the same (about 61.6 MB).
- **Source effect (B − A):** the module graph and emit are unchanged (median +0.10 s and +0.20 s).
  TypeScript checking is +1.35 to +3.25 s in the three rounds with comparable host load. This is a
  small, source-attributable cost of the larger checked program, about +8% in the least contended
  round (22.09 s → 23.94 s). In round 3, external load ended between builds and reversed the
  difference.
- **Session effect:** an external process (`aces.exe`) started after the B4 measurements and loaded
  about 3.5 CPU cores through the primary rounds; other external Python jobs came and went. The v0.5.0
  source built in 34.24 s (primary) and 22.09 s (round 4), against 18.13 s in P0. The original
  cross-session comparison therefore cannot isolate a source regression.

### Findings

1. The original +67% B4 observation is not a source regression. The evidence decomposes it, by
   inference from phase timings, into three parts:
   - a workspace-dependent Turbopack module-graph cost of about 7 s (B4's compile phase was +6.3 s
     over P0);
   - a small source-attributable TypeScript cost of about 1.4–3 s;
   - session-level host variability.
2. Tailwind source discovery is ruled out. The installed `@tailwindcss/oxide` scanner, run as a
   separate read-only diagnostic, finds the same 917 files and 25,495 candidates in B and C, because
   `.gitignore` is honoured. Scan time differs by about 0.1 s.
3. The exact mechanism of the workspace effect is not established. Remaining hypotheses: Turbopack
   traversal of ignored content under the project root (about 37,600 ignored workflow, report and
   index files exist only in C), and host file-scanning differences. Nothing here proves that file
   count alone is the cause.

### Revised disposition

**CONTINUE_WITH_TARGETED_FOLLOWUP.** The matched comparison shows no material source-attributable
build regression. The TypeScript-phase increase of about 1.4–3 s is small and is reported for planner
awareness. Follow-up:

- Keep task evidence and test reports outside the measured application root, or attribute the
  module-graph cost with an authorized experiment: a Turbopack tracing build, or a build with the
  accumulated ignored directories temporarily relocated.
- Repeat build timing only under controlled host load.

The registry architecture, the shared-bundle concern and the clipboard follow-up from B4 are unchanged.

### Limitations

- Host load from external user processes could not be controlled. Paired within-round comparisons are
  used for that reason.
- No product source, dependency, configuration or test was changed. Neither a causal experiment on the
  accumulated workspace nor Turbopack internal tracing was performed.

## Naming correction (B5, 2026-12-05)

The candidate table above names the first new tool "Unix Timestamp Converter". Its
registered display name is **Timestamp / Date Converter** (SEO title "Unix
Timestamp and Date Converter"). No measurement or conclusion changes.

# PROJECT STATUS

## v0.12.0 Animation and Multipage Images

**Published on 2026-12-30 at 19:27:54 UTC.** [PR #105](https://github.com/dailephd/iworkhere.space/pull/105) merged to `master` at `285cef429c341381233ed3bd594e6e54cb5e72d4`. The annotated tag `v0.12.0` (`33bd4f262ecd9f948cb62a4c0803f9e4928bf247`) peels to that commit. See the [GitHub Release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.12.0).

The root application package is v0.12.0. Dashboard and Reporting are at v0.1.0.
All 17 application checks and three CodeQL language analyses passed on the release head and merged master. Seven separate operational `collect` check runs on the merge commit had failed as of 2027-01-01; their cause and monitoring coverage are not established by the application validation.

Vercel lists these READY production deployments, created on 2026-12-30:

| Application | Deployment | Reported source commit |
| --- | --- | --- |
| Public | `dpl_HFYrYdGTqm8KnWtGeir4E6ymhsii` | `920b7b12c52fb2df2ff093951e5b6df7797e0c94` |
| Dashboard | `dpl_8o7tziGWqj6T8purrFSaPyS82MH1` | `d80b7bb47480d2d77d1218a1048f3bde0dacdef5` |
| Reporting | `dpl_6B9FjnaDmdAkbSbjESp7BMtFwN2R` | `d80b7b12c52fb2df2ff093951e5b6df7797e0c94` |

The Public source commit has the same Git tree (`7c27701d41275d85092cb9a697f4be7d5c2a46b8`) as the release tag. The Dashboard and Reporting source commit is an earlier ancestor; the changes from it to the tag are confined to application documentation and production correspondence/build-authorization materials. READY records and source comparisons are not independent proof of live hostname routing, runtime acceptance, or deployed artifact-byte equivalence.

Image Converter supports Animation, Multipage images and qualified AVC MP4
clip-to-GIF. This version improves the four operational workflows, adds verified
ZIP export to PDF pages for slides, and adds operation-specific discovery and
shared practical instructions to the Guide. The catalog has 45 tools. See the
[Image Converter contract](modules/ImageConverter.md) and [workflow guidance](modules/TaskGuide.md).

The next planned release is [v0.13.0 — Molecular Biology and Sequence Essentials](ROADMAP.md#version-0130--molecular-biology-and-sequence-essentials), covering seven new scientific utilities. The published catalog remains at 45 tools until new utilities are implemented and released.

## v0.11.1 application integrity maintenance

**Published on 2026-12-27 at 17:29:03 UTC.** The annotated v0.11.1 tag (`311d44b9e8589b6a0756a6b9c625f99b7422e128`) points to
`fa309622f202ec37522366b11403c40263eb63d4`, the merge of [PR #102](https://github.com/dailephd/iworkhere.space/pull/102).
See the [GitHub Release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.11.1).

All 17 application checks and three CodeQL language analyses passed on the
release head and merged master. A separate operational collection check
failed on master. On 2026-12-27, Vercel reported READY deployments
`dpl_h8ZHmi3GJpNiRUSJGauTasK9EjC9` for Public, `dpl_GbXRq8HZNPJCcg6XBMzX54Ay9S4e`
for Dashboard and `dpl_D1zZEsngQwhGVxYrd73stvB9iPyx` for Reporting. Those
deployments reference release head `ebc39a41c895cc92f8d68ac8c72467d55280da26`,
which has the same Git tree (`0a75a4f14f68f8e273f85bc88acf1db0fc0e69e5`) as the merge commit.

The maintenance scope covers catalog icons, capability search, guidance and application validation, alongside checkout byte preservation and release-source validation. The root application package for that release was v0.11.1.

> Commit hashes recorded before 2026-12-13 belong to the history that existed then.
> See [the history rewrite record](reports/HISTORY_REWRITE_2026-12-13.md).

## Previous release: v0.11.0

### v0.11.0 Image Conversion and Photo Preparation

**Published 2026-12-25.** [PR #99](https://github.com/dailephd/iworkhere.space/pull/99)
merged as [`4abb48e57ef260d7a4f121e6525a29b9fde9f5a1`](https://github.com/dailephd/iworkhere.space/commit/4abb48e57ef260d7a4f121e6525a29b9fde9f5a1).
Annotated tag `v0.11.0` (`31a9c927e1c861bd5eeb2e9aae29708643d414c6`)
peels to that commit. The [GitHub Release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.11.0)
was published at 21:20:14 UTC. All 17 application check runs and three CodeQL
analyses on the merge commit succeeded. Three separate operational collector
runs failed. Their cause remains unconfirmed.

Vercel lists the following exact-commit Production deployments, created on
2026-12-25, with state READY:

| Application | Deployment |
| --- | --- |
| Public | `dpl_7fj8jAKs6UoLUMJF7HWcJbWzqSUu` |
| Dashboard | `dpl_HSueCrJaUuaEsRaxRXryPHowEABc` |
| Reporting | `dpl_EC6cjvS5ZAi6B1cz9MNzjXpjkGoM` |

The READY records establish deployment status.

The v0.11.0 source upgrades five existing image tools. The catalog remains at
45 tools across eight categories, with four operational workflows and 64
canonical sitemap URLs. Dashboard and Reporting retain version `0.1.0`.
Image Converter adds AVIF, BMP, ICO and SVG operations. Image Resizer adds
variants, and Image Compressor supports target sizes. HEIC Converter exports
selected items, and Background Remover supports editable masks. Lossy palette
optimization and the alternative automatic cutout model are deferred.

Historical HEIC source correspondence remains a separate obligation.
See [distribution and delivery](DEPLOYMENT.md#v0110-image-tool-distribution).

The [scientific utility program](BIOINFORMATICS.md), originally planned after
the existing-tool upgrades in December 2026, now begins with v0.13.0 under the
January 1, 2027 scheduling revision. The 24 prospective tools retain their
method citations, independent scientific validation, licensing and privacy
qualification requirements; the four later scientific milestones remain in
v0.21.0–v0.24.0. See the current [roadmap](ROADMAP.md#scientific-utility-program).

The sections below are dated records. Their present-tense statements describe
the date of each record.

## v0.10.0 Observability, Visitor Analytics and Advertising Review

**Published and deployed 2026-12-21.** [PR #95](https://github.com/dailephd/iworkhere.space/pull/95)
merged as [`7d4d2c89a778900c03bcf9502085e1667b46df53`](https://github.com/dailephd/iworkhere.space/commit/7d4d2c89a778900c03bcf9502085e1667b46df53),
tree `fff7f34a28a789b52f39142b160626a08aecdf38`. Annotated tag `v0.10.0`
(`a5ead595c2e93b090f30fc35f1da0ec3d6aa0c3b`) peels to the merge commit. The
[v0.10.0 GitHub Release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.10.0)
was published at 20:23:24 UTC.

The public application package is `0.10.0`. Dashboard and Reporting retain
their independent `0.1.0` versions. The catalog is unchanged from v0.9.0.
This release adds versioned traffic measurement, shared Dashboard and
Reporting aggregation and an advertising eligibility review.

| Application | Production deployment (confirmed 2026-12-21) |
| --- | --- |
| Public | `dpl_DNE6ZNYtNXS9K7fGKdGpB4iZaYkv` |
| Dashboard | `dpl_7nJFEwkrW1ha8P95dGyLZLQmiJwJ` |
| Reporting | `dpl_AoboejFY8KxxsrkJuTbPUEmcgoTD` |

Accepted in Production:

- Migration 004 and the Reporting role extension are committed. Historical data is preserved.
- Reporting MCP schema versions 1 and 2 are operational, and all five Dashboard sections are accepted.
- Durable version 2 telemetry is verified. For 2026-12-20 UTC, 10 raw buckets matched 10 daily buckets with no mismatches.
- The revised Privacy Policy took effect at 2026-12-21T19:25:31.201Z.
- AdSense is disabled. TinyAdz is retired.
- The public owner activity control is removed. See [observability](OBSERVABILITY.md#label-activity-in-a-maintainer-browser).

The merge commit and release head passed all 17 required application checks and
CodeQL. The obsolete `coexist` provider lane is no longer required.

Outstanding limitations:

- Independent monitoring is deferred and reports `INSUFFICIENT_EVIDENCE`.
- Optional external analytics is unverified, and Search Console data is unavailable.
- The code-rot audit is `INCOMPLETE` (exit 2) with 771 coverage gaps and no
  detected release-blocking finding. The owner deferred it for the exact release
  candidate only. The deferral does not carry to later versions.
- Version 2 report coverage was `PARTIAL` at acceptance, with the current UTC
  day incomplete and no verified cutover.
- Historical HEIC source correspondence remains a separate obligation.

## v0.9.0 Advanced Utilities

**Published and deployed 2026-12-17.** [PR #86](https://github.com/dailephd/iworkhere.space/pull/86)
merged as [`a74f4392792c34530fb89cd2f23529c1d8d579b0`](https://github.com/dailephd/iworkhere.space/commit/a74f4392792c34530fb89cd2f23529c1d8d579b0).
The [v0.9.0 GitHub Release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.9.0)
was published at 20:31:19 UTC. The release Production deployment is
[`dpl_6RCv5cjmXFzMb2RhZYD8VLe18tVx`](https://vercel.com/dailephds-projects/iworkhere-space/6RCv5cjmXFzMb2RhZYD8VLe18tVx)
at the same commit; later documentation commits may advance master without
changing the numbered release identity.

The v0.9.0 public application source package is `0.9.0`. It contains 45 tools, eight
categories, 13 converters, 64 canonical sitemap URLs and 27 advertising-ineligible
tools. The [changelog](../CHANGELOG.md) lists the five new utilities and the
corrective HEIC replacement. The [testing record](TESTING.md#v090-private-acceptance)
describes the qualified configurations and evidence limits. The [deployment policy](DEPLOYMENT.md#v090-worker-preparation-and-distribution)
defines exact distribution verification and the separate historical obligation.
The [GitHub Releases page](https://github.com/dailephd/iworkhere.space/releases)
records publication. The [production site](https://iworkhere.space) has its
own deployment record under the Vercel project.

The completed release admitted the exact U2NETP model, reduced FFmpeg/LAME
engine and `heic-to 1.5.2-rebuild.1` replacement with their notices and delivery
materials. The release verification reported real Background Remover,
MP4-to-MP3 and HEIC-to-PNG processing, runtime/material byte checks, catalog
checks and the service-worker generation transition. Earlier private-candidate
distribution holds are historical. U2NETP provenance/dataset uncertainty stays
recorded; historical HEIC source correspondence remains a separate obligation
through the [contact page](https://iworkhere.space/contact).

### Scope decisions recorded after v0.9.0

The owner confirmed post-release cleanup complete on 2026-12-17. The revised
[existing-tool upgrade program](ROADMAP.md#existing-tool-upgrade-program)
supersedes the narrow future scope introduced by PR #87. The
[45-tool decision inventory](UTILITY_UPGRADES.md) and
[research companion](UTILITY_RESEARCH.md) distinguish measured additional-task
demand, parent-task evidence, provisional rankings and selected delivery scope.

On December 18 the owner revised the delivery order. The next version was
**v0.10.0 Observability, Visitor Analytics and Advertising Review**: distinguish
internal/test traffic from defensibly attributed external activity and unknowns,
resolve monitoring/reporting gaps, and review existing advertising exclusions
without repeating completed remediation. Image Conversion and Photo Preparation
follows in v0.11.0; calculation/time/geometry moves to v0.15.0. The full image
direction matrix, including real tracing, animation, TIFF/TGA/PSD/JPEG XL and a
HEIC-encoding decision, remains assigned across v0.11.0, v0.12.0 and v0.19.0.
All 45 tools retain upgrades; research candidates are not all shipping promises.
These version assignments describe the December 18 decision; the January 1,
2027 [roadmap revision](ROADMAP.md#scientific-utility-program) moves the first
scientific milestone to v0.13.0 and shifts the remaining existing-tool upgrades
by one version, without changing their scope.
The site is already live; no artificial v1.0.0 milestone is scheduled.
Production migration, deployment, measurement cutover and monitoring acceptance
remain separately verified operations.

## v0.8.0 Converter Utility Expansion (Wave 2)

Public application package `0.8.0`; Dashboard and Reporting retain independent
`0.1.0` versions. v0.8.0 adds Pressure, Energy, Power, Fuel Economy and Angle
Converters: 40 tools, twelve converter tools, seven categories, four workflows,
58 canonical sitemap URLs and 22 advertising-ineligible tools. The scope is in
the [roadmap](ROADMAP.md) and the change list in the
[changelog](../CHANGELOG.md).

v0.8.0 was published on 2026-12-14. Release head
`1048388e51899891a68d7848de04ee4a3566865e` passed all 18 required application
jobs and CodeQL (JavaScript/TypeScript and Actions, no new alerts) on
[PR #83](https://github.com/dailephd/iworkhere.space/pull/83). The Production
configuration check passed before the Dashboard activation and again before the
merge: the three support endpoint overrides were absent, AdSense was disabled
and no TinyAdz mode was set. PR #83 merged at 19:11:18 UTC as
`e319fc62ef6a6220d276c3181ae65ba8db2d4b93`, with the same tree as the release
head; merged master passed all 18 jobs and both CodeQL analyses, each at the
first attempt. Annotated tag `v0.8.0`
(`fc4cf22ac53b27f5e8111381c577683f9e0fe829`) peels to the merge commit, and the
[GitHub Release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.8.0) was published at 20:29:56 UTC.

The Dashboard reporting identity was activated from the release head before the
merge. The release deployed these Production deployments from the merge commit;
later commits to `master` create newer deployments of the same applications.

| Application | Release Production deployment |
| --- | --- |
| Public | `dpl_AuzRhNzm6d3pJwSHCWi15doycZyk` |
| Dashboard | `dpl_AVGX1Wq8ezq1MPHdZw5xEirbktEx` |
| Reporting | `dpl_2frwp3ti6sthCDFmidk7QLcbEMn8` |

Read-only, synthetic acceptance against `https://iworkhere.space` passed 669 of
669 checks: the 58 public URLs and titles, redirects and missing routes,
response security headers, service worker policy, the five new converters
including refusals and warmed offline use, input privacy and the absence of
advertising. Anonymous access to the Dashboard and to the Reporting tool
endpoint was refused.

Not established by this acceptance: physical devices; human visual review;
signed-in Dashboard use; Production database-backed rendering; live Reporting
OAuth; and a live service-worker upgrade across two releases (the hosted
transition lane passed). A few valid long Fuel Economy inputs are reported as
out of the display range, and no matched performance baseline exists. The
earlier `compress-pdf` timing watch item stays open. Persistent isolated staging
remains unprovisioned.

### Pre-release history

- Implementation candidate `b51ef5962f1e432b8334528e970d397350df3317` (master
  base `a6e05a1d6114df2502d91e95513e1fc84b26ed7b`) went through pre-release
  readiness on 2026-12-14: clean installs; 7431 public, 283 dashboard and 164
  Reporting tests locally; no reported dependency vulnerabilities; all 18
  application jobs on the validation ref; and CodeQL (JavaScript/TypeScript
  analysis diff-informed, no new alerts). On validation-only PR #82 (closed
  without merge) 16 of 18 jobs passed: the AdSense and Preview lanes failed
  because a theme browser test could type before the page was interactive.
  Readiness for that commit was therefore not passed.
- Commit `f4b9c5e9e50973b4cae145b6c629fdeef33c35d8` adds the missing wait to
  that test and changes nothing else. Only the two failed lanes were
  requalified, in full, in a local Linux container (AdSense 725 passed and 123
  skipped; Preview 727 passed and 121 skipped; no failures). The other results
  above were carried forward, not rerun. That commit had no hosted CI or CodeQL
  result of its own; the release head, above, ran both.
- The theme test's hydration race was corrected by that commit. Authenticated
  Preview acceptance is not claimed.
- Residual obligations: DEF-02, DEF-12, DEF-14, DEF-15, DEF-16, DEF-21 and
  DEF-24 are carried forward. Nine historical master CodeQL alerts (#13 to #21)
  remain open.
- Live advertising remains disabled.

## v0.7.0 release record (published 2026-12-12)

Public application package `0.7.0`; Dashboard and Reporting retain independent
`0.1.0` versions. v0.7.0 adds Temperature, Volume, Area, Speed and Data Storage
Converters: 35 tools, seven converter tools, seven categories, four workflows
and 53 canonical sitemap URLs.

v0.7.0 was published on 2026-12-12. Release head
`a7a2f70aa793e1e35f04e446ea7a06a371304a78` passed all 18 required application
jobs and CodeQL (JavaScript/TypeScript and Actions, no new alerts) on
[PR #79](https://github.com/dailephd/iworkhere.space/pull/79).
GP-07 passed immediately before merge: the three support endpoint overrides
were absent, AdSense was disabled and no TinyAdz mode was set. PR #79 merged
at 13:21:12 UTC as `754cc7b9957576e667c340e48499947a81d1bf02`, with the same
tree as the release head; merged master passed all 18 jobs and both CodeQL
analyses, each at the first attempt. Annotated tag `v0.7.0`
(`187bf4b6b4c1407d682ed64a2f6d0e372c2c9c53`) peels to the merge commit,
and the [GitHub Release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.7.0)
was published at 14:35:17 UTC.

| Application | Production deployment |
| --- | --- |
| Public | `dpl_GNgdrCTJMF1eq2yX7jTt8rLusNgk` |
| Dashboard | `dpl_F3W7A1uQoVjqkf6o61sqGE7eGKqG` |
| Reporting | `dpl_EEgh2VJScbiLwNZrGn5jMapydYdx` |

Production acceptance passed 437 of 437 checks. The first run passed 436:
its text scan matched the privacy page's sentence saying TinyAdz advertising
is disabled, not an advertising element; the scan was narrowed to markup
and the whole run repeated. Dashboard and Reporting were checked for anonymous
access denial only. Signed-in Dashboard and Reporting behavior, OAuth sign-in,
Production telemetry ingestion (stubbed), physical devices and non-Chromium
browsers were not verified.

Post-release closeout on 2026-12-12 was reported as CLOSEOUT_COMPLETE:
measured project allocation fell from 8.21 GB to 6.22 GB (1.99 GB net),
including 0.29 GB of new archives and records; 62,558 files were removed.
Twelve historical archives were verified member-by-member against original
hashes. The v0.6.1 verification environment, all refs and tags, the original
dirty checkout and 123,940 protected files were preserved according to the
operator's before/after checks. The first archive write failed without
removing its source; removal of its partial archive and manifest was logged
afterward rather than before, a recorded intent-first deviation. No tests,
builds or deployments were executed during cleanup.

Local closeout records, including the archive catalog, retirement ledger
and final verification closure, are under
`.my-dev-kit-workflow/closeout/v0.7.0/`. The hosted CI and CodeQL records
remain available independently of local installations. The root dependencies,
public Playwright browsers, current implementation index and retrieval tools
remain live. The Step 7 Production acceptance script is retained, but it is
not a sealed independent verifier. No sealed v0.7.0 manifest binds installed
local bytes. Dashboard and Reporting require lockfile-based `npm ci` before
local verification; the public build requires rebuilding, and Observer
captures require reinstalling its compatible browsers. Reconstruction is
not a claim of byte-identical historical replay. The protected v0.6.1
verifier, my-centcom registration inputs, main checkout Dashboard build
and unclassified `.switchyard-dev` remain retained; their future retirement
is a separate decision.

- Implementation candidate `639b5a663706ea5556dec758a4d08cdacd1a7313` (master
  base `cf58e4857c0dd14b020502e8633f563f593ae7f3`) passed pre-release readiness
  on 2026-12-12: clean installs; 5843 public, 283 dashboard and 164 Reporting
  tests; Windows-local browser acceptance (225 passed, 35 skipped by lane);
  no reported dependency vulnerabilities; all 18 application jobs on the
  validation ref and again on validation-only PR #78 (closed without merge); and
  CodeQL for JavaScript/TypeScript and Actions. That evidence qualifies that
  commit only.
- Limitations: authenticated Preview acceptance is not claimed (persistent
  isolated staging is not provisioned) and physical-device acceptance is not
  claimed. No matched bundle baseline exists.
- Residual obligations: DEF-02, DEF-12, DEF-14, DEF-15, DEF-16, DEF-21 and
  DEF-24 are carried forward. The DEF-21 theme-test watch stays open although
  the lane passed on the readiness candidate. Nine historical master CodeQL
  alerts (#13 to #21) remain open.
- The Volume mobile Observer lane remains natively REVIEW_REQUIRED with the
  separate planner disposition ACCEPTED_AUTHORIZED_DEPENDENT_LAYOUT_CHANGE.
- Live advertising remains disabled.

## v0.6.1 release record (2026-12-10 reconciliation)

Public application package `0.6.1`; Dashboard and Reporting retain independent
`0.1.0` versions. The maintenance source is integrated and deployed. GitHub
Release publication and final deployed acceptance are distinct records.

- Implementation readiness: `fdec7bd620d0ae75814ced5d13a06f71450e86dc`
  (R9 native 18/19; historical TinyAdz exception).
- Final release head: `26b30d861afc861c7612c814de79f86fbf54a83d`; [PR #74](https://github.com/dailephd/iworkhere.space/pull/74)
  merged to `9ad55f74359a34ca11b1ea5415c7e6e4fae8a65d`, tree `d41172edf4ab924cd137f12d140cd08ceece7a19`.
- Final PR and merged-master campaigns each passed all 18 applicable application
  jobs. CodeQL succeeded on the final PR and both language analyses on master.
  [CI evidence](CI_CD.md#v061-release-gates) records the exact runs and active governance.
- Initial v0.6.1 Vercel Production deployments were Ready on the release merge commit:
  public `dpl_Bk8SJQqdqKoGGxYuZ5fpivyQivcY`, Dashboard
  `dpl_47hdUfv7nHGJRJMq4iMcnZLZSbNV`, Reporting
  `dpl_5VxqyXgBW1KvMJoHui441Sbq7DeG`. Public and Dashboard domain aliases
  were also verified against those deployment IDs.
- Subsequent documentation-only [PR #75](https://github.com/dailephd/iworkhere.space/pull/75)
  merged at `77419d5b59a2b6a0176442f9aefd8c64e9b131c7`. All 18 PR and
  merged-master application jobs and both CodeQL analyses passed. The exact
  source difference from the release is 12 Markdown files. On 2026-12-10,
  all three new Production deployments and their domain aliases were verified:
  public `dpl_F9ALGeu4hgJNLXdNDfpRmfPAYbGB`, Dashboard
  `dpl_DFJSA52JbiNF8sRbCYaX4mCjZXvc`, Reporting
  `dpl_HMMEEBXFQZcuz38SFWBKN2nCBhRU`. This is the last observed deployed
  checkpoint, not a claim that later documentation commits cannot deploy.
- [GitHub Release v0.6.1](https://github.com/dailephd/iworkhere.space/releases/tag/v0.6.1)
  ID `475923675`, published 2026-12-09T22:45:26Z, neither draft nor prerelease.
  The independently verified annotated tag object
  `e41d123b7de4e2113d14036c8f46f35da0d0efe6` targets the original qualified
  release merge `9ad55f74359a34ca11b1ea5415c7e6e4fae8a65d`. Do not move it to
  a subsequent documentation commit.
- GP-07 passed immediately before merge: complete redacted production metadata
  (28 entries, 25 Production targets, zero hidden Production entries), no
  forbidden endpoint overrides, approved HTTPS defaults. AdSense was explicitly
  disabled and TinyAdz mode absent/default-off. Both live providers remain off.
- Dashboard Preview authentication reached the expected unavailable state;
  its database variable is Production-only. Isolated Reporting Preview
  returned fail-closed 503 without configuration. The owner authorized
  proceeding on 2026-12-09 with isolated-runtime and physical-device
  checks deferred; they were not marked passed. Full authenticated public
  Preview checklist completion was not separately recorded. The owner later
  confirmed successful authenticated Production Dashboard rendering.
- A post-deployment authenticated Reporting MCP `observability_report` call
  (24h, 2026-12-09 21:45:11 UTC) returned aggregate data successfully; monitoring
  health remains `INSUFFICIENT_EVIDENCE`. This is positive runtime evidence,
  not proof of complete monitoring or every negative authorization case.
- The maintenance ledger owns all 29
  defect dispositions, residual risks and deferred responsibilities. Lab
  0.11.1 native code-rot INCOMPLETE (exit 2, 90 findings, 612 coverage gaps)
  remains accepted with documented exception under GP-05.
- Post-publication acceptance (2026-12-10): coding-agent report
  `PARTIAL_PRODUCTION_ACCEPTANCE`, no confirmed production application defect.
  Planner accepts DEF-01, DEF-03, DEF-04 and DEF-17 as resolved. DEF-04 combines
  successful deployed single-generation evidence with hosted transition CI;
  live multi-generation transitions were not observable. DEF-03 chunk
  attribution sampled eight identifiable tools, not all 30.
- Remaining Reporting negative cases and full activity coverage: the planner
  accepts existing authorization/permission regression evidence and bounded
  production refusal checks for this release. Direct live observation of all
  cases is not claimed; do not manufacture events or disrupt credentials.
- Subsequent attended owner acceptance (2026-12-10): Vercel sign-in,
  database-backed Dashboard metrics, range selection, rendering, and Stytch
  Live sign-in and consent all PASS (owner-reported). Combined with existing
  hosted, production protection and Reporting evidence, the planner accepts
  DEF-05 and DEF-06 functional acceptance as resolved. Direct authenticated
  security-header/cache-policy inspection was not performed by the owner;
  DEF-02 retains this narrow evidence limitation. Existing qualified security
  controls are sufficient for v0.6.1 closeout; the residual is not a new
  release gate or a confirmed defect. Empty/unavailable Dashboard states are
  supported by retained controlled evidence, not induced in Production.
- Step 8 administrative closeout: **COMPLETE**, accepted 2026-12-10. The
  operator-supplied reports `v061-post-release-closeout-20261210` and
  `iworkhere-storage-compaction-20261210` both returned `CLOSEOUT_COMPLETE`.
  First pass reduced the three cleanup roots from 39.29 GB to 22.48 GB logical
  (18.80 GB allocated reduction); the subsequent whole-project compaction
  reduced 25.80 GB to 4.97 GB logical (5.26 GB allocated), with 20.11 GB
  observed additional free disk space. These are different census scopes;
  do not add their savings as if they were one measurement. Historical
  archives shrank from 16.45 GB to 0.82 GB in the second pass.
- Agent-reported preservation: published identity, all 205 refs, original
  protected user edits and worktrees, the retained current verification
  dependency closure (1,971 files at the compaction checkpoint), and
  101,683 retained historical records preserved. No verifier was rerun.
  Superseded executable environments and intentionally retired historical
  seal members cannot be restored in full; original manifests and retirement
  catalogs remain. The prior release-preparation BUILD_ID/server.js overwrite
  remains documented; structural preservation does not repair it. The agent
  classified archive members by rules and checked protected state before and
  after the compaction, not per archive. Local receipts were not independently
  inspected by the planner.
- Report roots (relative to project root, not tracked in Git):
  `.my-dev-kit-workflow/closeout/v0.6.1/` and
  `.my-dev-kit-workflow/closeout/storage-compaction-20261210/`.
  Preserve the authoritative reports, catalogs and restoration/retirement
  maps. Keep registration IWORKHERE-REG-01-R1 and the current release verifier.
  The primary Dashboard dependency installation was retired; run `npm ci`
  in `dashboard/` before its next local development task.
- v0.6.1 is closed. Ledger: 21 resolved, one reproducible nondefect, three
  external prerequisites and four residual in-progress entries. Publication,
  functional acceptance, documentation reconciliation and resource closeout
  are complete with documented limitations and deferrals. No further release
  testing, cleanup or TinyAdz qualification is authorized. Next planning
  should address the [storage lifecycle](ROADMAP.md#planned-operational-maintenance--development-storage-lifecycle)
  and staging prerequisites before another large readiness campaign.

## Historical v0.7.0 implementation audit — B6, 2026-12-11

State recorded on 2026-12-11, before readiness and release preparation. The
current release section above supersedes its status statements.

Version-state distinction: the **published and deployed product is v0.6.1**
(30 tools, 48 sitemap URLs); the **locally implemented feature candidate is
v0.7.0**; implementation completeness was determined by the B6 audit; **release
readiness is not established**. The root package version stays `0.6.1`, no tag,
release, push, pull request or deployment exists for v0.7.0, and Dashboard and
Reporting keep `0.1.0`.

- Branch `feature/v0.7.0-converter-expansion` from master
  `cf58e4857c0dd14b020502e8633f563f593ae7f3`; B6 started at
  `a1002e6488ac89cd935ec4bfc4091966ce3372e3` (source-bearing B4 commit
  `240d81a`; B5 added only tests and the plan).
- Implemented: Temperature, Volume, Area, Speed and Data Storage Converters.
  Inventory: 35 tools, seven converters, seven categories, four workflows, 53
  sitemap URLs and public titles, 47 registry titles and Guide finder nodes (39
  recommendations, eight questions, seven converter choices), 35 literal lazy
  bindings and implementation files, 17 advertising-ineligible tools and
  clipboard consumers, nine worked file examples, 13 appearances and 35
  TinyAdz-excluded routes.
- Local evidence: `npm run verify` RUN_ID `2026-12-11T21-48-06-072Z-e84bb341`
  (5843 tests), dashboard verify 283 tests, 422 ordered numerical pairs,
  telemetry acceptance 28, cross-tool journey on desktop and mobile. This is
  local validation, not hosted CI.
- Limitations carried forward: the Volume mobile Observer lane remains
  REVIEW_REQUIRED natively with a planner exception; the last complete AdSense
  lane run had one unreproduced failure (`compress-pdf`, One Dark, 390 px),
  recorded on the DEF-21 watch list; no matched bundle baseline exists.
- Outstanding: the Step 5 readiness gates in the
  plan handoff.

## Historical v0.6.1 implementation checkpoints (M0 to M9, 2026-12-08)

- Branch `feature/v0.6.1-correctness-maintenance` from the published v0.6.0
  commit `753749145d7a637973bd90d19aa564367a1bd037`. Not released, not
  release-ready, not deployed. Package version remains `0.6.0`.
- The v0.6.1 implementation plan is the
  authoritative maintenance ledger (DEF-01 through DEF-29) and sequence (M0–M9).
- M9 reconciled all 29 defects. The implementation audit is
  `PARTIAL_M9_EXTERNAL_PREREQUISITES`. Readiness has not started. The ledger
  records the open planner decisions, exact-candidate checks and external
  and production acceptance. The current independent inventory checks all
  48 sitemap URLs and their titles. The 42-entry figure describes the earlier
  core title inventory.
- M8: reconciled all seven historical advertising references, corrected
  malformed dynamic paths in the public proxy and cleared all seven lint
  warnings. Raw HTTP verified 400 in both local production modes while
  missing-resource and legacy redirect behavior passed. The historical
  One Dark reload failure recorded suspended network I/O coincident with
  host sleep. Current appearance coverage passes. Hosted and Docker verification remain open.
- Live advertising remains disabled and outside v0.6.1 activation scope.
  [Advertising prerequisites](ADVERTISING.md) and the ledger track provider
  readiness, GitHub administration and the external Kit graph correction.
  M7-R1 branch-only deployment policy and the unresolved DEF-12 investigation
  remain in place.
- M6: test reliability, CI coverage and verification integrity. Waits follow
  the application's readiness signals, unit tests ignore inherited
  configuration, every browser lane has a repository command and a hosted job,
  actions are pinned, and acceptance expectations are hand-written and
  contract-tested. Local root, Dashboard, Reporting, ordinary, telemetry,
  provider, preview, support and transition runs pass. Disposable support and
  observability database tests, the database-backed support journey, and
  Reporting permissions also pass. The container gate exposed a build-context
  issue, corrected by excluding the runner test that imports the separate apps.
  Hosted exact-candidate execution remains outstanding. No production source changed.
- M0: published repository, release and production deployment identities were
  verified; the v0.6.0 native evidence was recovered and preserved locally with
  verified hashes. Recorded gaps are listed in the plan's M0 record.
- M1 (DEF-01): missing-resource metadata is corrected in source. The root layout
  now owns only site-wide metadata, and every missing resource uses
  `buildNotFoundMetadata()`. Local production-style and preview evidence is in
  the plan's M1 record. The live production site still serves the defect until
  an authorized release deploys the correction.
- M1-R1 (DEF-07): the Age Calculator invariant sweep fell close to or past
  the 5 s timeout because of per-condition Vitest matcher overhead. It now uses
  plain test-local checks with the same 12,808 cases and invariants, plus
  negative controls. The test now takes about 0.1 s instead of 2.3–3.0 s, and
  canonical `npm run verify` passes locally (3811 unit tests). Hosted CI on the
  exact candidate has not run.
- M2 (DEF-02): the public app, Dashboard and Reporting now set response
  security headers in their own `next.config.ts`. This is source state, not
  deployed; live responses are unchanged. DEF-02 stays IN_PROGRESS because
  `script-src` still allows `'unsafe-inline'` (static pages, no nonce
  architecture), workers carry no policy, and live provider and Stytch sources
  are unqualified.
- M2-R1 (DEF-02): each application's `src/proxy.ts` now sets a document policy
  with a fresh per-request nonce. Script sources have no `'unsafe-inline'`, and
  the public app's have no `'unsafe-eval'`. Every page is rendered per request.
  Workers run under their own policy, and the HEIC worker uses `heic-to/csp`.
  This is source state, not deployed. DEF-02 stays IN_PROGRESS for the live
  provider and Stytch qualification and production verification. M5 recorded
  the common worker-policy disposition.
- M2-R2 (DEF-28): automated browser acceptance is provider-isolated. A
  loopback deny-by-default proxy on every test browser and a browser-side
  boundary of exact local doubles mean no lane contacts a live provider, and the
  served build is checked against the lane before tests run. Default-off,
  AdSense, TinyAdz, combined, preview, support and worker/offline lanes pass
  locally with zero network-boundary attempts. Test and documentation changes
  only. The Docker-dependent support journeys and Reporting `test:permissions`
  pass against disposable PostgreSQL.
- M2-R3 (DEF-05, DEF-06): authenticated production acceptance is reconciled.
  - Reporting MCP: two authorized `observability_report` reads (24h and 7d)
    succeeded in production through an existing authenticated connection
    (planner-observed, 2026-12-06). DEF-06 is IN_PROGRESS. Still open:
    production negative authorization cases, coverage of all 30 tool
    identities, and acceptance of the deployed v0.6.1 candidate.
  - Dashboard: DEF-05 stays BLOCKED_WITH_EXACT_EXTERNAL_PREREQUISITE, pending
    an attended Vercel SSO sign-in.
- M3 (DEF-03): catalog metadata is separated from tool implementation loading.
  `registry.ts` holds metadata only, and `componentRegistry.client.tsx` binds each
  of the 30 ids to a lazily loaded implementation. Home, Discover, category and
  other non-tool pages no longer receive tool code (median decoded JavaScript on
  non-tool routes fell from 770,547 to 548,614 bytes); each tool route receives
  only its own. The worker bootstrap limitation (DEF-02) is unchanged. Local state,
  not deployed. DEF-03 is IN_PROGRESS pending hosted verification.
- M4 (DEF-04): offline caching is deployment-generation aware.
  - Every `npm run build` creates one immutable offline generation, compiled
    into server code. Documents send it as `x-offline-generation`, and the
    route-served `/sw.js` (replacing `public/sw.js`) embeds it.
  - The only cache is `iworkhere-shell-g1-<generation>`. Documents are stored
    only for their own generation and with a coherent nonce policy.
  - The worker no longer calls `skipWaiting` or `clients.claim`: a new
    deployment waits for the previous deployment's tabs to close, then
    retires older caches by install order.
  - Two-generation browser transitions with real artifacts pass, as do 13 unit
    and 2 browser negative controls. Local state, not deployed. DEF-04 is
    IN_PROGRESS pending hosted verification and deployment.
  - Canonical verify and the container gate pass on the committed source.
  - The container gate exposed DEF-29: the sitemap inventory test could not
    parse the M3 registry shape. The test oracle is corrected; DEF-29 is
    IN_PROGRESS pending hosted CI.
  - The DEF-02 per-worker policy item is recommended
    NOT_A_DEFECT_WITH_REPRODUCIBLE_EVIDENCE; DEF-02's provider and production
    obligations remain.
- M5 (DEF-11, DEF-14): one shared clipboard result lifecycle.
  - `src/component/tool/useClipboardResult.ts` owns the native write and its
    outcome for all 12 copying tools. Only the latest attempt for the result
    still shown by a mounted tool may change the copy feedback or report
    telemetry. Telemetry stays content-free.
  - Each tool keeps its payloads, labels and messages. Intentional
    harmonization: Markdown and HTML now report the fixed copy failure; Hash,
    Password and UUID no longer report stale failures; the JSON formatter no
    longer reports the raw exception.
  - Hook, all-consumer and browser lifecycle tests pass, including negative
    controls against the pre-M5 consumers. Visual output is unchanged from the
    pre-edit snapshots. Non-tool routes ship identical JavaScript.
  - DEF-11 is IN_PROGRESS pending hosted CI. DEF-14 is
    BLOCKED_WITH_EXACT_EXTERNAL_PREREQUISITE: physical iPhone and Android
    devices and an authorized HTTPS candidate deployment. Viewport emulation
    passes and is supplementary only.
  - The DEF-02 per-worker policy item is NOT_A_DEFECT_WITH_REPRODUCIBLE_EVIDENCE.
- Open obligations include live and deployed security verification (DEF-02)
  and hosted execution of the configured enabled-mode lanes (DEF-20).
  Environment-sensitive tests (DEF-27) have passed with M6's isolation.

## v0.6.0 source baseline — Time & Everyday Calculators

- Public application package `0.6.0`. Dashboard and Reporting remain `0.1.0`.
- Inventory: 30 registered utilities in seven categories (three Time, two Math),
  48 canonical sitemap URLs, 42 page-title entries, 42 Guide finder nodes, four
  workflows, twelve advertising-ineligible tools and nine file-value examples.
- Pre-release readiness passed on 2026-12-05 for the implementation commit
  `25f1f52280bac9f775b3bcff0e7bcb76b0d5b6a9`: nine hosted
  workflows and twelve jobs, including the database, container and
  reporting-permission gates, plus the local audit. The first local browser run
  had one network-buffer failure that passed on an isolated rerun.
- That evidence belongs to that commit. The release-preparation commit changes
  version metadata and documentation and needs its own pull-request and merged
  `master` checks.
- GitHub Release, tag and deployment identities are verified separately.
- CodeQL is not configured; it is not applicable and is not claimed as passed.
- Deferred: shared client-bundle growth (+36,956 decoded bytes per route),
  route-specific component loading, workspace-associated build overhead, shared
  clipboard behavior, Age Calculator test duration, the historical Merge PDF
  timing failure, seven broken links in an earlier AdSense report, missing
  security headers, physical mobile keyboard verification, the deprecated
  Node 20 action-runtime warning and benchmark and validation-worktree cleanup.

## Numbered release — v0.5.0

The [v0.5.0 GitHub Release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.5.0)
was published on 2026-12-03 at annotated tag target
`a60dbddca9fba5a1d514f975bdcc5af53cfab151`. The preceding v0.4.4 numbered
release was published on 2026-11-28. These GitHub records do not establish
current Vercel deployment identity, health or live advertising activation.

## v0.6.0 local candidate — R1-C1 pre-release correction, 2026-12-05

Historical record of the candidate before readiness.

- Published application: v0.5.0. Package version: `0.5.0`. v0.6.0 is not
  released, pushed or deployed.
- The committed candidate `0f0b89760482494ecb8f9066915afc44d4bc7672` was
  rejected by the local pre-release audit (`unresolved findings`).
- Corrected: browser specifications that still expected the v0.5.0 inventory
  (27 tools, 45 sitemap URLs), including three missing journey owners.
- Corrected: development-only dependencies `cross-spawn` 7.1.2
  (GHSA-w3gc-668g-rf8f) and `minimatch` 11.0.10 (GHSA-3924-r96c-gp9w) through
  scoped overrides in all three applications. Production resolutions are
  unchanged.
- Production source is unchanged from the rejected candidate. The replacement
  commit identity is recorded in the local R1-C1 readiness handoff.
- Pending: the complete readiness audit on the replacement commit, including
  Docker-backed database, container and permission gates, nine hosted workflows
  and a preview-deployment control decision.
- CodeQL is not configured for this repository; it is not applicable and is not
  claimed as passed.

## v0.6.0 local candidate — B5-R1 correction, 2026-12-05

Historical record of the then-uncommitted candidate.

- Published application: v0.5.0, release commit
  `a60dbddca9fba5a1d514f975bdcc5af53cfab151`. Package version: `0.5.0`.
- Local branch `feature/v0.6.0-time-math-calculators` at `f2c058b7b2aec53b925b4eee83f2355d971cb05f`
  plus an uncommitted tree. HEAD alone does not identify the candidate; the
  complete file-hash identity is in the local B5-R1 `candidate-identity.json`.
- Implemented: Timestamp / Date Converter, Age Calculator, Percentage Calculator
  and the Time Arithmetic long-result containment correction (B1-F1).
- Architecture checkpoint and B4-R1 diagnostic accepted:
  `CONTINUE_WITH_TARGETED_FOLLOWUP`. Planning authority:
  commit `5cd565cf45742bdd736b537239834691a751807b` (content reconciled, not merged).
- B5: documentation reconciled; product source, tests, dependencies and
  configuration unchanged. Its verdict and run identities are in the local B5
  report.
- B5-R1: both Percentage Calculator operands request the text keyboard
  (`inputMode="text"`) so a minus key is available; the two stale inventory
  documents are corrected. Results are in the local B5-R1 report.
- Next: a separately authorized exact-candidate commit, then pre-release
  readiness.
- Pending: pre-release readiness, release preparation, publication. Hosted CI,
  CodeQL, container, database, support and full browser gates have not run for
  this candidate. Local tests do not verify any production deployment.
- Deferred, not implemented: shared client-bundle scalability (+36,956 decoded
  bytes per route), the unexplained workspace-associated Turbopack build
  overhead, shared clipboard behavior, and benchmark-resource cleanup.
- Test history: a Merge PDF limit timing failure under 4 workers passed on
  canonical reruns; its precise cause was not established. Advertising journey
  timing failures were corrected in test code only.
- Unverified: the keys shown by physical mobile virtual keyboards.
- The separate v0.5.1 work remains excluded and TinyAdz stays off.

## v0.6.0 planning checkpoint — 2026-12-03

Historical status at planning: feature and behavior design specified; implementation not started.
The implementation plan records the
three-tool scope, architecture, integration and tests, and the post-catalog
measurement contract. Bounded my-dev-kit 1.16.1 retrieval inspected the clean
v0.5.0 release source at `a60dbddca9fba5a1d514f975bdcc5af53cfab151`.
The evidence is sufficient for planning, not runtime acceptance. The local
architecture retrieval report records retrieval and filesystem deviations;
no clean execution-compliance or implementation verdict is claimed.

B1 implementation checkpoint (local, uncommitted): Timestamp / Date Converter is
implemented on `feature/v0.6.0-time-math-calculators` with its calendar
primitive, registry, category, Guide, Guide finder and icon integration, unit
tests and three v0.6.0 browser specs. Its acceptance verdict and run identities
are recorded in the local B1 implementation report.

B2 implementation checkpoint (local, uncommitted): Age Calculator is
implemented on the same branch with its domain module, client UI, registry,
final three-tool Time category, Guide (including the converter's reciprocal
related link), Guide finder, icon, regenerated reporting identity, unit tests
and browser coverage, without changing the calendar primitive. Its acceptance
verdict and run identities are recorded in the local B2 implementation report.

B3 implementation checkpoint (local, uncommitted): Percentage Calculator is
implemented on the same branch with a private exact-decimal domain module
(native BigInt under the ES2017 target, no floating-point fallback), client
UI, registry, final two-tool Math category, Guide, a Math question in the Guide
finder, percent icon, regenerated reporting identity, unit tests and browser
coverage, without changing the general Calculator. Its acceptance verdict and
run identities are recorded in the local B3 implementation report. At that
point B4 had not started.

B4 and B4-R1 checkpoint (2026-12-04): the planner accepted the agent-reported
`PASS_B4_READY_FOR_B5`. The original build medians of 18.13 s (v0.5.0) and
30.31 s (candidate) remain recorded. Matched rounds gave median paired
differences of +2.175 s for candidate versus v0.5.0 source in clean worktrees
and +6.915 s for the implementation worktree versus its clean equivalent. No
material source-attributable build regression was demonstrated; the exact
workspace mechanism is open. Raw local artifacts were not independently audited
by the planner.

Earlier next action (completed by B1-F1): B1-F1 — bounded Time Arithmetic long-result containment correction before Timestamp / Date Converter implementation. P0-R1 reported Observer executable positive and negative controls qualified, restored positive PASS, and 50/52 dark-theme checks passing. The two failures expose an existing 320 px long-duration result-panel overflow, also present in Original Light. No correction has yet been implemented. The updated implementation plan specifies the protected behavior, limited file scope and mandatory regression/recheck. Preserve the immutable historical evidence and current catalog. P0-R1 reported residual filesystem deviations; do not claim full compliance. The local documentation baseline was reported clean at `6523686`; remote master remains separate. v0.5.1 remains excluded and TinyAdz off. No version bump, remote integration, release or deployment is authorized here.

## Application inventory

The public application package is `0.10.0` and uses Next.js 16.4.6, with 45 tools,
eight categories, 13 converters, 64 canonical sitemap URLs and 27 explicitly
advertising-ineligible tools (see [current state](#current-state-v0100)).
The v0.8.0 catalog had 40 tools in seven categories and 58 sitemap URLs.
The v0.7.0 catalog had 35
tools (seven converters) in seven categories, 53 sitemap URLs, 47 registry
titles, 47 Guide finder nodes (39 recommendations) and 17 advertising-ineligible
tools. The paragraphs below describe earlier catalogs.
Dashboard and Reporting are independent applications at `0.1.0`.

The released v0.5.0 catalog contains 27 tools, including nine Developer and five
Text tools, across seven categories, with 45 canonical sitemap URLs. The v0.6.0
source adds Timestamp / Date Converter and Age Calculator in
Time and Percentage Calculator in Math: 30 tools, seven categories, three Time
tools, two Math tools, 48 sitemap URLs and a 42-title contract covering tools,
categories and five core pages. Its Guide finder has 42 nodes (eight
questions, 30 tool recommendations and four workflow recommendations); twelve
tools are advertising-ineligible.
See [tool contracts](modules/Registry.md#v050-utility-contracts) and the
[roadmap](ROADMAP.md).

The integrated readiness candidate passed desktop and mobile browser
acceptance, both frozen Home Observer checks, and hosted container and
database validation. The support database job covers the smoke and full
submission journey using disposable infrastructure. See [testing](TESTING.md).

TinyAdz was retired in v0.10.0 and AdSense remains disabled. The v0.5.0 Step 9
review found AdSense script persistence on its original candidate. The correction
reuses the existing advertising navigation boundary to separate AdSense
documents from protected routes. See [advertising](ADVERTISING.md).

Contact delivery on Vercel is restricted to Production. Public Previews use
Standard Protection; Contact delivery variables target only Production.
Production security-header hardening is tracked separately.

## Production and publication checkpoint — 2026-11-18

At this checkpoint the public application package and lockfile were 0.4.4. PR #49 merged the
release source at f9b6723. PR #51 then deployed the sitewide refresh at
f8407b8, including the searchable Home, four working browser-local workflows,
the Guide finder and 36 canonical URLs. The historical local candidate
checkpoints below describe how that work began.

- **A1 (PR #53, c73b34d):** the tool page frame owns the tool-open event.
  Query updates and duplicate child emissions no longer inflate new opens.
  Historical counts were not rewritten.
- **A02 (PR #54, a1181a0):** Calculator expression edits and Clear use
  same-document URL replacement. Production offline and sharing checks passed.
- **F-01 (PR #55, 216be0c):** the Guide finder recommends destinations without
  opening or processing files. Its copy acknowledges routine site analytics
  and links to Privacy.
- **A3:** the isolated appearance-test patch passed validation and remains
  unintegrated. The deployed PR #51 appearance system and the A3 patch are
  separate changes.
- **Security (PR #69):** public Next.js 16.4.5 is live at
  `7cf08372f2772f53076a61d0db44819b7e12b992`. All 15 PR checks and nine
  post-merge workflows passed. Desktop and mobile production smoke passed.

The three Production deployments at that SHA are public
`dpl_BmaBcdWEv3HPq2KtcaJbAFrMq96z`, dashboard
`dpl_HLXQxpZcqFiiGBTx7DPjCmdBCQ7j`, and reporting
`dpl_GDStdvTAtYhLgeLrYUTyRnixz9aU`. The protected dashboard and aggregate
reporting service use separate readers of the existing Neon observability
database. Stytch Live and authenticated ChatGPT reporting are operational.
All seven ranges passed live acceptance. See [observability](OBSERVABILITY.md).

- **Security (PR #70):** the independently deployed dashboard moved from
  Next.js 16.3.8 to 16.4.5 (GHSA-673q-mjm6-r5xr and related advisories).
  Merged as `bcdd7de5051e3fcdd86cbb37fdb85b068caaf4f1`; all PR and
  post-merge workflows passed; dashboard `dpl_H9gkSdUqM8g1tRy2fUNLbef4xoZA`
  is Ready and the operator confirmed authenticated Overview and Support.

Automatic operational health collection is deferred as nonblocking.
The collector and manual execution remain available. Current health is
`INSUFFICIENT_EVIDENCE`. October 5 and October 15 are not demonstrated
losses of event-bearing rollups.

**November 18 version checkpoint:** The public application was version 0.4.4. The dashboard
and reporting packages remain private applications at version 0.1.0. At the
November 18 checkpoint, v0.4.3 was the latest numbered GitHub Release and no
v0.4.4 tag or release had been observed. The v0.4.4 source, numbered release,
and Production deployments are separately identified. The dated deployments
above apply to their recorded commits. See the [changelog](../CHANGELOG.md)
for cumulative v0.4.4 scope. The v0.5.0 allocation was future work at that checkpoint.

## A02 Calculator offline reliability (historical local checkpoint)

Calculator opts into same-document URL replacement in the existing query owner,
avoiding server/RSC navigation on expression edits. Desktop/mobile regression
coverage exercises warmed controlled-worker offline edits, evaluation, C reset,
invalid recovery, reconnect, online sharing/direct load and history, with cache
and telemetry privacy assertions. A1's composed telemetry regressions remain in
place. At this checkpoint the correction was local. PR #54 subsequently merged and deployed it, as recorded above.

## Historical sitewide redesign candidate (Prompts 1-8V; Prompt 9 audit) - 2026-10-31

Status: IMPLEMENTED ON THE LOCAL CANDIDATE, UNRELEASED, UNCOMMITTED, NOT DEPLOYED. Branch `feature/homepage-colorfield-refresh`, application version `0.4.4`. This supersedes the 2026-10-28 Colorfield status below: Home is now the searchable 18-tool catalog without featured-task or workflow cards, `/workflows` hosts four working browser-local workflows, `/guide` is an interactive finder (legacy `/guide/<slug>` URLs redirect with HTTP 308), the sitemap lists 36 canonical URLs, and seven palettes resolve to 13 appearances with art-directed (not color-only) themes. Prompt 8V closed as PASS_WITH_NOTES (its image review was by appearance sheets, not 428 individual images). The final Prompt 9 acceptance verdict, with its run IDs and open notes, is recorded only in `.my-dev-kit-workflow/tmp/sitewide-nine-prompt/p09-report.txt`. Home category boards were restored to one column at every width on 2026-10-31 after another session had introduced two columns; the outcome of that correction is recorded in `.my-dev-kit-workflow/tmp/sitewide-nine-prompt/p09-correction-report.txt`. This entry does not claim a release, a version bump, hosted CI, container, database, Firefox or Safari validation.

## Homepage Colorfield design decision — 2026-10-28

Status: approved visual direction, **NOT IMPLEMENTED**. On the dedicated documentation branch `design/homepage-colorfield-20261028`, the user approved adapting the existing category-based homepage to the colorful Colorfield 03 concept. The next bounded implementation removes displayed tool/category totals, moves search and the complete icon/name/description catalog ahead of featured examples and guides, and introduces a coral introduction plus strong per-category pastel panels. This is not a new catalog release or permission to change the v0.5.0/v0.6.0 roadmap. The exact visual and validation contract is in [DESIGN.md](DESIGN.md#approved-homepage-colorfield-adaptation--2026-10-28), with component boundaries in [HomeClient.md](components/HomeClient.md). The current Production homepage is unchanged until a later validated implementation and authorized deployment. Local candidate update (2026-10-28, uncommitted, not deployed): DM Sans typography, unified featured/guide cards and palette-coherent Dark homepage roles are implemented on `feature/homepage-colorfield-refresh` and await user visual review.

## v0.4.4 release source and validation — 2026-10-28

Status: IMPLEMENTED AND EXACT-SHA RELEASE-PREPARATION VALIDATED. GitHub Release and Vercel Production outcomes require separate verification.

The v0.4.4 implementation scope and release-facing documentation are reconciled
on `release/v0.4.4`. The CalculatorTool React Hooks lint violation was fixed by
guarded render-time synchronization of external query expressions while
preserving local editing and result state. Its focused regression tests,
typecheck, lint and `npm run verify` pass. The complete default-off browser run
passed (854 passed, 6 mode skips); the production-container run passed; preview
denial passed (6 passed, 2 mode skips); and enabled advertising passed with
stubbed Google endpoints (4 passed, 4 mode skips). Both production and full npm
audits report zero vulnerabilities. No install scripts were approved.

The release-preparation candidate `f6bee013b8cafa3253f568128be94e192a791ea6`
was committed and pushed on `release/v0.4.4`. Eight GitHub Actions workflows
and nine required jobs passed on that immutable SHA through PR #49. A later
release-documentation commit requires validation at its own SHA before merge;
the merged `master` commit also requires its own checks. Production deployment,
GitHub tag, and GitHub Release must each be verified from their actual records.
Live advertising activation and AdSense submission are not part of this release.

The 2026-10-28 draft PR triggered Vercel preview deployments contrary to the
release-preparation no-deployment condition. The main preview was canceled;
the observability preview reached READY and was reportedly removed, but its
removal was not independently proven at the reconciliation checkpoint. Historical
policy compliance remains FAIL; the project owner accepted a one-time exception
for those specific non-production previews. This does not waive future
preview or production deployment controls. The v0.5.0/v0.6.0 roadmap is
unchanged. The existing local preparation report remains the historical
validation and incident evidence authority:
`.my-dev-kit-workflow/tmp/v0.4.4/release-prep/release-prep-report.txt`.

## Immediate v0.4.4 planning checkpoint — 2026-10-26

Status: PLANNING COMPLETE; APPLICATION IMPLEMENTATION NOT STARTED by this update.

Inspected source: master at 59396b224157ad290e768c7f70998a9c947bda42.
The application package remains 0.4.3; the dashboard remains 0.1.0.
The v0.4.3 GitHub Release was separately verified as published on 2026-10-21;
later master maintenance is not assumed to be a new numbered release.
Historical v0.4.3 identity (verified against Git and GitHub on 2026-10-28, ported from the
open PR #41): the annotated tag `v0.4.3` (tag object `7dd9e1457b0b961b2b97f4da76dff5145af21bb7`)
targets commit `da1c6b48f2319ffa85f17b725d958980eabc7235`, the PR #40 merge commit on `master`
(merged 2026-10-21T19:10:09Z); the GitHub Release was published 2026-10-21T19:28:44Z. The release
tag, the merge and the source Vercel deployed are distinct facts: this check did not verify
which source production serves.

The immediate next scope is v0.4.4 — Site Quality & Search Recovery,
before the unchanged v0.5.0/v0.6.0 catalogs. All nine new priorities are included
now, with browser-title restoration first. The [dated quality audit](reports/ADSENSE_QUALITY_AUDIT_2026-10-26.md)
records the evidence and limits; the plan specifies exact owners, paths,
six implementation batches and acceptance gates.

Planning refresh on 2026-10-27 confirmed that master remains at the inspected
commit and reread the official Google guidance. The corrected plan explicitly uses
C:/Users/daile/Projects/iworkhere.space, selects DIRECT_IMPLEMENTATION for
Batches 1-5, and includes the advertising-versus-content layout check. The
October 26 HTTP observations below have not been relabeled as new measurements.

Source findings include the uniform browser-title contract and incorrect
signed calculator arithmetic currently preserved by a guide test. The source
already contains 18 tools/guides, seven category guides, five measured
examples and the existing trust pages. Live HTTP checks on 2026-10-26 found
30/30 sitemap pages reachable with canonical URLs and index/follow metadata;
all 30 HTML titles were iworkhere. The invalid-route probe returned 404/noindex.
These HTTP observations do not identify the production deployment SHA.

This update changes planning documentation only. It does not claim application
fixes, four new guide pages, nine file examples, 35 deployed URLs, a new package
version, release, deployment, ad activation or review submission. Real search
query/traffic and field-performance data were unavailable. The next action is
the detailed plan's implementation preflight, starting with title recovery.

Preserve the current fixed header, document-flow footer and approved About
copy. The title statement in the October 24 snapshot below remains a description
of current code until v0.4.4 implements the explicit new requirement.

## v0.4.4 Batch 3 implementation checkpoint — 2026-10-27

Status: LOCAL COMMIT WITH CONTAINER GATE DEFERRED. The package remains 0.4.3. No
push, release, deployment, ad activation or AdSense change. This is not release
readiness: `npm run test:container` was not run (Docker daemon unavailable) and
must pass for the final candidate before release.

Implemented on `feature/v0.4.4-site-quality` after Batch 2 (6706c50):
a preview guard in `adsenseEnabled` (optional deployment-environment argument,
passed from `process.env.VERCEL_ENV` at the server `AdSenseEligiblePage` gate),
a rewritten `public/sw.js` (cache `iworkhere-shell-v0.4.4`, network-first clean
HTML, allowlisted static prefixes only, owned-cache eviction), and the Privacy
caching sentence and date (October 27, 2026).

Evidence: unit 1,892 passed (verify, default-off); preview-denial E2E 8 passed,
2 skipped by mode; controlled enabled ads E2E 4 passed, 4 skipped by mode;
service-worker E2E 12 passed. The favicon test decoded the unversioned
`/favicon.ico`, which fails under the shared fixture's Playwright routing
independent of the worker (the old broad cache had masked it); it now decodes the
versioned href from the page's icon link. Complete default-off E2E after that
fix: 768 passed, 6 skipped by mode, 0 failed. Container gate not run (Docker
daemon unavailable). Merge/Split/HEIC Batch 2 coverage evidence remains an open gap.

## Historical site chrome — 2026-10-24

The header is fixed to the top of the viewport with no Show/Hide navigation mechanism, and the footer is ordinary document-flow content at the end of the page. `FooterViewportControl` and the `--footer-clearance` variable are removed; `HeaderViewportControl` keeps only the fixed placement and measured height footprint. Every page has the browser title `iworkhere`, About is the last primary navigation link, and the default appearance remains Violet & Graphite with System mode. Visitor-facing copy was reviewed across the public pages and all 18 tools. Earlier retractable-chrome and fixed-footer notes are historical.

## Current v0.4.3 Production verification snapshot - 2026-10-21

APPLICATION_VERSION: `0.4.3` (root package remains private; independent dashboard: `0.1.0`).
COMPLETED_RELEASE_PR: #39, merged to `master` at `854477488ca5dddad9a47cc4a5036b3fba1bbf37`.
MASTER_CI: 8/8 workflows and 9/9 required jobs passed on that exact SHA. Workflow runs: Build `39639751144`, Container `39639751053`, Dashboard `39639751074`, E2E `39639751158`, Lint `39639751128`, Observability database `39639751178`, Test `39639751088`, Typecheck `39639751123`.
PRODUCTION_DEPLOYMENT: `dpl_F2KcjMqiiAz1WkAupbMtuGWvo8zN`, READY, source `854477488ca5dddad9a47cc4a5036b3fba1bbf37`.
PUBLIC_ROUTE_ACCEPTANCE: PASS for homepage, health, About, Contact, Privacy, Discover and sitemap; 30 canonical URLs, 18 utilities across seven populated categories.
PUBLIC_EXAMPLE_ASSETS: 13/13 returned HTTP 200.
CONTACT_PRODUCTION: VERIFIED on 2026-10-21. One authorized `POST /api/contact` returned HTTP 200 (`{"ok":true}`) at `2026-10-21T17:42:59Z`; provider acceptance PASS and inbox delivery verified. Sender: `contact@iworkhere.space`; recipient: `dailephd@gmail.com`; Gmail message ID: `1a15f8f2e86d258d`. SPF and DKIM passed; Reply-To was `dailephd@gmail.com`.
PRODUCTION_FIREWALL: Verified enabled and published for `POST /api/contact`; 5 requests per 300 seconds per client IP, exceeded-limit action HTTP 429.
REPORT_ISSUES: default-off. ADVERTISING: default-off.
RELEASE_PUBLICATION: GitHub tag and Release publication are distinct verification steps; consult GitHub records for their current state.

The following release-preparation checkpoint is retained as historical evidence.
Its pending and unverified statements describe the state before PR #39 merged
and before Production Contact was configured and tested.

## Historical release-preparation checkpoint - 2026-10-21

DEFAULT_BRANCH: `master`.

RELEASE_BRANCH: `release/v0.4.3`.
RELEASE_WORKTREE: `.my-dev-kit-workflow/worktrees/v0.4.3-release-prep`.
RELEASE_PREP_BASE_SHA: `73a4998c93ccb8809ea9541516f278a36c4e905e`.
ROOT_APPLICATION_VERSION: `0.4.3` (independent dashboard: `0.1.0`).

VALIDATED_SOURCE_SHA: `73a4998c93ccb8809ea9541516f278a36c4e905e`.
The candidate passed the documented checks.
READINESS_EVIDENCE: eight hosted workflows and nine required CI jobs passed. The Observability database workflow's initial PostgreSQL image pull failed externally; its permitted retry passed. Local readiness evidence and reports are described in [TESTING](TESTING.md). These historical results do not validate the release-preparation commit.

V0_4_3_BATCH_COMPLETION: all five approved batches are complete; the frozen plan and later version scopes are unchanged.
LOCAL_VALIDATION_EVIDENCE: historical candidate reports recorded `npm run verify` with 1,803 tests passed, public E2E with 758 passed and 4 skipped, support-enabled E2E with 128 passed, advertising-enabled E2E with 4 passed and 2 skipped, support full-stack E2E passed, and container validation passed. These results predate the release-preparation commit; current Step 6 run IDs are reported separately.
RELEASE_PREPARATION: completed locally on `release/v0.4.3`; the release-preparation commit has not passed hosted CI.
GITHUB_RELEASE: v0.4.3 publication is not recorded by this checkpoint.
PRODUCTION_DEPLOYMENT: deployment source identity and live service state require separate Vercel verification.

CONTACT_PRODUCTION_ACTIVATION: PENDING. `RESEND_API_KEY`, `CONTACT_FROM_EMAIL`, `CONTACT_TO_EMAIL`, a verified sending domain, authorized inbox delivery, production rate limiting for `POST /api/contact`, and deployment identity remain unverified. No production credentials were configured and no real email was sent.
REPORT_ISSUES_PRODUCTION_ACTIVATION: default-off unless `NEXT_PUBLIC_SUPPORT_ENABLED=true`; no production activation is claimed.

## v0.4.2 planning record - 2026-10-14

At this planning checkpoint, the immediate patch was recorded as: v0.4.2 — User Feedback & Retractable Site Chrome.
The patch plan and corresponding
[roadmap scope](ROADMAP.md) specify durable anonymous issue/suggestion intake,
private triage and notifications, a retractable out-of-view header and a
viewport-fixed retractable footer. At the 2026-10-14 planning checkpoint, this was a planning change only; no
patch implementation, support schema migration, provider activation, CI evidence,
GitHub Release or public deployment had then been claimed.

Planning prerequisites are now integrated: documentation PR #33 was merged to
`master` in `a2ba480df167a1b3437727b45451aba8f6011c0e`, and the v0.4.2
planning PR #34 was merged in `5711a21a8d5d09b8a88ea784326def336e1ace1a`.
The planning documents defined scope and do not by themselves constitute implementation evidence. The next catalog expansion remains frozen v0.5.0; v0.4.2 does not replace that scope. The v0.4.1 publication facts above remain historical.

## v0.4.2 release and production activation status — 2026-10-20

APPLICATION_SOURCE_AND_PACKAGE_VERSION: `0.4.2` (independent dashboard: `0.1.0`).
GITHUB_RELEASE: `v0.4.2`, published 2026-10-20 after the release PR and exact-SHA
master validation passed. The v0.4.1 release facts above remain historical.
PRODUCTION_DEPLOYMENT: tracked separately from GitHub release publication; see
[deployment status](DEPLOYMENT.md).

Implemented in the validated source: the anonymous report vertical slice (global entry, accessible dialog, nine categories, strict API with a 16 KiB
cap, origin and Turnstile checks, durable idempotent `support` schema, independent outbox jobs with leasing, retry and dead-letter,
private GitHub issue and Resend adapters, protected dashboard `/support` views, dedicated database roles, retention and deletion
functions); the retractable header; and the fixed, collapsible footer. Contracts live in [API](API.md), [SCHEMA](SCHEMA.md),
[architecture](architecture.md), [DESIGN](DESIGN.md) and [database/support/README.md](../database/support/README.md).

Validation recorded locally (evidence by stage, not a combined count for the final source): Batch 1 reported 1,508 unit tests,
85 support-database assertions, 24 dedicated support browser checks and passing dashboard and container validation. The Batch 4
public-mode Playwright run reported 594 passed, 0 failed and 2 skipped; the skips are existing advertising-enabled scenarios that
the public test configuration cannot exercise. Earlier container runs showed intermittent `ERR_NO_BUFFER_SPACE` failures before later
passing; the cause is not shown to be fixed. See [TESTING](TESTING.md).

PRODUCTION_ACTIVATION_REQUIREMENTS (not verified): Neon support schema and role provisioning; private GitHub support repository and token;
verified Resend sender; production Turnstile keys; Vercel Firewall rules for `/api/support/report`; a 15-minute delivery schedule
(`vercel.json` still schedules only daily observability maintenance); dashboard support credential and Vercel Authentication check;
legal approval of `/privacy` copy and retention (`SUPPORT_RETENTION_ENABLED` defaults off); a synthetic end-to-end report; and
physical iOS/Android keyboard and safe-area checks. The public report entry stays off unless `NEXT_PUBLIC_SUPPORT_ENABLED=true`.

ACCEPTED_RESIDUAL_SECURITY_RISK: `source-map-js` 1.2.1, GHSA-68fv-2mgg-jv7q
(HIGH). This transitive dependency is used by build-time tooling; the reviewed
repository exposure analysis found no attacker-controlled source-map path and
no copy in the examined standalone runtime artifact. Patched version 1.2.2 is
available, but dependencies were not changed because the exact-SHA readiness
audit accepted this pre-existing finding as nonblocking. No repository security
policy requiring remediation was found. Reassess separately if the dependency
path or deployment artifact changes.

## Historical v0.4.3 implementation candidate checkpoint — 2026-10-21

This records the implementation-candidate state before release preparation. The planning record remains historical evidence of the original product decision. The candidate added no new tools and did not change the frozen v0.5.0/v0.6.0 catalog scope or proposed converter waves. At this checkpoint, production Contact, Search Console evidence, AdSense acceptance and live deployment remained unverified; later operational evidence is recorded at the top of this file.

## v0.4.1 released UI and category changes — 2026-10-11

The release incorporates the populated-category homepage and Calculator
keyboard `=` behavior from superseded PR #30, adds six palettes to the
existing appearance owners, and migrates `everyday` to `converter` (public
label **Converters**). Length and Weight remain converters; QR Code Generator
moves to Developer. Existing tool URLs are unchanged, and
`/category/everyday` permanently redirects to `/category/converter`.
PR #29's v0.4.0 status corrections were reconciled into the release. PR #31's
integrated source and PR #32's release preparation were merged as the
v0.4.1 release lineage; historical reports and frozen source acceptance
remain separate from current release status.

## AdSense remediation and Le branding source integration — 2026-10-10

PR #28 merged the accepted changes from PRs #24–27: F-01 privacy policy,
F-02 advertising eligibility, F-03/A-01 utility guides and Slugify
accessibility, and Le branding/icons. Prior local verification and browser
acceptance remain evidence for that implementation; route-specific Observer
acceptance remained REVIEW_REQUIRED. The merge does not establish current
Vercel deployment or enable advertising. AdSense approval and publisher/legal
review remain external and unverified. See [local validation report](reports/adsense-f03-a01-local-validation.md).

## v0.3.1 released and publicly deployed — 2026-10-06

TARGET_VERSION: 0.3.1 — Vercel Web Analytics

PACKAGE_VERSION: 0.3.1

V0_3_1_IMPLEMENTATION: COMPLETE

IMPLEMENTATION_SHA: `3d0dc49a9f850f35f4b75709aa8cffa50768c49d`

DOCUMENTATION_RECONCILIATION: COMPLETE

PRE_RELEASE_READINESS: PASS

RELEASE_PREPARATION: COMPLETE

RELEASE_PREP_SHA: `f0b26c00852fe048cb15839ddfc59504a8453de4`

V0_3_1_PR: #10 — MERGED

MERGE_METHOD: MERGE COMMIT

V0_3_1_RELEASE_MERGE_SHA / LAUNCH_PRODUCTION_SOURCE_SHA:
`2c8c1dec611b228a73137c5ee8ae0a5cd60caab0`

V0_3_1_GITHUB_RELEASE: `v0.3.1` — PUBLISHED

PRODUCTION_DEPLOYMENT: COMPLETE

VERCEL_PROJECT: `iworkhere-space`

V0_3_1_LAUNCH_DEPLOYMENT:
`dpl_67zHEP485iQtHBiM4VNPaURo4iw6`

PUBLIC_DOMAIN: https://iworkhere.space

The SHA and deployment above identify the validated v0.3.1 launch event. Later
documentation-only commits on `master` may cause Vercel to create equivalent
production deployments with newer Git SHAs; those are not new product releases
and do not invalidate the v0.3.1 launch record.

VERCEL_WEB_ANALYTICS: LIVE

PRODUCTION_FLAG:
`NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED=true` — Production only

PREVIEW_ANALYTICS: OFF

DEVELOPMENT_ANALYTICS: OFF

LIVE_ANALYTICS_VERIFIED: YES

LIVE_ANALYTICS_DATA_RECEIPT: PASS

QUERY_REDACTION: PASS

HASH_REDACTION: PASS

CLIENT_NAVIGATION: PASS

DUPLICATE_ANALYTICS: NONE

FILE_INPUT_PRIVACY: PASS

CUSTOM_VERCEL_EVENTS: NONE

EXISTING_OBSERVABILITY: PASS / PRESERVED

DASHBOARD_PROTECTION: PRESERVED

RELEASE_BLOCKERS: NONE

The v0.3.1 release adds automatic Vercel Web Analytics page-view traffic to the
public application without replacing the existing application analytics,
Web Vitals, Neon persistence, diagnostics, or the protected observability
dashboard. Production acceptance verified initial/client navigation traffic,
query/hash redaction, file-input privacy, no duplicate Analytics wrapper, and
aggregated page-view receipt for public routes. No Vercel custom events or
Speed Insights were added.

See the
[v0.3.1 launch report](reports/V0_3_1_VERCEL_WEB_ANALYTICS_LAUNCH_REPORT.md),
[implementation report](reports/V0_3_1_VERCEL_WEB_ANALYTICS_IMPLEMENTATION_REPORT.md),
and [documentation reconciliation report](reports/V0_3_1_DOCUMENTATION_RECONCILIATION_REPORT.md).

## Pre-v0.4 indexing and canonical-host checkpoint — 2026-10-07

PRE_V0_4_INDEXING_CHECKPOINT: COMPLETE

CANONICAL_PUBLIC_ORIGIN: https://iworkhere.space

CURRENT_LIVE_SITEMAP: https://iworkhere.space/sitemap.xml — 23 canonical URLs

CANONICAL_URL_LIVE_AUDIT: PASS — all 23 current sitemap URLs returned 200,
did not redirect, were indexable, and exposed self-canonical HTTPS apex URLs.

GOOGLE_REDIRECT_NOTICE: INVESTIGATED

The Search Console "Page with redirect" notice is currently explained by
intentional URL normalization rather than a demonstrated application defect.
Google URL Inspection identifies the HTTP homepage variants as redirecting, and
live checks confirm Next.js trailing-slash variants such as `/discover/`,
`/tool/slugify/`, and `/category/text/` redirect with 308 to the canonical
non-trailing-slash URL. These redirecting variants are not sitemap targets and
must not be made indexable merely to clear the notice.

GOOGLE_SITEMAP: RESUBMITTED 2026-10-07 — Google accepted the current production
sitemap for re-download. Submission does not guarantee crawl, index inclusion,
ranking, or traffic.

WWW_TO_APEX_DEPLOYMENT_VERIFICATION: PASS

Google historical inspection showed `https://www.iworkhere.space/` was indexed
on 2026-09-29. An earlier 2026-10-07 verification found `www` had no DNS record
and was not attached to Vercel (preserved in the checkpoint report). The owner
then completed the Namecheap DNS and Vercel domain setup. Independent
re-verification (no agent-side configuration change) shows `www` resolves,
both domains are attached to project `iworkhere-space`, and every HTTP/`www`
variant reaches the HTTPS apex with the path preserved via permanent 308
redirects (`https://www` in one hop; `http://www` in two). No application
host-redirect layer exists or is needed.

SOURCE_REPAIR_REQUIRED: NO — APPLICATION_SOURCE_REPAIR: NOT_REQUIRED

GOOGLE_INDEXING_MONITORING: CONTINUES IN PARALLEL. Canonical Google recrawl and
index inclusion are evidence collection, not a reason to rewrite working
canonical/redirect behavior. Escalate to a source repair only if later inspection
shows a canonical production URL itself redirects, is blocked, is non-indexable,
or advertises a conflicting canonical.

See
[the pre-v0.4 indexing checkpoint report](reports/PRE_V0_4_INDEXING_CHECKPOINT_2026-10-07.md).

RELEASE_CONTENT_VERSION: 0.4.0 — Core Text, Data & Sharing Utilities

## v0.4.0 release content

TARGET_VERSION: 0.4.0 — Core Text, Data & Sharing Utilities

PACKAGE_VERSION: 0.4.0

PREVIOUS_FORMAL_RELEASE: v0.3.1

V0_4_PLANNING: FROZEN

V0_4_IMPLEMENTATION: COMPLETE

V0_4_DOCUMENTATION_RECONCILIATION: COMPLETE

The documented checks passed — exact implementation candidate `34272e42a0bac1fc27860e1e60a8696f7a15044f`

V0_4_RELEASE_PREPARATION: COMPLETE

PRODUCTION_CONTINUOUS_DEPLOYMENT: ACTIVE — the public Vercel project `iworkhere-space` deploys `master` automatically (see [DEPLOYMENT](DEPLOYMENT.md)); a continuous deployment is not a numbered release

PRE_RELEASE_PRODUCTION_SOURCE_SHA (verified 2026-10-07): `34272e42a0bac1fc27860e1e60a8696f7a15044f` (GitHub Production deployment record `6923149452`); later `master` merges redeploy automatically

V0_4_RELEASE_DAY_CATALOG (verified 2026-10-08): 27 sitemap URLs; `/tool/json-formatter`, `/tool/word-character-counter` and `/tool/qr-code-generator` return 200

Implementation lineage on `master`: Batch 1 (canonical `developer` category +
JSON Formatter / Validator) merged at `59318b5f7b142a8154fead3153674a6c35eca4f2`
(PR #15); Batch 2 (Word / Character Counter) merged at
`d6cd802724bd6fbacc5ffc021cde4f49d52108c3` (PR #16); Batch 3 (QR Code Generator)
merged at `519bedf072be17593c371bfd7242713bdae93b95` (PR #17); a bounded
related-tool-heading correction found by the completeness audit merged at
`6601e119b67715f0ec5e34b86298136b7429572a` (PR #18).

Release-content catalog: 18 tools, 7 populated categories, and 27
registry-derived sitemap URLs at v0.4.0 release. The package version is 0.4.0.
Current source adds `/privacy`, for 28 URLs. Continuous production deployment
source and formal release integration are separate lifecycle facts; the
v0.3.1 launch record (23 URLs) below is historical.

Reports:
[Batch 1](reports/V0_4_BATCH_1_IMPLEMENTATION_REPORT.md),
[Batch 2](reports/V0_4_BATCH_2_IMPLEMENTATION_REPORT.md),
[Batch 3](reports/V0_4_BATCH_3_IMPLEMENTATION_REPORT.md),
[related-tool label correction](reports/V0_4_RELATED_TOOL_LABEL_CORRECTION_REPORT.md),
[completeness and reconciliation](reports/V0_4_IMPLEMENTATION_COMPLETENESS_RECONCILIATION_REPORT.md).

V0_4_GITHUB_RELEASE: `v0.4.0` — PUBLISHED 2026-10-08. PR #21 merged
at `b619920048239e1b60ea20c4db5a4d0f01bdcd39`. This release record is
separate from later source changes and deployments.

## Historical v0.4.0 planning freeze — 2026-10-07

The following planning snapshot is preserved unchanged; the implementation
candidate record above supersedes its not-started status and Batch 1 next action.

### v0.4.0 planning freeze — 2026-10-07

PRE_V0_4_INDEXING_CHECKPOINT: COMPLETE

WWW_TO_APEX_DEPLOYMENT_VERIFICATION: PASS

V0_4_PLANNING: FROZEN

V0_4_IMPLEMENTATION: NOT_STARTED

PACKAGE_VERSION: 0.3.1

PLANNING_BASE_COMMIT: 8b72983ea0ff8f5c25a222ae1a6a767c529d078a

PLANNING_BRANCH: planning/v0.4.0

IMPLEMENTATION_PLAN: docs/plans/v0.4.0-implementation-plan.md

Frozen decisions: `developer` is a canonical `ToolCategory` with one canonical
runtime category-definition owner; JSON Formatter / Validator → `developer`,
Word / Character Counter → `text`, QR Code Generator → `everyday`; exactly three
`DIRECT_IMPLEMENTATION` batches (1: category + JSON, 2: counter, 3: QR). No v0.4
source, dependency, registry or category change exists yet. Google recrawl and
index inclusion continue in parallel and are not claimed complete.

NEXT_ACTION: Planner review and preparation of the bounded v0.4 Batch 1
implementation prompt.

## Historical v0.3.0 planning freeze — 2026-10-04

The following planning snapshot is preserved; the current implementation
record above supersedes its not-started status and Batch 1 next action.

NEXT_NUMBERED_VERSION: 0.3.0

V0_3_PLANNING: FROZEN

V0_3_IMPLEMENTATION: NOT_STARTED

PACKAGE_VERSION: 0.2.0

Delivery 2 documentation commit `d28bb7b8ca8f6aad1e319fdb106138f7978bbb8a`
was integrated through PR #7 after all eight required CI workflows passed.
Post-documentation master: `16c4e225c4a0afc4c877348741d9839e01407f06`.
The frozen v0.3.0 implementation plan
defines five browser-local document tools, pinned PDF.js/pdf-lib/project-owned
QPDF runtimes, product policies, resource limits and six ordered batches.
No implementation, dependency installation, version bump or deployment is
performed by this planning task. Next action: planner review and preparation
of the bounded Batch 1 prompt. Do not begin Batch 1 from this status record.

## Delivery 2 public launch — 2026-10-04

DELIVERY_2: PUBLICLY_DEPLOYED

CANDIDATE_SHA: c07111916554b387be9b3d415229230e5ee0fab8
PR: #6 — UI discovery Delivery 2
MASTER_SHA / PRODUCTION_SHA: c8406412301ff382dcf4e10e00789e93caad6f39
PACKAGE_VERSION: 0.2.0 (cross-version UI/discovery enabling work; no new numbered version)
PUBLIC_DOMAIN: https://iworkhere.space

SITEMAP: LIVE — 17 URLs
ROBOTS: LIVE
PRODUCTION_BROWSER_SMOKE: PASS
OBSERVABILITY: LIVE/PRESERVED
DASHBOARD: LIVE AND PROTECTED
GOOGLE_SEARCH_CONSOLE: MANUAL ACTION PENDING
BING_WEBMASTER: MANUAL ACTION PENDING

Production technical launch passed: public routes/assets, crawl policy, sitemap,
canonicals, server-rendered guides, bounded desktop/mobile browser, representative
image workflows, observability persistence, and anonymous dashboard protection
were verified. No ranking or traffic improvement is claimed. See the durable
[Delivery 2 launch report](reports/UI_DISCOVERY_DELIVERY_2_LAUNCH_REPORT.md) for
merge/CI history, production evidence, and remaining webmaster actions.

## Delivery 2 implementation — 2026-10-03

Delivery 2 is implemented and validated on its dedicated feature branch. The earlier `BLOCKED_OBSERVER_ACCEPTANCE_CONFIG` was a configuration gap, resolved through planner-authorized semantic relationship contracts and supplementary scroll lanes without production corrections. Focused tests, 264 production E2E tests, corrected Observer lanes, final impact review, aggregate verification and container validation passed. See [the implementation report](reports/UI_DISCOVERY_DELIVERY_2_IMPLEMENTATION_REPORT.md) for preserved blocked history and final evidence. At this 2026-10-03 readiness-report timestamp, no merge or Delivery 2 deployment had yet occurred; PR #6 and the public launch followed on 2026-10-04.

At this historical checkpoint, Delivery 1 was user-approved for the homepage,
compact navigation, Image Resizer workspace and four-theme/material behavior.
Delivery 2 later completed the image-family rollout and search foundation. The
current six-palette appearance system is recorded above and in DESIGN.md.

## Implementation state snapshot — 2026-10-02

This dated snapshot is historical and is superseded for current production status by the 2026-10-04 public-launch record above. Reconciled 2026-10-02. Target release v0.2.0; root package version 0.2.0;
independent dashboard package version 0.1.0. The frozen implementation SHA
`339091c5aaf4ad31be656756a7f4e4c121cc37de` passed all eight hosted workflows on
the immutable ref `validation/v0.2.0-heic-license-339091c5`. The owner approved
the HEIC production-license gate. Release documentation is finalized for
v0.2.0; production deployment integrations are tracked separately.

The registry contains **10 tools / 4 image tools**. The theme registry contains
**4 themes**: System, Light, Dark and One Dark. The v0.2 implementation includes
the local image utility family and worker-isolated HEIC conversion, accepted
homepage/discovery and material pilot, production-gated AdSense, opt-in
production observability with optional Neon persistence/maintenance, and the
separate observability dashboard. See ROADMAP.md for accepted extensions and
DESIGN.md for the approved Delivery 1 precedent and bounded Delivery 2 rollout.

**Implementation status:** complete. **Exact-SHA readiness:** all eight hosted
workflows passed on the frozen implementation SHA. **Deployment status:** no
production resources or settings have been provisioned by this repository
work. **Release status:** v0.2.0 release state is finalized. Production deployment
state is tracked separately below. AdSense readiness, production Neon
provisioning and migration, dashboard read-only credential, Vercel dashboard
project and All Deployments protection, dashboard domain/DNS, production
variables, live telemetry and ads serving remain external and unverified.

Historical candidate notes below record prior correction cycles. The frozen
implementation passed exact-SHA readiness and received the owner's HEIC gate
approval. Production integration items remain external configuration tasks.

### Prior validation evidence (historical snapshots)

The 2026-10-01 observability/dashboard review recorded root verify at 544 tests /
44 files, 230 public E2E cases, 230 container browser cases, database smoke and
dashboard verify at 52 tests. Run IDs and reports remain in their original
locations. An earlier implementation batch recorded 423 tests and 170 E2E cases.
These are historical snapshots, not results of the current reconciliation run.
Existing five lint warnings and the previously recorded pinned-dependency audit
warnings were not changed here.

## Historical architecture and validation snapshot

The accepted v0.1.1 development-validation baseline and design reconciliation
remain in place. Next.js Server pages compose registry-driven client tools.
ImageFile shares source primitives, ImageSourcePanel shares identical source
presentation, and operation encoding/state/results/URLs/generations stay local.
Only the dedicated HEIC worker imports heic-to/next in this historical snapshot; it activates after source
size checks, never on initial routes, and terminates after each operation or
invalidation. No generic file framework is implemented.

The public application has six independent CI gates: Typecheck, Lint, Test,
Build, E2E and Container. Separate dashboard and observability-database workflows
also exist. Root `npm run verify` runs typecheck, lint, test and build;
`npm run test:e2e`, optional Docker `npm run test:container`, dashboard verify,
and the database smoke are separate. Current commands and artifact ownership
are in TESTING.md and CI_CD.md. The dashboard owns its plain-CSS PostCSS
configuration and builds without root `node_modules`. External-runtime E2E uses
`E2E_BASE_URL`, runs the same full browser suite, and has no host `.next`
prerequisite; Container builds the production runtime inside Docker.

Batch 7 container runtime hardening: PASS. Next standalone output, a
digest-pinned Node 24 Docker image, optional Compose preview, Windows Docker
Desktop readiness helper, container smoke orchestration, external Playwright
runtime targeting, and the sixth Container workflow are implemented. The
container runs non-root with a read-only filesystem and passed health, route,
PWA/HEIC, full desktop/mobile E2E, image-hygiene, and graceful-shutdown checks.
Evidence is in the unique `test-report/container/` run directory. Container
runtime validation does not resolve the separate HEIC license or release gate.

## Completed

- Folder structure defined (four-layer: app, module, component, lib)
- Next.js 16 App Router with React 19, TypeScript 5, Tailwind CSS v4
- Root and dashboard Next.js / eslint-config-next dependency contract: 16.4.5;
  React and React DOM remain 19.2.3.
- PWA icons created
- manifest.webmanifest created
- Tool registry pattern established (`src/module/tool/registry.ts`)
- Tool type system (`src/module/tool/type.ts`)
- Tool metadata index layer (`src/module/tool/metadata.ts`)
- ToolPageTemplate and ToolClientFrame scaffolded
- ToolErrorBoundary with automatic `captureError()` integration
- Slug-based routing (`/tool/[slug]`)
- Category pages (`/category/[category]`)
- Tool discovery page (`/discover`) with category grouping and search
- Home page with client-side tool search and status panel
- Logging module (`src/module/log/`) with ConsoleProvider and RustLogProvider
- Observability facade (`src/module/observability/`) unifying analytics and
  logging
- Analytics abstraction (`src/module/analytics/`) with swappable provider
- Persistent state abstraction (`src/lib/storage.ts`)
- SEO automation (`src/lib/seo.ts`) with `generateMetadata` on tool and
  category pages
- AppShell layout with header, footer, vertical navigation, and ad banner slots
- Reusable UI components (Button, Input, StatusPanel, ToolSearch, ThemeToggle)
- Navigation data (`src/app/navData.ts`) wired to real routes via Link
- CSS custom property theming (`src/app/global.css`, `src/style/theme.css`)
- Multi-theme registry (`src/module/theme/`): four retained mode IDs (`system`,
  `light`, `dark`, `onedark`), six palette identities, storage persistence and
  system preference handling
- Recently used tool tracking module (`src/module/tool/recentlyUsed.ts`)
- Navigation items wired to routes (Home, Discover) via VerticalNav with
  `usePathname()`
- Service worker (`public/sw.js`) with offline caching (network-first
  navigation, cache-first assets)
- ServiceWorkerRegister client component for SW registration
- `/api/log` endpoint for RustLogProvider log ingestion
- `/api/health` health check endpoint
- CI/CD pipeline — separate GitHub Actions workflows (typecheck, lint, test,
  build, e2e, container)
- Test infrastructure with Vitest and unique report generation
  (`test-report/<RUN_ID>/`)
- Aggregate local validation runner (`script/verify.ts`) with shared RUN_ID,
  command logs, and Vitest reports
- Separate Playwright `test:e2e` command, desktop/mobile Chromium production
  regression suite, diagnostic gate and reports under `test-report/e2e/<RUN_ID>/`
- Image fixture provenance convention and `modules/ImageFileProcessing.md`
- Production `heic-to@1.5.2` worker-only HEIC decoding, real JPEG/PNG
  conversion, lifecycle/privacy and final application decoder isolation PASS;
  the owner approved the production-license gate and all eight hosted
  exact-SHA workflows passed.
- Project documentation updated (architecture, canonical design, code generation
  guidelines)

### Historical tools implemented at the v0.4.0 release

The v0.3.0 release added the following five document tools to the ten-tool
catalog that preceded v0.4.0:

- **Merge PDF** (`/tool/merge-pdf`) — ordered browser-local PDF page copying.
- **Split PDF** (`/tool/split-pdf`) — ordered page groups and individual PDFs.
- **Images to PDF** (`/tool/images-to-pdf`) — ordered JPEG/PNG assembly.
- **PDF to JPG / PNG** (`/tool/pdf-to-image`) — selected-page raster exports.
- **Compress PDF** (`/tool/compress-pdf`) — lossless structural optimization;
  NO REDUCTION ACHIEVED is a normal possible outcome.

- **Slugify Text** (`/tool/slugify`) — text category
- **HTML Text Extractor** (`/tool/html-text-extractor`) — text category
- **Calculator** (`/tool/calculator`) — math category
- **Length Converter** (`/tool/length-converter`) — everyday category
- **Weight Converter** (`/tool/weight-converter`) — everyday category
- **Time Arithmetic** (`/tool/time-arithmetic`) — time category
- **Image Resizer** (`/tool/image-resizer`) — image category
- **Image Compressor** (`/tool/image-compressor`) — image category; actual JPEG,
  PNG and WebP byte reduction, with truthful no-reduction outcomes

- **JPG / PNG / WebP Converter** (`/tool/image-converter`) — image category;
  all four distinct conversion pairs, exact dimensions/MIME, JPEG white flattening,
  PNG/WebP alpha preservation and canonical downloads

- **HEIC → JPG / PNG Converter** (`/tool/heic-converter`) — image category;
  actual HEIC/HEIF detection, worker-generated PNG preview, exact JPEG/PNG output.


## Historical Batch 5 acceptance

Batch 5 adds HEIC to JPG / PNG Converter, bringing the registry to **10 tools / 4 image tools**, with exact heic-to 1.5.2 isolated inside a lazily created short-lived worker. The synthetic MIT 3,554-byte positive fixture decodes to 480 x 320 and converts to JPEG/PNG at exact dimensions. Source limits remain 25 MiB / 30 MP.

Two planner fixture-selection specification gaps are DEGRADED / WORKED_AROUND: ambiguous image redistribution permission in the first fixture, then a redistributable replacement that exceeded the 30 MP contract. EXTRA_PROMPT_REQUIRED=YES. The previous 45 MP rejection remains actual limit evidence in the ignored corrected Batch 5 report. Technical feature result PASS; ecosystem result DEGRADED. Historical local validation: 396 Vitest tests in 30 files and 146 E2E cases (73 desktop / 73 mobile). Current release gate approval and hosted readiness are recorded above. Complete historical evidence is in `.my-dev-kit-context/reports/batch-5-final/final-report.md`.


## Historical process debt

The roadmap-referenced `docs/plans/v0.2.0-implementation-plan.md` is absent
from the current tree and available Git history. V0_2_VERSION_PLAN_PRESENT=NO;
RETROACTIVE_VERSION_PLAN_CREATED=NO. Historical Batch 3–5 reports and ecosystem
learning remain snapshots; they are not current-state authorities or new Batch 6 gaps.

The dated review/task notes below preserve state and decisions at those
checkpoints. The current implementation, deployment, release and next-workflow
summary at the top of this file is authoritative for the latest verified release.

## Historical UI and discovery planning — 2026-10-01

Source review at `4dcdcd2c64bfbbcacbb37c069090fce8921f310e` confirms that the
header and left banners are removed and their optional slot support remains.
The site header, primary navigation, right banner, footer banner, and footer
remain. This is implemented banner cleanup, not the broader visual redesign.

The planner has added UI, discovery, and measured growth
after current repository review and public design/search research. The next
visual direction is a compact top-navigation and preview-first workspace pilot
for the homepage and Image Resizer, followed by visual approval before broader
rollout. The initial scope retains the right/footer banners unless a later
explicit visual decision changes them.

Search/navigation gaps identified in current source include an inactive header
search input, script-button catalog navigation, a minimal ToolPageTemplate,
and absent sitemap/robots implementations in the inspected app/public listings.
These findings are planned work, not fixes performed by this documentation
update. Basic crawlability moves earlier; large content programs, new tools,
AI-search extras, and new analytics infrastructure are not prerequisites.

No new visual implementation, application test run, public deployment, ranking
measurement, or traffic improvement is claimed by this planning update. The
plan is not a retrospective v0.2 version plan. Existing technical acceptance
and the unresolved release/license gate remain separate.

The Delivery 1 homepage, shared-navigation and Image Resizer pilot is now
implemented in the working tree and is `PILOT_IMPLEMENTED_PENDING_VISUAL_APPROVAL`.
Its visual artifacts and final technical validation remain part of the review
package. No broader image-tool rollout or release status change is implied.

## Historical external production integration status

- Visual approval of the homepage/Image Resizer pilot before image-family rollout.
- Any removal of the currently retained right/footer banners requires explicit approval.
- HEIC production-license approval: approved by the owner.
- Release PR and main-branch hosted checks are tracked in publication evidence.
- First-party traffic, indexing, and performance baselines after authorized public availability.
- Later-version/Version-TBD scope remains in ROADMAP.md: authentication, payments,
  analytics/ad providers, server storage, recently-used integration, broader metadata
  enrichment, About content and RustLogProvider activation. The new plan defines
  only the bounded near-term discovery subset, not these entire workstreams.

## Historical next action

After this documentation reconciliation passes, return its exact candidate SHA
to the planner for separate pre-release readiness. The
frozen v0.3.0 implementation plan
has been implemented in all six batches. Readiness and release preparation
have not run; no version bump, PR, merge or v0.3 deployment is performed here.
External launch follow-up remains separately tracked in the Delivery 2 launch
record and [deployment documentation](DEPLOYMENT.md).

## Historical theme refresh pilot

Four selectable themes: System (Light/Dark only), Light, Dark, One Dark (developer syntax palette). Component-color correction extends the uncommitted UI pilot and remains pending human visual review. No rollout, commit or deployment is authorized by passing functional checks.


## Historical component-color correction candidate

Civic Light and Spectrum are visually rejected and retired. Four selectable themes remain: System, Light, Dark, One Dark. Themes define palette; components consume semantic visual roles; categories provide catalog identity. The existing uncommitted layout pilot is preserved. This correction awaits focused human visual review; no rollout, commit or delivery is authorized.


### Historical island/material candidate

Peer section-island and One Dark glass/neomorphic material candidate is pending human visual approval. Four themes remain. Current uncommitted layout/color work is preserved; no rollout or delivery is authorized.

## Production integration review candidate — 2026-10-01

The existing uncommitted four-theme section-island visual pilot is preserved. Vendor-neutral same-origin production telemetry and centrally configured top/right AdSense integration are added with explicit enable flags and disabled defaults. Verification meta/ads.txt are always available. Fake footer/right placeholders are replaced with real conditional placements. No vendor SDK, dependency, image processing, HEIC decoder, commit or deployment change. Functional evidence is recorded under test-report/production-integration; visual approval and external AdSense readiness/CMP activation remain separate gates.

Integration validation: `READY_PRODUCTION_OBSERVABILITY_ADSENSE_FOR_REVIEW`. Typecheck, lint (five existing warnings), build and diff-check pass. Vitest: 493 tests, RUN_ID `2026-10-01T17-55-21-640Z-e113731b`. E2E: 230 tests, RUN_ID `2026-10-01T17-57-41-870Z-d9f7e87b`. Container plus 230 browser tests: RUN_ID `2026-10-01T17-56-26-940Z-1a30fa48`, exact ads.txt/health, clean shutdown and cleanup pass. Automation made zero Google advertising requests. Both enable flags remain off by default. Full evidence and exact review inventory: `test-report/production-integration/production-20261001/`. No commit, push, PR or deployment. AdSense account Ready/Authorized/CMP/serving/revenue remain external and unverified.


## Production diagnostic hotfix (cross-version infrastructure)

Isolated baseline 11219ceaa930b4a96971e2bf32809da100e6cc22 is production-equivalent apart from documentation consolidation/container smoke doc-path update. Diagnostic hotfix code c700407c5a92061d9d5a03caf88bd1e32199e5cc is deployed after additive migration/grants and full local validation. Replacement smoke (explicitly authorized) proves actual error/stack/cause/component/runtime/deployment data in Vercel logs, Neon and the protected dashboard. dashboard.iworkhere.space is ACTIVE. Architecture forward-ported and pushed to Delivery 2 as 0d0839b2542e5afed26b07b6ab5aa64746ba1a50; root/DB/dashboard/browser validation passed. At this 2026-10-03 hotfix-report snapshot, Delivery 2 was not yet deployed; feature scope was unchanged. The later public launch is recorded in [the Delivery 2 launch report](reports/UI_DISCOVERY_DELIVERY_2_LAUNCH_REPORT.md). See docs/reports/PRODUCTION_DIAGNOSTIC_OBSERVABILITY_HOTFIX.md.

## Post-release category migration — 2026-10-11

The released v0.4.1 source carries the migration from `everyday` to `converter`
(Converters), with QR Code Generator in Developer and the historic route
permanently redirected. All 18 tool URLs and seven populated categories remain.
The candidate passed category/layout validation and desktop/mobile Observer
acceptance; the original canonical Observer baseline remains preserved. Proposed
v0.7/v0.8 converter expansion remains subject to planner approval. The v0.4.0
category decision remains a historical record.

## v0.4.4 Batch 1 checkpoint — 2026-10-27

Browser title recovery is implemented in the local working tree on
`feature/v0.4.4-site-quality` (uncommitted, unreleased; package version remains
0.4.3). `buildPageMetadata` now emits the unbranded title plus " - iworkhere" for
the 18 tools, five fixed pages, seven categories and the not-found page. This
checkpoint does not claim the v0.4.4 release or later batches complete.

## v0.4.4 Batch 4 checkpoint — 2026-10-27

Four verified tool examples are implemented on `feature/v0.4.4-site-quality`
(local, unreleased, not pushed; package version remains 0.4.3; the staged v0.4.4
PR #48 remains an integration dependency and PR #41 overlaps documentation).
Merge PDF, Split PDF, Image Compressor and HEIC → JPG / PNG Converter now have a
worked example beside the five v0.4.3 examples: nine in total, with exactly five
featured on the home page (`ValueExample.featuredOnHome`,
`getFeaturedValueExample()`). The original five records and the v0.4.3 assets are
unchanged.

The sources and outputs are under `public/examples/v0.4.4/` with a SHA-256
manifest, README and the HEIC `LICENSE.txt`. `script/v044ExampleFixtures.ts`
produces every output by driving the real tool page in Chromium and saving its
actual download. The HEIC input is not project-authored: it is the synthetic MIT
fixture `asym-base.heic` from the su-engineering/heic-web project (commit
`3261b10a31625dcb395b82081b3e9f7d10c9fc2c`), verified by SHA-256 and Git blob id
before it is copied. That permission covers the test fixture only; the
production decoder release-license gate in `docs/modules/HeicConverter.md` is
separate and unchanged. The JSON Formatter, Word and Character Counter and QR
Code Generator guides gained a short example each, verified against the real
tools. Merge and Split PDF page identity is verified by PDF.js text and rendered
pixels; PDF output bytes vary between runs, so the committed SHA-256 values
identify the committed files while page content is the reproducible part.

Evidence is recorded in `docs/TESTING.md` (v0.4.4 Batch 4). Open items carried to
Batch 6: the container gate ran twice and did not pass (one `net::ERR_NO_BUFFER_SPACE` browser failure per run in an unrelated image-converter spec, everything else green), so it stays release-blocking until a green exact-candidate run; browser-level coverage of the Merge
10-file / 25 MiB / 100-page limits, the Split 20-group limit, the HEIC
30-megapixel limit and a decode of the downloaded HEIC output is still absent,
so the 18 journeys do not all have independent coverage; the Compress PDF,
Images to PDF, PDF to JPG / PNG and image tools were not re-audited here. Batch
5 (four task guides and a hub) needs a separately scoped prompt.

## v0.4.4 Batch 5 implementation checkpoint — 2026-10-27

Status: LOCAL COMMIT, VALIDATED (unit 2,003; full default-off E2E 842 passed, 6 skipped by mode, 0 failed) ON `feature/v0.4.4-site-quality` after Batch 4 (cece08c); package remains 0.4.3. No push, merge, release, deployment, ad activation or AdSense change. This is not release readiness.

Added the `/guide` hub "Practical File Workflows" and four guides (assemble-pdf-packet, prepare-image-for-upload, heic-photos-to-pdf, pdf-pages-for-slides), links in primary navigation (Guides after All tools), a server-rendered home workflow section, the document and image category pages and nine tool pages, and five sitemap URLs (35 total). Planner-authorized documentation-list extension: `docs/modules/NavData.md` was edited only to reconcile the new Home / All tools / Guides / categories / About order.

Inherited release blocker, unchanged by this batch: the Batch 4 `npm run test:container` gate was run twice and failed both times (807 browser tests passed, one `net::ERR_NO_BUFFER_SPACE` navigation failure each, in different image-converter scenarios); host socket exhaustion is a hypothesis only. It must be re-run and resolved on the exact Batch 6 candidate. Merge 10-file/25 MiB/100-page, Split 20-group, HEIC 30-megapixel and downloaded HEIC decode limit evidence also remains for Batch 6; the guide workflows add positive evidence only for the small samples they use.

## v0.4.4 Batch 6 checkpoint - 2026-10-27

Status: unresolved findings, Batch 6 findings remained unresolved. The package remains 0.4.3. No push, merge, release, deployment, ad activation or AdSense action. Hosted CI was not run for this local candidate.

Passed: `npm run verify` (typecheck, lint, 2,004 unit tests, build); controlled preview-denial ads (6 passed, 2 skipped by mode); controlled enabled stubbed ads (4 passed, 4 skipped by mode); support-enabled subset (84 passed on rerun). Two complete default-off browser runs each ended 851 passed, 6 skipped by mode and 1 failed, with a different transient host-network failure each time (`net::ERR_NO_BUFFER_SPACE`, then a 33 s stall in a test that takes 9 s); neither is counted as a pass. The container gate first failed before its browser pass because `script/publicRouteInventory.ts` expected 30 sitemap URLs while the application serves 35; that helper and its test were then corrected under a one-time scope extension (35 URLs asserted, parity with the sitemap). The corrected container run passed build, health, HTTP, shutdown and cleanup, but its browser pass again had one `ERR_NO_BUFFER_SPACE` failure, and a third full host run had two failures, so no complete browser or container run is green yet.

Closed gaps: browser evidence for the Merge 10-file, 10 MiB, 25 MiB and 100-page limits, the Split 20-group limit, and a decode of downloaded HEIC JPEG and PNG output. Still open: an over-30-MP HEIC through the real decoder in a browser (unit evidence only), a green container gate, a green complete browser run, hosted CI for the exact commit, and the unmerged PR #48 and PR #41 integration. See the [implementation report](reports/V0_4_4_SITE_QUALITY_IMPLEMENTATION_REPORT.md).

Hosted CI correction (2026-10-28): hosted validation of `89f6728` passed 7 of 9 jobs; a test-only correction (Split download pages, calculator URL polling, hydration waits, a real over-30 MP HEIC browser test) passed local `verify`, full E2E and container on the final tree. Actual candidate readiness: **NOT_RELEASE_READY until the exact-SHA hosted run of the correction commit is green** (8 workflows, 9 jobs); no push to `master`, tag, release, deployment, ad activation or AdSense step has occurred.

### v0.6.1 M7-B local deployment policy

M7-R1 qualifies branch-only automatic deployment suppression locally across
the three project roots. `validation/**` remains a GitHub validation namespace.
Ordinary previews, `preview/full/**` and production retain their deployment
behavior. Effective Vercel settings and hosted acceptance remain unverified.
Dependency-aware preview selection remains open. M6's native run stays
complete and its external prerequisites remain open.

### v0.6.1 M7-A build experiment

The verified current-source snapshot showed a 1.58-second median increase
with the controlled ignored inventory. Native Next traces showed a
1.13-second increase in the module-graph median. The qualified isolated
local timing procedure is documented in TESTING.md. DEF-12 remains open
for the active workspace and exact mechanism. Existing builds and historical
evidence were preserved.


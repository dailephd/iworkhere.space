# Deployment and Docker Preview

Docker is an optional production-style preview. `npm run dev` validates the
local development environment and starts the normal host Next.js dev server;
it does not start or check Docker. `npm run dev:docker` opts into the
production-style Docker preview.

## Requirements and commands

Persistent observability uses the existing Neon database and three independent
Vercel projects from the same GitHub repository:

```text
repository root  → public Vercel project → iworkhere.space
dashboard/       → separate Vercel project → dashboard.iworkhere.space
                  Vercel Authentication / All Deployments
                  same Neon database, read-only credential
reporting/        → separate Vercel project → iworkhere-reporting.vercel.app/mcp
                  Stytch Live OAuth and enrolled-operator authorization
                  same Neon database, restricted aggregate reporting reader
```

Only the dashboard project enables Vercel Authentication → All Deployments.
The public site remains anonymously reachable. Reporting publishes discovery
metadata and requires its own OAuth authorization for data access. See the
[reporting README](../reporting/README.md). The dashboard has no public
navigation or sitemap registration and includes noindex/nofollow metadata; these
do not replace external deployment protection. The dashboard relies on Vercel Authentication.

### Public canonical-host policy

The canonical public origin is `https://iworkhere.space`. Application
canonical metadata, robots sitemap declaration, and generated sitemap URLs must
use that HTTPS apex host.

Host normalization belongs to Vercel/custom-domain configuration:

- `http://iworkhere.space/*` → `https://iworkhere.space/*`;
- `http://www.iworkhere.space/*` → `https://iworkhere.space/*`;
- `https://www.iworkhere.space/*` → `https://iworkhere.space/*`.

Use permanent redirects with the shortest practical chain. Next.js may continue
to normalize trailing-slash route variants to the canonical non-trailing-slash
route. Redirecting HTTP, `www`, or trailing-slash variants are not sitemap
targets and are not expected to be indexed separately.

Do not duplicate the host redirect in application middleware or
`next.config.ts` when Vercel already owns the canonical-domain redirect.
The pre-v0.4.0 domain checkpoint on 2026-10-07 verified the configured
Vercel `www` to HTTPS apex redirects as PASS. Reverify the domain configuration
if future production evidence shows a canonical-host defect.
If the deployed domain configuration differs from this contract, correct the
deployment/domain layer first. Search Console recrawl/index inclusion is
monitored separately and does not justify changing correct canonical behavior.

See
[the pre-v0.4 indexing checkpoint report](reports/PRE_V0_4_INDEXING_CHECKPOINT_2026-10-07.md).

Follow [exact later setup](../dashboard/DEPLOYMENT.md), including
Marketplace → Neon, writer/read-only credentials, explicit migration,
production environment variables, daily public-project cron and mandatory
deployment protection. No external resources or secrets are configured by code.
Public Docker packaging excludes dashboard/ and reporting/ and defaults
persistence to false. The current public source uses Next.js 16.4.6; the
recorded PR #69 Production checkpoint used 16.4.5. See
[project status](project-status.md) for dated deployment identities; a source
or numbered release version does not by itself establish the deployed version.

Install Docker Desktop on Windows, or Docker Engine with the Compose plugin on
Linux/macOS. On Windows, `npm run docker:ready` silently checks/starts Docker
Desktop and waits for its engine (180 seconds by default; override with the
positive integer `DOCKER_START_TIMEOUT_SECONDS`). The supported local/CI Node
runtime is `24.x`; Docker stages use the digest-pinned
`node:24-bookworm-slim` base.

```sh
npm ci
npm run dev                 # normal development
npm run dev:web              # raw Next.js dev server (without the environment wrapper)
npm run dev:check            # validate Node 24 and repository prerequisites
npm run docker:ready        # optional Docker Desktop readiness check
npm run dev:docker           # build and run the production preview
npm run dev:docker:down      # stop the Compose preview
npm run test:container      # hardened image and browser validation
```

The Docker image uses Next.js standalone output and runs its generated
`server.js` on internal port `3000` as a non-root user. Compose publishes
`3000:3000`; other platforms can map their service port to container port 3000.
`GET /api/health` returns `{"status":"ok"}` and is the image health check.

The runtime image contains the standalone trace, static/public assets and
third-party notices. The application runs without local `.env` files. The
container smoke gate exercises a read-only root filesystem, a temporary `/tmp`,
and the existing desktop/mobile Playwright suite against the running container.
Set `E2E_BASE_URL` only when intentionally running that same suite against an
already-running external runtime; otherwise Playwright owns its normal local
production server. External-runtime mode does not require a host `.next` build;
the browser suite validates the selected runtime. Container smoke builds the app
inside Docker and runs that same suite against the live container.

## Response security headers (v0.6.1 M2 and M2-R1, DEF-02)

Each application's `src/proxy.ts` owns its document `Content-Security-Policy`
with a request-specific nonce (M2-R1). Its `next.config.ts` `headers()` owns
every other header, plus the policy for the paths the proxy does not match.
There is no middleware, `vercel.json` header rule or Vercel project setting for
them. The Vercel edge keeps owning
`Strict-Transport-Security`. The applications never send HSTS, `preload`,
`includeSubDomains` or `upgrade-insecure-requests`. Source state only: no
deployment has carried these headers yet, and live production responses are
unchanged until an authorized release.

| Header | Public app | Dashboard | Reporting |
| --- | --- | --- | --- |
| `Content-Security-Policy` | documents: nonce policy (proxy); `/_next/static/`, `/vendor/`, `/sw.js`: worker policy | documents: same-origin nonce policy (proxy); `/_next/static/`: `default-src 'none'; frame-ancestors 'none'` | pages: nonce policy (proxy); `/mcp`, `/.well-known/`, `/_next/static/`: `object-src 'none'; base-uri 'self'; frame-ancestors 'none'` |
| `X-Content-Type-Options` | `nosniff` | `nosniff` | `nosniff` |
| `X-Frame-Options` | `DENY` | `DENY` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | `same-origin` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | 11 powerful features disabled (`=()`) | same | same |
| Kept | existing cache headers | `X-Robots-Tag` noindex | `X-Robots-Tag` noindex, `Cache-Control: no-store` |

Public application document policy, default build (`N` is the request nonce):
`default-src 'self'; script-src 'self' 'nonce-N'; style-src 'self' 'unsafe-inline';
img-src 'self' blob: data:; font-src 'self'; connect-src 'self' blob:; worker-src 'self';
frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'; manifest-src 'self'`.
There is no `'unsafe-inline'` and no `'unsafe-eval'` for scripts. Styles keep
`'unsafe-inline'` and carry no nonce, because a style nonce would disable it for
the style attributes React renders. Development builds also allow
`'unsafe-eval'` for React debugging; production never does. Provider flags read
by the proxy widen it only when enabled:

- `NEXT_PUBLIC_ADSENSE_ENABLED=true` adds `'strict-dynamic'` to scripts and
  `https:` to connect, image and frame sources. Google supports only nonce-based
  policies and documents no origin list. Under `'strict-dynamic'` the browser
  ignores `'self'` and host sources, and a script created through DOM APIs by
  already-running script inherits trust. Injected markup stays blocked.
- `NEXT_PUBLIC_SUPPORT_ENABLED=true` adds
  `https://challenges.cloudflare.com` to scripts and frames (Turnstile).

Worker policy, for `/_next/static/`, `/vendor/` and `/sw.js`:
`default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' blob:;
worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none';
frame-ancestors 'none'`. A response policy on a script file takes effect only when
that file becomes a worker. Every Turbopack worker starts from one shared
bootstrap file, with the entry named in the URL fragment, so all workers share
this policy. `'wasm-unsafe-eval'` serves the QPDF, HEIC and PDF.js WebAssembly
and permits no string evaluation. `blob:` covers the HEIC decoder's nested
worker. Static files are cached as before (`immutable`); `sw.js` is not: since
v0.6.1 M4 it is served with `Cache-Control: no-cache`.

Caching and rendering: every document is rendered per request and sent with
`private, no-cache, no-store`. `/`, `/discover`, `/privacy`, `/about`,
`/guide`, `/workflows` and the 404 page lose their former year-long `s-maxage`
edge cache. The service worker still stores successful navigations. Offline it
replays a stored document with its stored policy, so the nonce pair stays
consistent, but the nonce is reused and not fresh.

Recorded limitations, still open under DEF-02:

- Per-worker narrowing is impossible while all workers share one bootstrap URL
  (BLOCKED_WORKER_RESOURCE_IDENTITY, an M3 dependency).
- With AdSense or Turnstile enabled, the sources were verified against
  local provider doubles only. The `'strict-dynamic'` trust propagation in
  AdSense builds is an open provider-security decision for AdSense activation.
- Reporting pages use `script-src 'self' 'nonce-N' 'strict-dynamic'` and leave
  connect, frame, image and form sources unrestricted. The Stytch browser SDK
  documents no CSP origins, and its sign-in journey cannot be qualified without
  live credentials.
- Production responses can be verified only after an authorized deployment. The
  v0.8.0 release acceptance on 2026-12-14 confirmed the public application's
  nonce policy and fixed headers, and the headers of anonymous Reporting
  responses. It did not exercise enabled providers or a signed-in journey.

## Browser runtime assets

The released v0.3-and-later application source serves same-origin
`/vendor/pdfjs/6.4.299/` (native worker and standard fonts) and
`/vendor/qpdf/12.4.2/` (pinned JS/WASM), with manifests and retained licenses.
pdf-lib 1.17.1 runs only in its bundled dedicated mutation worker. Engines
activate at operation time; normal builds consume committed artifacts rather
than compiling QPDF. User PDF/image processing remains browser-local, with no
conversion endpoint. PDF assets cache on demand and are not shell precache.
Batch 6 validated these candidate assets in the non-root standalone container;
that evidence does not deploy v0.3 or describe current live production assets.

The service worker and manifest are served from the application origin.

v0.6.1 M4 (DEF-04) replaced the static worker. Builds must run through
`npm run build`. It creates the build's offline generation; a bare `next build`
without `IWORKHERE_OFFLINE_GENERATION` fails. The generation is compiled into
the server code, so standalone servers, containers and `next start` serve the
same generation on every restart and replica, and nothing must be set at
runtime. `/sw.js` (route handler, `no-cache`) embeds it, and documents send
`x-offline-generation`. The single cache is `iworkhere-shell-g1-<generation>`.
A new deployment's worker installs in the background and waits until the
visitor's tabs of the previous deployment are closed. No tab is claimed or
reloaded. It then retires older and legacy caches, so pages warmed under an
earlier deployment must be visited online again before offline use. Vercel
deployment IDs and Skew Protection are not used.

The current worker keeps clean same-origin HTML network first. It stores a
successful document only when its generation and nonce policy match the
worker's requirements. Offline it replays the stored response for that path
or returns 503. Static assets are cache first only under the allowlisted
prefixes. Query-bearing requests, API, RSC/prefetch/data, cross-origin
requests, root files and error responses stay out of Cache Storage.
See [ServiceWorkerRegister](components/ServiceWorkerRegister.md) for the
allowlist, install ordering and legacy cache retirement. Offline
use requires a prior online visit to warm the relevant assets.

The HEIC decoder remains lazy: its Worker and decoder assets load from local
application assets after a HEIC source is selected, with no external conversion
service. The runtime retains
`/licenses/heic-to-LICENSE.txt` and
`/licenses/libheif-COPYING.txt`, plus `/THIRD_PARTY_NOTICES.md`.

For internet-facing hosting, run the application behind the platform ingress,
load balancer, or a separately managed reverse proxy. TLS termination and
deployment are outside this application image. No Docker registry publication
or automated deployment is configured. The owner approved the HEIC
production-license gate after reviewing the evidence bundle. Exact-SHA hosted
readiness passed for the frozen v0.2 implementation candidate; its release
preparation sets `HEIC_RELEASE_READY=YES` and `V0_2_RELEASE_READY=YES`.
The earlier pre-deployment state is historical; Delivery 2 production launch
is recorded below. The v0.3.0 source candidate passed readiness and release
preparation with application package metadata at 0.3.0, and was later
integrated and deployed. Its release-prepared PDF assets describe the current
live production runtime recorded below.

## Opt-in production integrations

See [ADVERTISING](ADVERTISING.md) and [OBSERVABILITY](OBSERVABILITY.md). NEXT_PUBLIC_ADSENSE_ENABLED and NEXT_PUBLIC_OBSERVABILITY_ENABLED default false; exact true is explicit opt-in. Next public flags are baked at build time. Docker builder accepts each as a build argument with false defaults. Container validation forces false. Rebuild after changing flags; a runtime variable alone cannot activate an already-built browser bundle. Ad activation additionally requires verified ownership, site Ready, ads.txt Authorized and applicable Google-certified CMP / Privacy & messaging. Meta and ads.txt work while disabled. No public activation or deployment is performed by this implementation. Runtime stdout remains active; explicit server-only OBSERVABILITY_PERSISTENCE_ENABLED=true additionally enables Neon writes through OBSERVABILITY_DATABASE_URL. CRON_SECRET protects public-project maintenance. Dashboard uses only OBSERVABILITY_DASHBOARD_DATABASE_URL with read-only grants; no secret is NEXT_PUBLIC.

## v0.3.1 Vercel Web Analytics integration

v0.3.1 was formally released and publicly deployed on 2026-10-06. Vercel Web
Analytics is enabled for the public Production deployment, with URL query/hash
redaction and no Vercel custom events. The public Vercel project continuously
deploys `master`; this deployment behavior is independent of numbered release
integration. v0.4.0 was subsequently released on 2026-10-08 and v0.4.1 on
2026-10-11; neither the later PR #28 source merge nor a numbered GitHub
release is by itself proof of a specific Vercel production deployment. See the verified
[v0.3.1 launch report](reports/V0_3_1_VERCEL_WEB_ANALYTICS_LAUNCH_REPORT.md).

The public build-time flag is `NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED=true` for
Production only. Preview, Development, local E2E and container builds remain
off by default. The app-owned `beforeSend` policy strips URL queries and
fragments and drops malformed or unexpected events.

No public route denylist is currently needed.

Version 2 uses Vercel Resilient Intake, so validation must not hard-code one
fixed analytics script/intake URL. Enabling Web Analytics can create
Vercel-managed insight/intake routes after deployment. No analytics token or
browser secret belongs in repository environment files.

The independent protected dashboard project is not enrolled in this feature by
default. Speed Insights, custom Vercel events and Web Analytics API ingestion are
separate future decisions.

See the frozen Vercel Web Analytics integration plan,
the [implementation evidence](reports/V0_3_1_VERCEL_WEB_ANALYTICS_IMPLEMENTATION_REPORT.md),
the [documentation reconciliation audit](reports/V0_3_1_DOCUMENTATION_RECONCILIATION_REPORT.md),
and [Production observability](OBSERVABILITY.md).

## Environment variable contract

The committed `.env.example` and `dashboard/.env.example` files contain safe
local defaults and empty secret placeholders. Secret-bearing env files are
ignored by Git. The matrix below describes source reads, not configured
production state.

| Name | Owner / visibility | Required when | Default / off behavior | Production | Preview | Development | Secret? |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_OBSERVABILITY_ENABLED` | Root / public build-time | Browser transport intentionally enabled | Unset/false uses local providers only | False until explicitly activated | False | False | No |
| `NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED` | Root / public build-time | Public Web Analytics intentionally enabled | Only exact true enables; unset/false is off | True only after external public-project activation | False | False | No |
| `OBSERVABILITY_PERSISTENCE_ENABLED` | Root / server-only | Durable metric writes intentionally enabled | Unset/false skips Neon connection | False until provisioned | False | False | No |
| `OBSERVABILITY_DATABASE_URL` | Root / server-only | Persistence enabled | Empty; no DB connection | Writer credential after schema migration | Empty; never production DB | Empty or isolated local DB | Yes |
| `CRON_SECRET` | Root / server-only | Public maintenance cron configured | Empty; endpoint fails closed | Set after cron setup | Empty | Empty | Yes |
| `NEXT_PUBLIC_ADSENSE_ENABLED` | Root / public build-time | External AdSense gates pass | Unset/false renders no script or slots | False until ownership/site/CMP readiness | False | False | No |
| `OBSERVABILITY_DASHBOARD_DATABASE_URL` | Dashboard / server-only | Dashboard requests need database results | Empty; dashboard shows unavailable state | Read-only credential after project protection | Empty; never production DB | Empty or isolated read-only DB | Yes |
| `VERCEL_ENV` | Vercel / build and server runtime | Supplied by Vercel; never set manually | Absent: standalone ad policy (exact public flag plus production NODE_ENV) | `production` | `preview`: ads denied even with the public flag | Absent | No |
| `NODE_ENV` | Next.js / runtime | Set by Next.js | Framework-managed; do not set manually in deployment | `production` | `production` for deployed preview | `development` for `next dev` | No |
| `E2E_BASE_URL` | Playwright / test runner | E2E intentionally targets an already-running runtime | Unset; Playwright manages its local production server | Not an app setting | Not an app setting | Optional external test target | No |
| `E2E_RUN_ID` | Playwright / test runner | E2E report identity override | Generated when unset; container smoke supplies it | Not an app setting | Not an app setting | Optional test report override | No |
| `VITEST_RUN_ID` | Vitest / test runner | Shared report identity supplied by verify/CI | Generated when unset | Not an app setting | Not an app setting | Generated or supplied by tooling | No |
| `DOCKER_START_TIMEOUT_SECONDS` | Windows dev helper | `npm run docker:ready` needs a custom wait limit | 180 seconds | Not applicable | Not applicable | Positive integer override; unset uses 180 | No |

Production and Preview values are external operator configuration. Public flags
are compiled into the client bundle; changing them requires a new build. Do not
put credentials in public-prefixed variables. Root and dashboard deployments
must not share a writable dashboard credential.

`ComSpec` and `npm_execpath` are read only as Windows/npm process-launch
facilities by helper scripts. `NEXT_TELEMETRY_DISABLED` is set internally by
validation helpers. `VERIFY_TEST_VALUE` is isolated to the verify-script test
fixture. They are not deployment variables and must not contain credentials.


## General contact (v0.4.3) - implementation and Production operation

### Implemented application contract

The contact page, form, `POST /api/contact` and direct Resend sender are
implemented. The endpoint applies strict request validation, a 64 KiB
streaming body limit, same-origin `Origin` validation and a honeypot. Missing
required configuration fails closed with `503`; the page itself still renders
and the form reports that contact is unavailable. The application has no
in-memory per-instance rate limiter and no Contact database. Report Issues is
a separate integration and remains default-off unless independently enabled.

### Current verified Production operation - 2026-10-21

The Production deployment `dpl_F2KcjMqiiAz1WkAupbMtuGWvo8zN` was READY and ran
source `854477488ca5dddad9a47cc4a5036b3fba1bbf37`. The required variables
`RESEND_API_KEY`, `CONTACT_TO_EMAIL` and `CONTACT_FROM_EMAIL` were present in
Production scope; their values are not documented here. One authorized
Production request returned HTTP 200 (`{"ok":true}`) at `2026-10-21T17:42:59Z`.
The inbox delivery was confirmed from `contact@iworkhere.space` to
`dailephd@gmail.com`; SPF and DKIM passed and Reply-To matched the submitted
sender. The Production Firewall rule for `POST /api/contact` was verified
enabled and published, limiting requests to 5 per 300 seconds per client IP
with HTTP 429 on excess.

### Configuration contract for future environments or deployments

Contact delivery on Vercel requires the server-side system marker and Production environment identity. Preview, Development, custom targets and incomplete hosted identity return the existing unavailable response before any provider call. Scope the three delivery credentials to Production. Changes to targeting apply to new deployments, so review older previews separately.

The source implementation does not configure external Resend or Vercel
settings. Contact delivery requires the following independently configured
variables. Do not prefix them with `NEXT_PUBLIC_`.

| Name | Owner / visibility | Required when | Off / fail-closed behavior | Secret? |
| --- | --- | --- | --- | --- |
| `RESEND_API_KEY` | Root / server-only | Contact delivery | Missing answers `503`; no SDK call | Yes |
| `CONTACT_TO_EMAIL` | Root / server-only | Contact delivery | Missing answers `503`. There is no built-in default address, and the inbox is never shown publicly | Treat as private |
| `CONTACT_FROM_EMAIL` | Root / server-only | Contact delivery | Missing answers `503`. Must be an address on a Resend-verified sending domain | No |
| `CONTACT_FROM_NAME` | Root / server-only | Optional | Default `iworkhere.space` | No |
| `CONTACT_SUBJECT_PREFIX` | Root / server-only | Optional | Default `[iworkhere.space contact]` | No |
| `ALLOW_REAL_CONTACT_EMAIL_TEST` | Operator shell | Reserved for an explicitly authorized live test | No code path reads it in v0.4.3; keep `false` | No |

The contact settings are independent of `NEXT_PUBLIC_SUPPORT_ENABLED` and the
`SUPPORT_*` settings: Contact can operate with Report Issues disabled, and
enabling one does not enable the other. For each future environment or
redeployment, configure the required values in the appropriate protected
environment scope, verify the sender domain with Resend, and provide a
deployment-level rate limit for `POST /api/contact`. The application itself
does not rate-limit requests. Review the `/privacy` "Contact Us messages"
section; Contact messages are not stored in a site database and the form
promises neither a reply nor a response time. A successful provider response
does not by itself guarantee inbox delivery.

### Historical Batch 4 preparation checkpoint

At the original Batch 4 implementation checkpoint, before Production setup,
the contact page and API had only been tested with provider substitutes; no
Production variables or Firewall rule had been configured and no real email
had been sent. Those statements describe that historical checkpoint, not the
Production state verified on 2026-10-21 above.

## Exact-SHA diagnostic hotfix deployment

For CLI production uploads, supply the tested commit as both runtime/build VERCEL_GIT_COMMIT_SHA; deployment metadata alone did not populate it. Keep this value per deployment, not pinned at project scope. Apply additive observability migrations and read-only grants before deploying protected dashboard then public app. See dashboard/DEPLOYMENT.md and the durable production diagnostic hotfix report. The 2026-10-03 diagnostic hotfix report records the deployment state before Delivery 2 integration. Verified historical
production evidence is recorded below; the latest production deployment
identity is not established by that historical launch record.

## v0.4.2 GitHub release and deployment distinction — 2026-10-20

The v0.4.2 GitHub Release was published on 2026-10-20 from the master release
commit after its release PR and exact-SHA CI gates passed. This does not by itself
identify or verify a Vercel production deployment. The deployment identity and
health must be confirmed from Vercel deployment records.

## Historical v0.4.1 GitHub release and deployment distinction — 2026-10-11

The v0.4.1 GitHub Release — UI and Converter updates — was published
2026-10-11. Its annotated tag targets `master` commit
`90a718458e6fd2e3e80eb190cd7d55748bd1f6bb` (merged PR #32). All eight
required GitHub Actions checks completed successfully on that SHA. This verifies
the release source, not an exact deployed Vercel instance. The current
production deployment ID, deployed SHA and live smoke outcome were not
independently verified in this source-documentation review; consult Vercel
production deployment records before asserting them.

## Verified historical v0.3.1 production launch — 2026-10-06

The public Vercel project is `iworkhere-space`, linked to this GitHub repository
with automatic production deployment from `master`. The following SHA and
deployment ID identify the historical v0.3.1 launch, not the latest release.

v0.3.1 release merge / launch source:

`2c8c1dec611b228a73137c5ee8ae0a5cd60caab0`

v0.3.1 launch deployment:

`dpl_67zHEP485iQtHBiM4VNPaURo4iw6`

v0.3.1 launch deployment URL:

https://iworkhere-space-6f1o35an4-dailephds-projects.vercel.app

Public domain:

https://iworkhere.space

The deployment became READY at `2026-10-06T22:27:59.138Z`. Web Analytics is
enabled on the public project and
`NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED=true` is scoped to Production only;
Preview and Development remain off. Live acceptance verified automatic
page-view traffic, client navigation, query/hash redaction, file-input privacy,
no custom Vercel events, clean browser diagnostics and aggregated page-view data
receipt. Existing application observability and the separately protected
`iworkhere-observability` dashboard remained healthy.

Historical Delivery 2 and v0.3.0 deployment records remain valid historical
evidence but are not current production state.

Because the public Vercel project automatically deploys later `master`
commits, a documentation-only merge may create a newer production deployment SHA
without changing application runtime behavior. The source/deployment above is
therefore the durable v0.3.1 launch identity, not a promise that it remains the
newest Vercel deployment forever. Query Vercel deployment metadata when the
operationally current deployment ID/SHA is required.

## Vercel Analytics build defaults

`NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED` is a public build-time flag, not a secret.
Only exact `true` enables the integration. Production currently sets it to
`true`; Preview and Development remain absent/off. Docker exposes the flag as a
builder ARG with false default. Container smoke explicitly passes false; normal
Playwright server and PDF foundation validation also force false. Changing
runtime environment alone cannot activate an already-built browser bundle.

`npx tsx script/vercelAnalyticsSmoke.ts` builds an isolated copied project under `.my-dev-kit-workflow/` and writes unique evidence under `test-report/`. It does not overwrite the normal `.next` build or contact live intake. Image/document processing remains browser-local while explicitly enabled aggregate page views may use the network.

## Support reporting (v0.4.2 Batch 1) — provisioning and activation

Status: v0.4.2 support code is implemented and included in the published
GitHub Release. Production support activation remains separate. **Nothing below
is provisioned, deployed or verified against a live provider.**
Automated evidence uses a disposable PostgreSQL and isolated provider substitutes only.

| Name | Owner / visibility | Required when | Off / fail-closed behavior | Secret? |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPPORT_ENABLED` | Root / public build-time | The report entry is intentionally shown | Unset/false renders no entry, coordinator or registry projection | No |
| `NEXT_PUBLIC_SUPPORT_TURNSTILE_SITE_KEY` | Root / public build-time | Entry enabled | Absent key disables submission with a visible notice | No |
| `SUPPORT_TURNSTILE_SECRET` | Root / server-only | Intake | Missing secret answers `503`; no bypass exists | Yes |
| `SUPPORT_DATABASE_URL` | Root / server-only | Intake | Missing answers `503`, no receipt | Yes |
| `SUPPORT_WORKER_DATABASE_URL` | Root / server-only | Delivery worker | Missing answers `503` | Yes |
| `SUPPORT_GITHUB_TOKEN`, `SUPPORT_GITHUB_REPOSITORY` | Root / server-only | Private issue creation | Jobs fail `misconfigured` and retry; a public repository or `dailephd/iworkhere.space` is refused | Token: yes |
| `SUPPORT_RESEND_API_KEY`, `SUPPORT_EMAIL_FROM`, `SUPPORT_OPERATOR_EMAIL` | Root / server-only | Email | Jobs fail `misconfigured` and retry | Key: yes |
| `SUPPORT_DASHBOARD_BASE_URL` | Root / server-only | Triage links | Notifications say the link is not configured; must be `https` | No |
| `SUPPORT_GLOBAL_LIMIT` | Root / server-only | Optional | Default 120 reports per 10 minutes | No |
| `SUPPORT_RETENTION_ENABLED` | Root / server-only | Only after retention approval | Anything but `true` performs no purge | No |
| `CRON_SECRET` | Root / server-only | Worker invocation | Missing means every worker call is `401` | Yes |
| `SUPPORT_DASHBOARD_DATABASE_URL` | Dashboard / server-only | `/support` pages | Missing shows the unavailable state | Yes |
| `SUPPORT_MIGRATION_DATABASE_URL` | Operator shell | `npm run support:migrate` | Not an application setting | Yes |
| `SUPPORT_TURNSTILE_VERIFY_URL`, `SUPPORT_GITHUB_API_URL`, `SUPPORT_RESEND_API_URL`, `SUPPORT_DATABASE_HTTP_ENDPOINT` | Test / isolated environments only | Never in production | Provider URLs default to Cloudflare, GitHub and Resend; the database override is honoured only for an `http` loopback address | No |

Provisioning checklist (operator, external, not done by this change): a Neon support schema applied with `npm run support:migrate` plus
`database/support/roles.sql` and per-role credentials; a separately provisioned **private** GitHub support repository and a restricted
token; a verified Resend sender/domain and token; Cloudflare Turnstile site and secret keys; Vercel Firewall rate and bot rules for
`/api/support/report` (the application stores no IP address and offers only a global ceiling); `CRON_SECRET`; Vercel Authentication on
the dashboard project; and a reviewed `/privacy` disclosure and retention decision. The `/privacy` page carries
draft "Problem reports and suggestions" copy, but it has not received legal approval and its stated retention targets are not an
active deletion practice (`SUPPORT_RETENTION_ENABLED` defaults off); that approval is a separate unresolved activation requirement.
Do not set `NEXT_PUBLIC_SUPPORT_ENABLED=true` in production before these exist.

**Scheduling blocker.** `vercel.json` schedules only the daily observability maintenance (`15 2 * * *`). The plan targets support
delivery within 15 minutes in normal service. This change deliberately adds no schedule: sub-daily cron availability depends on the
Vercel plan, which is not verifiable from the repository. The hosting or queue decision (a plan that allows a 5-minute cron, or an
external scheduler calling `GET /api/support/deliver` with the bearer secret) must be made and verified before launch. With only a
daily schedule, delivery is not within 15 minutes and the target must not be claimed.

Production acceptance still required: one synthetic report traced from the public form -> receipt id -> support database row ->
outbox -> private GitHub issue -> Resend notification -> protected dashboard, including one deliberate recoverable provider failure.

## Branch and preview build selection

The Public, Dashboard and Reporting projects each use the `vercel.json`
at their project root. Git deployments are disabled for `master`,
`validation/**` and `release/**`. Use `preview/full/**` for deliberate
three-project preview acceptance. Other branches use Vercel's preview default.
GitHub Actions runs the release PR and merged-master checks independently.

Before merging, compare the three committed configurations with the effective
Vercel project roots, Git bindings, production branches and Ignored Build Step
settings. A project-level Ignored Build Step can enforce the same exclusions
while the production branch still contains an older configuration. On an immutable
validation ref, check deployment records for all three projects against the exact
SHA and confirm that existing production aliases still resolve to their prior
deployment IDs. Reporting requires access to the shared Dashboard source.

## Controlled production delivery

Use a supported Linux x64 environment, the locked dependencies and the exact
reviewed Vercel CLI version. Confirm the authenticated team, project, root,
runtime and effective production settings before building. Keep pulled
environment files in the protected build workspace. Record the frozen Git
source identity, project binding, CLI and runtime versions, lockfiles,
correspondence and material fingerprints. Supply and check the intended source
SHA and required build-time Vercel system context explicitly when the prebuilt
runner lacks them.

For each project, run `vercel pull --yes --environment=production` followed by
`vercel build --prod --standalone` after the applicable build-input admission.
Vercel CLI 62.2.0 supports `--standalone` to inline traced dependencies in the
function directories. Use `npm run verify:distribution -- --record-vercel`
to bind the public application's Next.js inventory to the self-contained
`.vercel/output`. Use `npm run verify:distribution -- --output --vercel <decision-file>`
with the publisher's exact Vercel inventory decision before uploading. Keep
that decision outside the tracked source and deployable output so it can bind
the final inventory. Retain all
three output directories, the public Next.js inventory and its traced files,
and record the routing configuration, static files, functions and bundled
dependencies for each. Record platform packaging changes and provider-generated
metadata separately from files verified byte for byte.

After exact artifact admission and before uploading Public and Dashboard, verify
protection for their generated staging URLs (including the generated Production
alias), and record the existing production domain assignments. Dashboard
requires All Deployments protection.

Stage only the retained Public and Dashboard outputs using
`vercel deploy --prebuilt --prod --skip-domain`. The flag skips custom domain
assignment. Access protection and release authorization apply to the upload.
Record the staged deployment ID, verify anonymous denial on protected URLs and
test the exact deployment through authorized access. Confirm the prior production
domain assignments again. After the GitHub release conditions and staged checks
pass, run `vercel promote <verified-deployment-id>` for each staged project.

Qualify Reporting's Production bundle locally. After the release gates pass,
deploy the verified Reporting output directly with `vercel deploy --prebuilt --prod`.
Keep `https://iworkhere-reporting.vercel.app/mcp` and its Live OAuth resource
contract. Verify discovery, the anonymous bearer challenge, authenticated
read-only reporting and runtime health. Retain the previous deployment ID for
rollback. Verify the Public origin, delivered codec and license bytes, and
Dashboard access against the same release evidence.

## Production configuration gate for release

Before authorizing a production deployment, inspect authoritative effective Production
metadata for `iworkhere-space`. Confirm complete inventory visibility with
decryption disabled. These test and isolated-environment variables must be
absent:

- `SUPPORT_GITHUB_API_URL`
- `SUPPORT_RESEND_API_URL`
- `SUPPORT_TURNSTILE_VERIFY_URL`

Any present override, omitted field, partial inventory, access error or
inconclusive inspection stops publication. Do not remove settings as part of
the check. Verify that the exact release source uses the approved HTTPS
defaults `https://api.github.com`, `https://api.resend.com` and
`https://challenges.cloudflare.com/turnstile/v0/siteverify`. Verify the
applicable advertising-denial and consent boundaries. Keep AdSense disabled.

Keep a redacted receipt with project, target, observation timestamp, inventory
completeness, each override's presence or absence, approved defaults, exact
release SHA and result. Do not retrieve credential values. GP-07 admitted
current configuration evidence for the implementation checkpoint. Operators
can still configure overrides, so a fresh check is mandatory before every
production-triggering release action.

## v0.6.1 production and preview reconciliation (2026-12-09)

The exact Production source is `9ad55f74359a34ca11b1ea5415c7e6e4fae8a65d` (merged PR #74). All three deployment
records are Ready:

| Application | Production deployment |
| --- | --- |
| Public | `dpl_Bk8SJQqdqKoGGxYuZ5fpivyQivcY` |
| Dashboard | `dpl_47hdUfv7nHGJRJMq4iMcnZLZSbNV` |
| Reporting | `dpl_5VxqyXgBW1KvMJoHui441Sbq7DeG` |

Public and Dashboard production domain aliases match those deployment IDs.
Build readiness is distinct from authenticated rendering and deployed
behavior acceptance. See [project status](project-status.md).

GP-07 pre-merge check passed for `26b30d861afc861c7612c814de79f86fbf54a83d` on 2026-12-09: 28 environment
entries, 25 Production-targeted entries, zero hidden Production entries;
all three prohibited endpoint overrides absent and approved HTTPS defaults
unchanged. The production AdSense enable flag was verified false; no TinyAdz
mode variable was present. No credential values were recorded.
Keep the fail-closed check mandatory for subsequent production-triggering
release actions.

Full-preview builds of all three applications and Reporting sibling-source
compilation passed, as did validation-branch suppression. Effective project
settings were accepted from retained authenticated settings, unchanged project
revisions and actual build receipts; the detailed settings endpoint returned
403 and was not treated as proof of absent settings. Per-application preview
selection remains future optimization.

### Preview isolation and future staging

The Dashboard Preview is deliberately database-unconfigured:
`OBSERVABILITY_DASHBOARD_DATABASE_URL` is targeted to Production only.
After Vercel Authentication, its unavailable message is expected, not proof
of database-backed rendering. Reporting Preview similarly fails closed with
503 when isolated OAuth configuration is absent. The owner deferred those
isolated runtime checks and physical-device acceptance for v0.6.1. Do not
replicate production database or Live OAuth credentials into Preview.

For future meaningful authenticated previews, implement the proposed
[persistent isolated staging plan](ROADMAP.md#planned-operational-maintenance--persistent-isolated-staging)
using separate synthetic data and least-privilege credentials. Keep ordinary
previews disconnected by default and preserve Vercel Authentication. Reporting
has an existing protected Test OAuth synthetic fixture; do not configure a
database credential in that fixture mode. Staging is not provisioned by this
documentation change.

### Post-publication acceptance (2026-12-10)

The annotated v0.6.1 tag and numbered GitHub Release were verified. The
coding-agent production acceptance report found no application defect.
Route metadata, sampled resource isolation, deployed service-worker checks,
malformed paths and legacy redirects passed. Public and Reporting security
headers, observed worker policy, and anonymous Dashboard protection passed.
The owner subsequently confirmed authenticated Dashboard rendering/metrics,
range selection and Stytch Live sign-in/consent passed on 2026-12-10. Direct
authenticated response header/cache-policy inspection remains unobserved;
existing qualified security evidence is accepted for closeout. Live
multi-generation transitions cannot be inferred from one
served generation; the existing hosted transition evidence is accepted.
See the maintenance ledger for limits
and dispositions. No extra production deployment is required.

### Documentation-only deployment checkpoint (2026-12-10)

After PR #75 merged, the production aliases were independently verified on
these Ready deployments, each derived from master
`77419d5b59a2b6a0176442f9aefd8c64e9b131c7`:

- Public (iworkhere.space): `dpl_F9ALGeu4hgJNLXdNDfpRmfPAYbGB`.
- Dashboard (dashboard.iworkhere.space): `dpl_DFJSA52JbiNF8sRbCYaX4mCjZXvc`.
- Reporting (iworkhere-reporting.vercel.app): `dpl_HMMEEBXFQZcuz38SFWBKN2nCBhRU`.

The verified source delta from the published v0.6.1 release is 12 Markdown
files. All merged-master application and CodeQL checks passed. The annotated
release tag still targets the original release commit; automatic documentation
builds do not move that tag or imply a new application release. This records
an observed deployment checkpoint, not perpetual alias identity. Step 8
closeout and compaction were accepted complete; no additional production
acceptance or deployment action is required for those cleanup tasks.

## v0.7.0 production record (2026-12-12)

Source `754cc7b9957576e667c340e48499947a81d1bf02`: Public
`dpl_GNgdrCTJMF1eq2yX7jTt8rLusNgk`, Dashboard
`dpl_F3W7A1uQoVjqkf6o61sqGE7eGKqG`, Reporting
`dpl_EEgh2VJScbiLwNZrGn5jMapydYdx`, each Ready on its production domain
by automatic assignment at the release checkpoint. The release-branch push
produced Preview deployments only. GP-07 passed before merge. Authenticated
Preview is still unprovisioned and both advertising providers remain disabled.
See [project status](project-status.md) for the Production acceptance scope and
limitations. This records the release deployment identities, not a permanent
claim that later documentation-only deployments cannot supersede them.

## v0.10.0 production record (2026-12-21)

All three applications were deployed from
`7d4d2c89a778900c03bcf9502085e1667b46df53` and confirmed Ready on 2026-12-21.

| Application | Production deployment |
| --- | --- |
| Public | `dpl_DNE6ZNYtNXS9K7fGKdGpB4iZaYkv` |
| Dashboard | `dpl_7nJFEwkrW1ha8P95dGyLZLQmiJwJ` |
| Reporting | `dpl_AoboejFY8KxxsrkJuTbPUEmcgoTD` |

Migration 004 and the Reporting role extension are applied. AdSense is disabled
and no TinyAdz configuration remains in the application. See
[project status](project-status.md#current-state-v0100) for acceptance results
and limitations. Later commits to `master` create newer deployments.

## v0.9.0 worker preparation and distribution

`script/build.ts` verifies advanced-utility byte identities through `script/advancedUtilityAssets.ts`, prepares the Background Remover module, and verifies the generated artifact before Next builds. `script/prepareBackgroundRemovalWorker.ts` bundles `src/module/tool/image/backgroundRemoval.worker.ts` and its admitted local dependency closure using the existing locked tsx 4.21.0 / esbuild 0.27.2 pair. It emits `public/vendor/background-removal-worker/0.9.0/worker.mjs`. The accepted R2 output was 33,583 bytes, SHA256 `d441d9310f322606b7940024753ac471bff7da997a1b1856bd29157690c6279f`. The browser constructs a native same-origin module worker from that URL. The existing worker-response CSP governs the asset and the same-origin ONNX import. Standalone runtime assembly and the container copy the public tree, with an HTTP identity and policy check in the private acceptance evidence.

For local development with the separately admitted private runtime inputs present, run `npm exec --offline -- tsx script/prepareBackgroundRemovalWorker.ts` from the project root before `npm run dev`. This is a manual preparation step. The generated asset is ignored. An automatic development launcher was unverified.

The v0.11.0 build prepares `public/vendor/background-removal-worker/0.11.0/worker.mjs` for Basic and Advanced operations. The prepared module is 36,014 bytes, SHA256 `82bf1d150ab5a4d19a11b2886c0be9d139a33c3435614fe46c3733e526054546`. The prior worker path and receipt describe the v0.9.0 build. The worker remains an operation-time asset under the existing worker CSP and offline policy.

The v0.9.0 release includes the exact U2NETP model and ONNX Runtime,
the reduced FFmpeg/LAME engine and its source and relinking materials, and
heic-to 1.5.2-rebuild.1 with matching source and recipient materials. The HEIC
package is a lockfile-pinned local archive copied into the container dependency
stage before `npm ci`. Tool help links to the staged static notices and archives.
These files use the existing public-directory and standalone/container copy.
The archives are downloaded on request and are outside offline shell precaching.

`npm run verify:distribution` checks the release owner's authorization, the
recorded license conditions, and the exact runtime and delivery materials.
The production build runs this check before compiling the application.
Verify the complete source and recipient downloads from the deployed origin
against the admitted hashes. The previously published decoder has a separate
historical remediation obligation. See the [third-party notices](../THIRD_PARTY_NOTICES.md).

## Image tool distribution

The application version selects an explicit distribution contract. Both
v0.11.0 and v0.11.1 bind to the same pinned single-thread AVIF encoder and
rebuild.2 HEIC decoder. v0.12.0 retains those pins and also verifies the
animation dependency pins, notices, source materials and production
correspondence. Its build reads `build-authorization-v0.12.0.json` beside the
rebuild.2 notices. The exact-output decision is a separate input.
Unconfigured versions fail admission. The rebuild.1
materials remain available for historical verification. The production build
checks release-specific build authorization, rights, and application
correspondence before compiling and records the exact output afterward.

The Global Planner recorded no known publisher-controlled AOM Necessary
Claims or triggering litigation. The AOM license must accompany the
implementation and its reciprocity and defensive-termination terms apply.
HEVC software redistribution rights are established for the selected codec.
The planner identified no demonstrated additional paid license requirement
for this offering and recorded residual patent uncertainty. See the
[third-party notices](../THIRD_PARTY_NOTICES.md).

Run `npm run verify:distribution -- --local` to check package, lockfile,
installed codec and delivery materials before local qualification. Use
`npm run build:private-candidate -- .` to compile the primary checkout with
provider integrations disabled and record `.next/candidate-distribution.json`.
An unused private v0.11.0 candidate workspace remains supported and records
`candidate-distribution.json` at its root. Serve private artifacts on loopback.

Before freezing a candidate, compare its tracked source against the trusted
source revision using
`npx --no-install tsx script/releaseSource.ts <trusted-revision> <candidate-revision>`.
The freeze must carry the complete tracked tree, including dotfiles,
instructions, sanitized configuration, CI, distribution materials, tests and
fixtures. Review intentional deletions in the trusted source revision before
assembly. Untracked configuration, dependencies, caches and generated build
output lie outside this source check. A distribution package can deliver
public runtime assets alongside its source archive. The source and external
asset inventory together must account for the corresponding application.

For a successor release, prepare production correspondence from the final
frozen source and lockfile and include the release in the first line of
`PRODUCTION-APPLICATION.txt`, following the existing archive layout. Use a
versioned archive name, such as `production-application-v0.11.1.tar.gz`, in
the existing decoder license directory. Carry
the exact package, lockfile and image integration members. Verify the archive
and adjacent public assets against the application actually built, including
rebuild and recipient delivery instructions. The publisher records the rights
dispositions and owner authorization for those release-specific build inputs,
including the correspondence archive SHA256. The historical authorization
continues to apply to its original inputs and inventory.

Before promotion, use
`npm run verify:distribution -- --candidate <candidate-directory>` for an
isolated artifact, or `npm run verify:distribution -- --output` in the primary
checkout. The publisher decision must identify the release and bind the
disposition and exact inventory digests. Keep the admitted output for
promotion. Every fresh compilation creates a new build generation and
requires its own inventory and output decision.

- **AVIF** ships only the pinned single-thread JS and WASM encoder. The installed
  browser provides decoding. Serve the [encoder license index](../public/licenses/jsquash-avif-2.1.1/NOTICE.html)
  with the browser assets and link it from the AVIF-capable controls. Verify
  the exact emitted JavaScript, WASM and original patent notices at the delivered
  origin. Record publisher facts relevant to AOM Patent License 1.0 §§1.2–1.3,
  including any Necessary Claims the publisher controls and any covered litigation.
  The admission record covers the pinned encoder and this offer. The offer processes local
  still images. Published device and video-streaming program terms do not
  establish a separate paid-license requirement for that offer.
- **HEIC** uses the admitted `1.5.2-rebuild.2` decoder.
  Serve the matching corresponding-source archive, recipient materials, and
  application integration supplement with equivalent network access alongside
  the downloadable worker. Verify
  prominent notices, LGPL and GPL copies, the exact production application
  correspondence and recipient recombination permissions. The standalone
  browser delivery does not transfer a User Product in a transaction that
  triggers additional installation information under GPLv3 §6. The retained
  instructions support local recombination and execution. The published HEVC
  Advance terms expressly discuss downloadable software, including free offers
  with exceptions. Obtain a scoped applicability determination for the actual
  publisher, distribution territories and browser-local still-image decoder
  when the admitted offer changes. The recorded review covers the v0.11.0
  offer and found no demonstrated additional paid license requirement. Any
  required coverage must be compatible with GPLv3 §§11–12.
- **Other image components** retain the published ImageTracerJS Unlicense,
  UPNG MIT and pako MIT and zlib notices, and the admitted U2NETP and ONNX
  Runtime notices. The new Background Remover worker reuses the same model and
  runtime bytes. Browser-provided JPEG, PNG, WebP and SVG features do not add
  an application-shipped codec.

Before promoting an output, verify its exact inventory under the owner decision.
After deployment, verify same-origin delivery of the admitted artifacts, notices
and source and recipient downloads. Preserve the earlier HEIC source-correspondence
record. The application is a private npm package distributed as a website. npm
registry publication, npm packing and installed CLI acceptance are `NOT_APPLICABLE`.

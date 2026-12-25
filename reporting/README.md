# Private aggregate MCP reporting service

Production reporting is live at `https://iworkhere-reporting.vercel.app/mcp`.
The service uses the restricted reader of the existing Neon observability
database. The service verifies Stytch Live token signatures and requires
active introspection.
An authorized caller needs the reporting scope and explicit operator enrollment.
Authenticated ChatGPT reporting passed all seven ranges. This Node 24 service
is deployed separately from the public app and `dashboard.iworkhere.space`.

Durable health evidence uses a fixed, read-only aggregate summary. Manual
collection is validated and automatic collection is deferred. Production
reports currently return `INSUFFICIENT_EVIDENCE` for monitoring health.
See [project status](../docs/project-status.md).
Keep the dashboard's Vercel Authentication on **All Deployments** unchanged.

## Report schema and measurement continuity

The existing `observability_report` tool serves schema version 1 with
`{ "schemaVersion": 1, "range": "30d" }`. The range also accepts `24h`,
`7d`, `90d`, `180d`, `1y` and `all`. `toolExecutionCount` counts legacy
`tool_executed` events. Newer explicit successes are a separate measurement,
so legacy execution activity can decline as clients upgrade.

The version 1 report makes no independent analytics reads. Version 2 takes
`{ "schemaVersion": 2, "range": "30d", "trafficFilter": "external" }`.
The required traffic filter accepts `external`, `internal`, `automated`,
`unknown`, or `all`. Both versions use the existing authenticated, read-only
tool. The application filter applies to measured events. Web Vitals,
operational health, and independent analytics keep their own scope. Null
signals an unavailable count. A recorded zero requires sufficient evidence.

Version 2 needs migration 004 and the narrow Reporting role extension. Both are
applied in Production as of v0.10.0. For any other environment, apply the manual
upgrade to the existing role before deploying the v2 implementation.
See [the operator order and permission audit](../database/observability/README.md#reporting-role-for-schema-version-2).

Optional Vercel analytics is disabled by default. Enable it with exact `true`
in `OBSERVABILITY_VERCEL_ANALYTICS_ENABLED`, an independently authorized
`OBSERVABILITY_VERCEL_ANALYTICS_TOKEN`, the Public project's
`OBSERVABILITY_VERCEL_ANALYTICS_PROJECT_ID`, and, when applicable,
`OBSERVABILITY_VERCEL_ANALYTICS_TEAM_ID`. Configure these on the protected
Reporting deployment independently of Dashboard. The summary uses seven
completed UTC dates and omits provider trends and referrer groups. Sessions
and Search Console remain unavailable. See [the shared reader settings](../dashboard/DEPLOYMENT.md#optional-vercel-web-analytics-reads).

## v0.6.1 deployment checkpoint (2026-12-09)

Production deployment `dpl_5VxqyXgBW1KvMJoHui441Sbq7DeG` is Ready on
`9ad55f74359a34ca11b1ea5415c7e6e4fae8a65d`; the public package is 0.6.1 and Reporting remains 0.1.0. Final hosted
Reporting/runtime and permission checks passed. An authenticated 24-hour
aggregate MCP call at 21:45:11 UTC succeeded after deployment; monitoring health
remains `INSUFFICIENT_EVIDENCE`. This positive call does not prove all negative
authorization cases or full tool coverage, and the response has no release SHA.
The 2026-12-10 production acceptance report additionally records successful
unauthenticated/fabricated-token refusal and discovery checks and all 30
supported tool identities. Full observed activity and credential-dependent
negative cases are not directly established; existing regression and permission
evidence is accepted for this release. The owner subsequently confirmed real
Stytch Live sign-in and consent PASS on 2026-12-10. Functional Reporting
acceptance is resolved on combined evidence. Direct sign-in response header
capture and the full live negative matrix are not claimed. Do not manufacture
traffic or disrupt working access.

The full-preview build resolved the shared Dashboard imports. Unconfigured
Reporting Preview correctly returned `503 configuration_unavailable`. The
owner deferred isolated Preview runtime acceptance for this release. Future
protected Preview acceptance should use the existing Stytch Test profile and
synthetic fixture where applicable, with a stable exact resource audience.
Never copy Live credentials into Preview or attach a database to fixture mode.
If separate database-backed staging is required, use only an isolated reader
and synthetic data under the [proposed staging plan](../docs/ROADMAP.md#planned-operational-maintenance--persistent-isolated-staging).

## Historical pre-activation checkpoint (2026-11-17)

At this checkpoint the configured resource was `https://iworkhere-reporting.vercel.app/mcp`.
`REPORTING_DATABASE_URL` is a sensitive, production-only variable in that project.
The existing observability database is reused; no database was created. Effective
reader privileges and all seven B1 report ranges were verified through a private
operator process. These reads do not establish authenticated MCP or ChatGPT access.

The authorized provider is the existing Stytch Live project. Its canonical issuer
is `https://eminent-plume-9461.customers.stytch.com`; discovery advertises S256,
authorization-code flow, DCR and `reporting:read`. The confidential client's secret
is stored only in protected settings. No new identity-provider project or database
was created. These setup facts do not prove actual Live token compatibility,
operator enrollment, introspection, revocation or ChatGPT acceptance. Before
activation, verify those against the resource-server contract below. No Test
token-profile exception is automatically generalized to Live.

Complete provider configuration and store its secrets through Vercel, explicitly
enroll the operator, then redeploy and run live OAuth/MCP acceptance. The operator
must complete ChatGPT connection installation and interactive OAuth consent.
With verified public resource/issuer configuration, unauthenticated requests
receive the SDK's 401 OAuth discovery challenge even before private credentials
or operator enrollment exist. Public metadata remains available without those
private settings. Requests carrying authorization still fail closed with 503
until complete private configuration is valid; no tool or database access occurs
in the bootstrap path.

Otherwise, missing configuration returns 503 without private data. Live reports
remain `INSUFFICIENT_EVIDENCE` where independent monitoring coverage is missing.

For actual Live token compatibility evidence before activation, the operator can
set `REPORTING_LIVE_VALIDATION_UNTIL` to an epoch-millisecond deadline no more than
15 minutes ahead. Complete private configuration and explicit operator enrollment
are still required. This mode only accepts the pinned Live issuer, JWKS,
introspection endpoint and canonical production resource. It checks signatures,
issuer, resource, timestamps and enrolled subject, then emits fixed non-identifying
compatibility facts to server output and always returns an authorization failure.
It cannot initialize tools or query the database. Expiration or invalid mode
configuration remains closed; removing the setting requires a separate reviewed
activation after provider evidence and the real auth profile pass validation.
Never add tokens, subjects, raw provider responses or credentials to this evidence.

For an explicit real-token revocation test, also set
`REPORTING_LIVE_VALIDATION_REVOKE=true` inside that same window. After signature,
enrollment and active client-bound authorization match, the probe revokes only
the presented in-memory access token at the pinned Live provider, then immediately
introspects that same token. It records fixed success/inactive booleans, never the
token or provider response. It also checks the actual Live profile in memory,
rejects the same token under an isolated empty enrollment policy, and verifies
expiry at a simulated instant after that signed token expires. These checks
never initialize tools or query the database, and still deny reporting. Normal requests never
revoke tokens. Remove **both** validation settings before real reporting acceptance;
a dangling revocation flag fails closed instead of enabling normal reporting.

### Verified Live profile

Real enrolled-operator Live requests independently established RS256, exact issuer
and signed resource audience, a `JWT` header and active Basic introspection with
`token_type=access_token`, exact current subject and configured client identity.
Introspection named only that client in `aud`, and shifted `iat`/`exp` together by
zero or one second forward with the same lifetime. `stytch-live` accepts only those
observed differences: RS256/`JWT`, exact signed resource, single configured client
introspection audience plus matching `client_id`, shifts of 0/+1 seconds and earlier
expiration. Both scopes and explicit subject enrollment remain mandatory on every
uncached request. The profile requires Vercel Production, the canonical reporting
resource and pinned Live issuer/JWKS/introspection endpoints. Test credentials,
Preview fixture/next-secret selection and arbitrary issuers cannot use it.

Compatibility evidence alone is not production/ChatGPT reporting acceptance. Keep
the deny-only gate until real revocation and required security checks pass.

## Ownership and contracts

`/oauth/authorize` hosts Stytch Test email-code login and the official Connected
Apps IdentityProvider consent component. Configure the Test public SDK token as
`NEXT_PUBLIC_STYTCH_PUBLIC_TOKEN` and enable the Frontend SDK for the exact origin
in the Stytch Test dashboard. Missing/non-Test public tokens render an unavailable
page. SDK session refresh must complete before consent is shown. OAuth query
handling, code issuance and redirects remain owned by Stytch's component.
This browser session never authorizes MCP access; the existing server token,
introspection, audience, scope and subject checks remain mandatory. No Test
identity is enrolled automatically. Keep production reporting OAuth settings
unset until separately authorized. Initial tests must use isolated staging.

If discovery returns `authorization_endpoint_not_configured_for_project`, configure the application
Authorization URL only after the page's SDK token/origin and login method are
enabled. Configure `reporting:read` in Connected Apps permissions using protected
account settings. Verify the returned issuer and full metadata before setting
resource-server variables; no issuer is inferred from project IDs or domains.

Verified Test custom-domain issuer:
`https://detailed-airship-7820.customers.stytch.dev`. Real operator PKCE acceptance
confirmed RS256, header `JWT`, active access-token introspection and revocation.
`REPORTING_OAUTH_PROFILE=stytch-test` permits this header only with the verified
issuer/JWKS/introspection endpoints and mandatory `token_type=access_token` from
introspection. Basic client authentication, exact resource audience, current scope
and explicit operator enrollment remain required. This Test issuer is rejected
on Vercel production and for the production MCP resource, including metadata.
Use a staging resource with its exact URL configured as the Connected App's
`access_token_custom_audience`; the default project audience is insufficient.
The first real Test token lacked that audience and was correctly not accepted.
Real Test acceptance also established that introspection returns a single client
audience rather than the JWT's custom resource audience. The Test profile requires
that audience and `client_id` to equal the configured confidential client. The JWT
must still name the exact reporting resource. Introspection may shift `iat` and
`exp` together by at most one second; the lifetime must match, both expiries must
be valid, and authorization uses the earlier expiry. The standard profile retains
its original resource-audience and expiry binding. This is a Test-only contract,
not approval for production activation or arbitrary future DCR clients.

### Protected Preview replacement acceptance

Retain `REPORTING_INTROSPECTION_CLIENT_SECRET` while storing the Connected App's
tested `next_client_secret` separately as sensitive
`REPORTING_INTROSPECTION_CLIENT_SECRET_NEXT`, scoped to the acceptance Preview
branch. Select `REPORTING_INTROSPECTION_CREDENTIAL_SLOT=next` and
`REPORTING_PREVIEW_FIXTURE=true` there only. Missing candidate credentials deny
access; there is no fallback to the old secret. The fixture mode requires the
pinned Test issuer/profile and Vercel Preview, rejects any database credential,
and labels MCP tool discovery and every report as synthetic. It uses B1's model
and strict DTO over fixed aggregate rows, not dashboard diagnostic/test loaders.
Production routes retain normal behavior and never accept this fixture mode.

Configure the Connected App's exact custom audience to the stable Preview branch
`/mcp` resource and redeploy after protected settings change. Run real PKCE OAuth,
introspection, discovery, seven ranges and revocation before promoting the next
secret to the primary setting. Keep the old Stytch credential valid until that
replacement acceptance passes; never finalize rotation based only on a build.
Only authenticated synthetic Preview replies include a SHA-256 credential
fingerprint header, permitting the acceptance client to prove the protected
candidate equals the tested next secret without exporting its value. Neither
unauthenticated replies, normal reports nor the strict DTO expose that identifier.

The `/mcp` Node route composes `src/lib/mcp.server.ts`. Official
`@modelcontextprotocol/server@2.4.0` owns Streamable HTTP, initialization,
2025 compatibility and 2026 per-request negotiation, discovery and invocation.
Fresh server instances serve requests; no session or event store must survive
between serverless invocations. Streaming subscriptions are disabled. Responses
may be JSON or request-scoped SSE. GET/DELETE receive the SDK's stateless 405.

The only tool is `observability_report`, with exact input
`{ "schemaVersion": 1, "range": "30d" }`. Ranges: `24h`, `7d`, `30d`, `90d`,
`180d`, `1y`, `all`. Rolling 24h is not yesterday. UTC receipt-time counts are
events, never unique users. B1's range/query/model/health/strict validation under
`../dashboard/src/lib/` are imported directly, never copied. Null Other identities
and unavailable measurements, source/percentile limitations and omitted rankings
retain B1 semantics. No support or raw diagnostic records are queried or returned.

`observability.server.ts` accepts only the exact three B1 query plans and their
parameters. A fourth, fixed transaction-local statement sets a 15s SQL timeout.
Neon 1.1.0 executes a read-only RepeatableRead transaction with B1's 15s abort
and streamed 128 KiB upstream bound before driver JSON decoding. Missing or broad
dashboard credentials fail closed. Only `REPORTING_DATABASE_URL` with username
`observability_reporting` is accepted; actual privileges still need independent
operator review. No production schema/grants are applied by the service.

DTO projection/validation occurs before MCP serialization: 24 KiB UTF-8 DTO,
64 KiB complete wire response, no truncation. Protocol errors retain SDK status,
code and correlation ID, with fixed safe text and only bounded version-negotiation
data. This error policy is not a substitute for B1's positive DTO schema.
No request, token, input, raw driver exception or diagnostic is logged.

Health uses B1 only. B2 provides no independent ingestion/cron/runtime-log collector.
Missing evidence yields INSUFFICIENT_EVIDENCE; actual proven rollup gaps remain
unhealthy. A recent timestamp or local fixture cannot prove production health.

## OAuth resource-server configuration

Copy `.env.example` to a private `.env.local` for isolated local setup. All settings
are server-only; there are no NEXT_PUBLIC secrets or browser-cookie authorization.
Production requires HTTPS endpoints and fails closed for absent configuration.
Only non-production loopback HTTP is accepted for local test issuers.

- `REPORTING_RESOURCE_URL`: exact canonical HTTPS endpoint ending `/mcp`.
- `REPORTING_OAUTH_ISSUER`: exact issuer identifier, including any trailing slash.
- `REPORTING_OAUTH_JWKS_URL`: operator-trusted signing-key endpoint. Token-controlled
  jku/x5u endpoints are never used. Standard profile: RS256/ES256 `at+jwt` access
  tokens. The separately verified, explicitly pinned Stytch profiles are described above.
- `REPORTING_OAUTH_INTROSPECTION_URL`: provider RFC7662 endpoint. Every request
  verifies JWT signature, issuer, audience equal to the resource, exp, nbf and
  required claims, then checks uncached active introspection with matching subject,
  issuer, audience and valid expiration. Scopes are the intersection of signed and
  current provider scopes. No positive token/key authorization cache.
- `REPORTING_INTROSPECTION_CLIENT_ID` / `_SECRET`: resource-server credentials for
  RFC7662 client_secret_basic endpoint authentication. These are not a user OAuth
  client-credentials grant. Redirects are rejected, provider reads have a shared
  5s deadline and 32 KiB bounds. Provider outage denies access.
- `REPORTING_ALLOWED_SUBJECTS`: nonempty JSON array of immutable, explicitly
  enrolled provider subject IDs. No public signup or arbitrary valid token grants
  analytics access. Changing this enrollment requires server-managed configuration.

Required scope: `reporting:read`. Missing/invalid tokens receive 401 with SDK
WWW-Authenticate discovery challenge; missing scope receives 403 insufficient_scope;
unenrolled subjects receive 403 access_denied. JWT validation never trusts decoded
claims before signature verification. Introspection must reflect disabled users,
revoked sessions/tokens and current scope/enrollment policy; providers that cannot
supply that behavior need a separately reviewed adapter, not a cached-active fallback.
Key rotation and retired keys are observed by fetching trusted JWKS per request.

`GET /.well-known/oauth-protected-resource` publishes resource, issuer, scope and
header bearer method only. Private configuration is never exposed. There is no
custom authorization server, authorization-code exchange, registration endpoint,
static API-key fallback, cookie session or SSO bypass. The eventual established
provider must offer OAuth authorization code + S256 PKCE, resource audience binding,
RFC8414/OIDC discovery and compatible CIMD, DCR or predefined client registration.
Prefer CIMD per current OpenAI guidance; configure only supported methods. Copy the
exact callback shown by ChatGPT when linking later; do not assume a legacy callback.
An actual provider and real linking must be provisioned and tested separately.

## Local validation

Requires Node 24. From the repository root:

```powershell
npm --prefix reporting ci
npm --prefix reporting run verify
npm --prefix reporting run dev
```

The service binds loopback port 3002 for development. `npm run verify` inside this
package runs typecheck, lint, fixture tests (including a real local HTTP MCP exchange
against a fake JWKS/introspection issuer) and a production build without credentials.
Unique reports are under `test-report/<RUN_ID>/`; CI uploads the full directory.
Tests use dependency composition only in test modules; production routes always use
real token validation and database adapters. No runtime fixture flag or test bypass.
The build deliberately uses Next's supported Webpack path: Turbopack's expanded
monorepo root picked up the unrelated public instrumentation during validation.
Webpack keeps application ownership local while compiling explicit external B1 imports.

## Deployment prerequisites (not performed)

Create a new Vercel project with Root Directory `reporting`, Node 24 and build
command `npm run build`. Include source files outside Root Directory so the explicit
B1 imports can be compiled/traced; `outputFileTracingRoot` covers the repository.
Install from this package's own lockfile. No root or dashboard install is required.
The reporting endpoint and public discovery must be network reachable without the
existing dashboard SSO intercepting requests; private data remains protected by
application OAuth and enrollment. Previews must have no production credentials.

For a new or replacement environment, operator-review and apply
`../database/observability/reporting-role.sql` in isolated development first;
inspect effective grants/PUBLIC privileges/memberships/ownership; provision the
separate reader and server-only OAuth secrets; configure provider PKCE/resource and
registration; verify revocation and operator enrollment; perform staged protocol,
privacy and least-privilege acceptance. The template intentionally rejects an existing
role and unsafe inherited PUBLIC privileges instead of silently changing shared grants.
No migrations or role startup provisioning. Do not reuse dashboard reader credentials.

A new staging endpoint requires separate deployment authorization before
it is linked in ChatGPT. Revoking provider authorization, removing the enrolled subject or
reporting secret disables access. No measurement data or dashboard SSO changes are
needed. Root Docker context and public TypeScript/lint exclude this deployment unit.

## Historical Live authorization page preparation

The separate `/oauth/live/authorize` route reuses the same official Stytch UI for
Live sign-in, configured only by `NEXT_PUBLIC_STYTCH_LIVE_PUBLIC_TOKEN`. It rejects
Test tokens and does not fall back to the existing Test SDK setting. The existing
Test `/oauth/authorize` route is unchanged. Without a Live public token the new
route renders unavailable. Enable the Live Frontend SDK for the exact origin in
protected Stytch settings before attempting login. This UI preparation does not
verify a Live issuer, introduce a Live JWT/introspection exception, enroll an
operator or activate production MCP access. Those require actual Live evidence.
Live discovery verified `https://eminent-plume-9461.customers.stytch.com` against
the public JWKS of project-live-ae041f72-d3fc-42f0-b375-196f556087a7. The Live UI
uses that exact SDK custom base URL so authorization-response issuer identifiers
match HTTPS discovery, rather than the legacy api.stytch.com project issuer.
Live SDK session cookies use separate names and the `/oauth/live` path, while the
existing Test SDK cookie settings remain unchanged. These UI sessions never
substitute for MCP bearer-token authentication and operator authorization.

## Verified specifications

- https://developers.openai.com/plugins/build/auth
- https://developers.openai.com/plugins/build/mcp-server
- https://modelcontextprotocol.io/specification/2026-07-28
- https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
- https://github.com/modelcontextprotocol/typescript-sdk (v2.4.0 package types inspected)

## Hosted integration gates

Reporting CI additionally runs the built production runtime with all private
configuration absent, scans client/server bundles, and uses a disposable pinned
PostgreSQL container for actual role grants and all seven B1 query/DTO checks.
`npm run test:runtime` uses only loopback and no credentials.
`npm run test:permissions` requires the CI-owned disposable container ID in
REPORTING_TEST_POSTGRES_CONTAINER; it accepts no connection URL and must never
be pointed at production. Reports remain unique under test-report/.

## Operational health diagnosis

The dashboard and MCP reader see persisted Neon data. They cannot independently prove that all ingestion requests or cron executions succeeded. The dashboard operator command `npm --prefix dashboard run health:audit` (from the repository root) performs a bounded, read-only operator audit using the B1 evidence query/projection/classifier and fixed operational runtime records. Set `VERCEL_CLI_PATH` to an existing authenticated Vercel CLI executable; supply the existing database connection through protected operator execution, never in a command argument or report. Example from the repository root: `vercel env run --environment production --project iworkhere-space --scope dailephds-projects -- npm --prefix dashboard run health:audit`. Reports go to a unique `test-report/observability-health-*/result.json`; raw logs and credentials are never saved. The audit does not inject platform credentials into the MCP service or automatically supply it monitoring evidence.

The operator audit reads a bounded recent log window, which by itself is partial. Schema 003 and the collector now retain operational observations in Neon. Manual collection was validated. Automatic collection is deferred, so complete preceding-24-hour monitoring has not been established. A database outage or unavailable log source stays explicit. The two previously flagged calendar dates have no retained raw events, daily rows or rollup markers as of the 2026-11-17 read-only audit; maintenance only marks event-bearing days, so these are not proven missing rollups and are not backfilled. Historical completeness remains unverified.

## Durable operational evidence

The hosted collector, seven-day schema003 retention, fixed aggregate health function, restricted roles, protected secret provisioning, coverage/recovery rules and corrected historical findings are specified in [OBSERVABILITY.md](../docs/OBSERVABILITY.md#durable-operational-evidence-003). Reporting uses the existing restricted reader and strict DTO. No platform token is added to the MCP runtime. Run the existing package verify and hosted PostgreSQL permission fixture; production activation requires reviewed migration and protected collector configuration. Missing coverage remains insufficient evidence.

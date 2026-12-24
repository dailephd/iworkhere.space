import "server-only";
import { createHash } from "node:crypto";
import { createMcpHandler, McpServer, OAuthError, requireBearerAuth } from "@modelcontextprotocol/server";
import { z } from "zod/v4";
import { RANGE } from "../../../dashboard/src/lib/range";
import { trafficFilterList } from "../../../dashboard/src/lib/aggregateQuery";
import { reportingRequestVariant } from "../../../dashboard/src/lib/reportingV2";
import { authenticationGate, authConfig, resourceConfig, protectedResourceMetadata, REQUIRED_SCOPE, type AuthConfig } from "./auth.server";
import { observe } from "./observability.server";
import { boundedBytes, boundedProtocolText, MAX_MCP_BYTES, reportResult, safeResponse, unavailableResult } from "./response";
import { FIXTURE_NOTICE, observePreviewFixture, previewFixtureEnabled } from "./previewFixture.server";
import { validateLiveProviderRequest } from "./liveProviderValidation.server";

export interface ReportingServiceOption {
    config: AuthConfig;
    fetcher?: typeof fetch;
    observe: (request: unknown) => Promise<unknown>;
    fixture?: boolean;
}
const legacyInput = z.strictObject({ schemaVersion: z.literal(1), range: z.enum(RANGE) });
const versionedInput = z.strictObject({ schemaVersion: z.union([z.literal(1), z.literal(2)]), range: z.enum(RANGE), trafficFilter: z.enum(trafficFilterList).optional() })
    .superRefine((value, context) => {
        if (value.schemaVersion === 2 ? value.trafficFilter === undefined : Object.hasOwn(value, "trafficFilter")) {
            context.addIssue({ code: "custom", path: ["trafficFilter"], message: "Traffic filter is required for schema version 2 only." });
        }
    }).meta({ oneOf: [
        { properties: { schemaVersion: { const: 1 } }, not: { required: ["trafficFilter"] } },
        { properties: { schemaVersion: { const: 2 } }, required: ["trafficFilter"] },
    ] });
/** Authentication is mandatory; synthetic data is selected only by guarded Preview composition. */
export function reportingService(option: ReportingServiceOption) {
    const gate = authenticationGate(option.config, option.fetcher);
    return async (request: Request): Promise<Response> => {
        const resource = new URL(option.config.resource), received = new URL(request.url);
        const origin = request.headers.get("origin");
        if (received.origin !== resource.origin || received.pathname !== resource.pathname || (origin !== null && origin !== resource.origin)) return safeResponse(403, "forbidden_origin");
        const auth = await gate(request);
        if (auth instanceof Response) { auth.headers.set("Cache-Control", "no-store"); return auth; }
        const handler = createMcpHandler(() => {
            const server = new McpServer({ name: "iworkhere-observability-reporting", version: "1.0.0" });
            server.registerTool("observability_report", {
                title: option.fixture ? "Synthetic Test observability report" : "Observability aggregate report",
                description: (option.fixture ? FIXTURE_NOTICE + " " : "Version 1 takes schemaVersion and range and retains the legacy all-traffic report. Version 2 also requires trafficFilter: external, internal, automated, unknown, or all. It selects application events only. Web Vitals, health, and independent provider aggregates keep their own scopes. ")
                    + "Read-only aggregates for 24h, 7d, 30d, 90d, 180d, 1y, or all history. Counts are measured events on the UTC server-receipt clock. Health requires independent evidence. Long-range Web Vitals use typical daily p75.",
                inputSchema: option.fixture ? legacyInput : versionedInput,
                annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
                _meta: { securitySchemes: [{ type: "oauth2", scopes: ["reporting:read"] }] },
            }, async (input: unknown) => {
                try {
                    const requestValue = reportingRequestVariant(input);
                    const result = reportResult(await option.observe(requestValue), requestValue.schemaVersion);
                    if (option.fixture) result.content.unshift({ type: "text", text: FIXTURE_NOTICE });
                    return result;
                }
                catch { return unavailableResult(); }
            });
            return server;
        }, { legacy: "stateless", responseMode: "auto", maxRequestBodySize: 16 * 1024, maxSubscriptions: 0 });
        try {
            const response = await handler.fetch(request, { authInfo: auth });
            if (!response.body) { response.headers.set("Cache-Control", "no-store"); return response; }
            // SDK legacy replies may use SSE. Bound the actual complete wire body too.
            const bytes = await boundedBytes(response, MAX_MCP_BYTES);
            const headers = new Headers(response.headers); headers.set("Cache-Control", "no-store"); headers.delete("Content-Length");
            // Authenticated synthetic Preview only: compare rotation slots without
            // exporting the high-entropy client secret or putting it in the DTO.
            if (option.fixture) headers.set("X-Reporting-Credential-Fingerprint", createHash("sha256").update(option.config.clientSecret).digest("hex"));
            const text = boundedProtocolText(new TextDecoder().decode(bytes), headers.get("content-type") ?? "");
            return new Response(text, { status: response.status, headers });
        } catch { return safeResponse(503, "reporting_unavailable"); }
        finally { await handler.close(); }
    };
}
export async function handleMcp(request: Request): Promise<Response> {
    try {
        const resource = resourceConfig(), received = new URL(request.url), expected = new URL(resource.resource);
        const origin = request.headers.get("origin");
        if (received.origin !== expected.origin || received.pathname !== expected.pathname || (origin !== null && origin !== expected.origin)) return safeResponse(403, "forbidden_origin");
        if (!request.headers.has("authorization")) {
            // Discovery needs no private credentials. This SDK gate can only deny;
            // it cannot initialize tools, enroll a subject or read the database.
            const challenge = requireBearerAuth({ requiredScopes: [REQUIRED_SCOPE], expectedResource: expected, resourceMetadataUrl: resource.metadataUrl, verifier: {
                async verifyAccessToken() { throw new OAuthError("invalid_token", "Invalid access token"); },
            } });
            const result = await challenge(request);
            if (result instanceof Response) { result.headers.set("Cache-Control", "no-store"); return result; }
            return safeResponse(503, "configuration_unavailable");
        }
        const config = authConfig();
        if (process.env.REPORTING_LIVE_VALIDATION_UNTIL !== undefined) return await validateLiveProviderRequest(request, config, Number(process.env.REPORTING_LIVE_VALIDATION_UNTIL), fetch, undefined, process.env.REPORTING_LIVE_VALIDATION_REVOKE === "true");
        if (process.env.REPORTING_LIVE_VALIDATION_REVOKE !== undefined) return safeResponse(503, "configuration_unavailable");
        const fixture = previewFixtureEnabled();
        return await reportingService({ config, observe: fixture ? observePreviewFixture : observe, fixture })(request);
    }
    catch { return safeResponse(503, "configuration_unavailable"); }
}
export function handleMetadata(): Response {
    try {
        const config = resourceConfig();
        return Response.json(protectedResourceMetadata(config), { headers: { "Cache-Control": "no-store" } });
    } catch { return safeResponse(503, "configuration_unavailable"); }
}

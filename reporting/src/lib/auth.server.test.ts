import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeJwt, generateKeyPair, SignJWT } from "jose";
import { authenticationGate, authConfig, protectedResourceMetadata, resourceConfig, STYTCH_TEST_ISSUER } from "./auth.server";
import { fixtureIssuer } from "../test/issuer";
let issuer: Awaited<ReturnType<typeof fixtureIssuer>>;
beforeEach(async () => { issuer = await fixtureIssuer(); });
afterEach(async () => { await issuer.close(); vi.unstubAllEnvs(); });
async function authorize(token?: string) {
    return authenticationGate(issuer.config)(new Request(issuer.config.resource, { headers: token ? { Authorization: "Bearer " + token } : {} }));
}
async function status(token?: string) { const result = await authorize(token); return result instanceof Response ? result.status : 200; }
describe("OAuth resource authentication and live operator authorization", () => {
    it("requires bearer token, scope and advertised discovery challenge", async () => {
        const result = await authorize(); expect(result).toBeInstanceOf(Response);
        expect((result as Response).status).toBe(401);
        expect((result as Response).headers.get("www-authenticate")).toContain(issuer.config.metadataUrl);
        expect((result as Response).headers.get("www-authenticate")).toContain("reporting:read");
        expect(issuer.state.calls).toBe(0);
    });
    it("accepts enrolled operator only after JWT and active introspection", async () => {
        expect(await status(await issuer.sign())).toBe(200); expect(issuer.state.calls).toBe(1);
        expect(issuer.state.authorization).toContain("Basic ");
    });
    it("rejects invalid signature even with valid kid and claims", async () => {
        const key = await generateKeyPair("ES256");
        const token = await new SignJWT({ scope: "reporting:read" }).setProtectedHeader({ alg: "ES256", kid: "fixture-key-1", typ: "at+jwt" }).setIssuer(issuer.config.issuer).setAudience(issuer.config.resource).setSubject("enrolled-operator").setIssuedAt().setExpirationTime("5m").sign(key.privateKey);
        expect(await status(token)).toBe(401); expect(issuer.state.calls).toBe(0);
    });
    it.each([{ iss: "https://wrong-issuer.example" }, { aud: "https://wrong-resource.example/mcp" }, { exp: 1 }, { nbf: 4102444800 }])("rejects invalid claims %j", async claim => { expect(await status(await issuer.sign(claim))).toBe(401); expect(issuer.state.calls).toBe(0); });
    it("rejects missing scope in signed or current authorization claims", async () => {
        expect(await status(await issuer.sign({ scope: "other:read" }))).toBe(403);
        issuer.state.scope = "other:read"; expect(await status(await issuer.sign())).toBe(403);
    });
    it("rejects a valid token belonging to an unenrolled subject", async () => expect(await status(await issuer.sign({ sub: "not-enrolled" }))).toBe(403));
    it("does not cache successful authorization or revoked active state", async () => {
        const token = await issuer.sign(); expect(await status(token)).toBe(200);
        issuer.state.active = false; expect(await status(token)).toBe(401); expect(issuer.state.calls).toBe(2);
    });
    it("refreshes trusted keys and rejects retired keys without stale cache", async () => {
        const old = await issuer.sign(); expect(await status(old)).toBe(200);
        await issuer.rotate(); expect(await status(old)).toBe(401); expect(await status(await issuer.sign())).toBe(200);
    });
    it("fails closed on inaccessible provider, malformed bearer, cookies and oversized tokens", async () => {
        issuer.state.unavailable = true; expect(await status(await issuer.sign())).toBe(401);
        expect(await status("x".repeat(10000))).toBe(401);
        const result = await authenticationGate(issuer.config)(new Request(issuer.config.resource, { headers: { Cookie: "access_token=private" } }));
        expect((result as Response).status).toBe(401);
    });
    it("requires complete private configuration and HTTPS outside local tests", () => {
        expect(() => authConfig({ NODE_ENV: "test" })).toThrow("configuration");
        expect(() => resourceConfig({ NODE_ENV: "production", REPORTING_RESOURCE_URL: "http://127.0.0.1/mcp", REPORTING_OAUTH_ISSUER: "https://issuer.example" })).toThrow("configuration");
        expect(() => authConfig({ NODE_ENV: "production", REPORTING_RESOURCE_URL: "https://reporting.example/mcp", REPORTING_OAUTH_ISSUER: "https://issuer.example", REPORTING_ALLOWED_SUBJECTS: "[]" })).toThrow("configuration");
    });
    it("public discovery metadata contains no private configuration", () => {
        expect(protectedResourceMetadata(issuer.config)).toEqual({ resource: issuer.config.resource, authorization_servers: [issuer.config.issuer], scopes_supported: ["reporting:read"], bearer_methods_supported: ["header"] });
        expect(JSON.stringify(protectedResourceMetadata(issuer.config))).not.toMatch(/secret|enrolled|password|introspect|jwks/);
    });
});

it("binds introspection to signed claims and rejects mismatched active state", async () => {
    for (const override of [{ sub: "another-operator" }, { iss: "https://wrong.example" }, { aud: "https://wrong.example/mcp" }, { exp: 1 }, { nbf: 4102444800 }]) {
        issuer.state.override = override; expect(await status(await issuer.sign())).toBe(401);
    }
});
it("withdraws enrolled operator access without trusting a previously accepted token", async () => {
    const token = await issuer.sign(); expect(await status(token)).toBe(200);
    issuer.config.subject = []; expect(await status(token)).toBe(403);
});
it("loads exact complete provider-neutral configuration and rejects bad enrollment", () => {
    const env = { NODE_ENV: "production" as const, REPORTING_RESOURCE_URL: "https://reporting.example/mcp", REPORTING_OAUTH_ISSUER: "https://issuer.example", REPORTING_OAUTH_JWKS_URL: "https://issuer.example/jwks", REPORTING_OAUTH_INTROSPECTION_URL: "https://issuer.example/introspect", REPORTING_INTROSPECTION_CLIENT_ID: "reader", REPORTING_INTROSPECTION_CLIENT_SECRET: "synthetic-private", REPORTING_ALLOWED_SUBJECTS: '["immutable-subject"]' };
    expect(authConfig(env).subject).toEqual(["immutable-subject"]);
    expect(() => authConfig({ ...env, REPORTING_ALLOWED_SUBJECTS: "[]" })).toThrow("configuration");
    expect(() => authConfig({ ...env, REPORTING_OAUTH_JWKS_URL: "https://user:pass@issuer.example/jwks" })).toThrow("configuration");
});

it("uses RFC form encoding for introspection client_secret_basic credentials", async () => {
    issuer.config.clientId = "reader: id"; issuer.config.clientSecret = "!:# +";
    expect(await status(await issuer.sign())).toBe(200);
    expect(Buffer.from(issuer.state.authorization.slice(6), "base64").toString()).toBe("reader%3A+id:%21%3A%23+%2B");
});

it("accepts Stytch JWT access tokens only with explicit profile and access-token introspection", async () => {
    issuer.config.issuer = STYTCH_TEST_ISSUER;
    const token = await issuer.sign({}, "JWT");
    expect(await status(token)).toBe(401);
    issuer.config.profile = "stytch-test";
    expect(await status(token)).toBe(401);
    issuer.state.override = { token_type: "id_token" }; expect(await status(token)).toBe(401);
    issuer.state.override = { token_type: "access_token", aud: [issuer.config.clientId], client_id: issuer.config.clientId }; expect(await status(token)).toBe(200);
    expect(issuer.state.authorization).toContain("Basic ");
    expect(await status(await issuer.sign({}, "id+jwt"))).toBe(401);
    expect(await status(await issuer.sign({ aud: "project-test-fixture" }, "JWT"))).toBe(401);
    expect(await status(await issuer.sign({ scope: "openid" }, "JWT"))).toBe(403);
    expect(await status(await issuer.sign({ sub: "not-enrolled" }, "JWT"))).toBe(403);
    issuer.state.active = false; expect(await status(token)).toBe(401);
});

it.each([-1, 0, 1])("binds Stytch introspection to its client and keeps the earlier expiry for offset %i", async offset => {
    issuer.config.issuer = STYTCH_TEST_ISSUER; issuer.config.profile = "stytch-test";
    const token = await issuer.sign({}, "JWT"), claim = decodeJwt(token);
    issuer.state.override = { token_type: "access_token", aud: [issuer.config.clientId], client_id: issuer.config.clientId, iat: claim.iat! + offset, exp: claim.exp! + offset };
    const result = await authorize(token);
    expect(result).not.toBeInstanceOf(Response);
    if (result instanceof Response) throw new Error("Expected authorized fixture");
    expect(result.expiresAt).toBe(Math.min(claim.exp!, claim.exp! + offset));
    for (const override of [{ aud: ["different-client"] }, { aud: [issuer.config.clientId, issuer.config.resource] }, { client_id: "different-client" }, { exp: claim.exp! + 2, iat: claim.iat! + 2 }, { iat: claim.iat! + offset + 1 }, { iat: undefined }]) {
        const valid = issuer.state.override; issuer.state.override = { ...valid, ...override };
        expect(await status(token)).toBe(401); issuer.state.override = valid;
    }
    expect(await status(await issuer.sign({ aud: issuer.config.clientId }, "JWT"))).toBe(401);
    expect(await status(await issuer.sign({ exp: 1 }, "JWT"))).toBe(401);
});

it("confines the Stytch Test profile to its verified issuer/endpoints and staging", () => {
    const env: NodeJS.ProcessEnv = { NODE_ENV: "production", VERCEL_ENV: "preview", REPORTING_RESOURCE_URL: "https://staging.example/mcp", REPORTING_OAUTH_ISSUER: STYTCH_TEST_ISSUER, REPORTING_OAUTH_JWKS_URL: STYTCH_TEST_ISSUER + "/.well-known/jwks.json", REPORTING_OAUTH_INTROSPECTION_URL: STYTCH_TEST_ISSUER + "/v1/oauth2/introspect", REPORTING_INTROSPECTION_CLIENT_ID: "fixture-client", REPORTING_INTROSPECTION_CLIENT_SECRET: "fixture-secret", REPORTING_ALLOWED_SUBJECTS: '["verified-subject"]', REPORTING_OAUTH_PROFILE: "stytch-test" };
    expect(authConfig(env).profile).toBe("stytch-test");
    for (const override of [{ VERCEL_ENV: "production" }, { REPORTING_RESOURCE_URL: "https://iworkhere-reporting.vercel.app/mcp" }, { REPORTING_OAUTH_ISSUER: "https://other.example" }, { REPORTING_OAUTH_JWKS_URL: "https://other.example/jwks" }, { REPORTING_OAUTH_INTROSPECTION_URL: "https://other.example/introspect" }, { REPORTING_INTROSPECTION_CLIENT_SECRET: "" }, { REPORTING_OAUTH_PROFILE: "unknown" }]) {
        expect(() => authConfig({ ...env, ...override })).toThrow("configuration");
    }
});

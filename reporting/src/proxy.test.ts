import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import config from "../next.config";
import { config as proxyConfig, proxy } from "./proxy";

// v0.6.1 M2-R1 (DEF-02): page documents get a request-specific nonce policy from the proxy; the
// MCP endpoint, discovery metadata and build output keep the configuration policy.
const SPOOFED = "QUFBQUFBQUFBQUFBQUFBQQ==";
const request = (url = "http://127.0.0.1/oauth/authorize") =>
    new NextRequest(url, { headers: { "x-nonce": SPOOFED, "content-security-policy": `script-src 'nonce-${SPOOFED}'`, authorization: "Bearer unchanged" } });
const nonceOf = (policy: string | null) => /'nonce-([A-Za-z0-9+/]{22}==)'/.exec(policy ?? "")?.[1];

describe("Reporting document nonce proxy", () => {
    it("gives every document a fresh nonce and ignores caller-supplied nonces", () => {
        const policy = [proxy(request()), proxy(request())].map(response => response.headers.get("content-security-policy"));
        const nonce = policy.map(nonceOf);
        expect(nonce[0]).toBeTruthy();
        expect(nonce[1]).toBeTruthy();
        expect(nonce[0]).not.toBe(nonce[1]);
        expect(policy[0]).not.toContain(SPOOFED);
        expect(policy[0]!.replace(/'nonce-[^']+'/, "'nonce'").split("; ").sort()).toEqual([
            "base-uri 'self'", "frame-ancestors 'none'", "object-src 'none'", "script-src 'self' 'nonce' 'strict-dynamic'",
        ]);
    });

    it("forwards only the trusted nonce to rendering and leaves authorization untouched", () => {
        const response = proxy(request());
        const forwarded = response.headers.get("x-middleware-request-x-nonce");
        expect(forwarded).toBe(nonceOf(response.headers.get("content-security-policy")));
        expect(forwarded).not.toBe(SPOOFED);
        expect(response.headers.get("x-middleware-request-authorization")).toBe("Bearer unchanged");
        expect(response.status).toBe(200);
        expect(response.headers.get("location")).toBeNull();
    });

    it("never matches the MCP endpoint, discovery metadata or build output", () => {
        const matcher = new RegExp(`^${proxyConfig.matcher[0]}$`);
        for (const path of ["/oauth/authorize", "/oauth/live/authorize", "/missing-reporting-route", "/"]) expect(matcher.test(path), path).toBe(true);
        for (const path of ["/mcp", "/.well-known/oauth-protected-resource", "/_next/static/chunks/app.js"]) expect(matcher.test(path), path).toBe(false);
    });

    it("keeps the M2 policy and no-store on the paths the proxy does not match, and no document policy elsewhere", async () => {
        const rule = await config.headers!();
        const all = Object.fromEntries(rule.find(item => item.source === "/:path*")!.headers.map(item => [item.key, item.value]));
        expect(all["Content-Security-Policy"]).toBeUndefined();
        expect(all["Cache-Control"]).toBe("no-store");
        for (const source of ["/mcp", "/.well-known/:path*", "/_next/static/:path*"]) {
            expect(rule.find(item => item.source === source)?.headers).toEqual([{ key: "Content-Security-Policy", value: "object-src 'none'; base-uri 'self'; frame-ancestors 'none'" }]);
        }
    });
});

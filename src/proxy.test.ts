import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../next.config";
import { config as proxyConfig, proxy } from "./proxy";

// v0.6.1 M2-R1 (DEF-02): the proxy owns the document policy and its request nonce; next.config.ts
// owns every other header and the worker policy. Expected values are written independently.
const SPOOFED = "QUFBQUFBQUFBQUFBQUFBQQ==";
const NONCE = /'nonce-([A-Za-z0-9+/]{22}==)'/;

function request(path = "/"): NextRequest {
    return new NextRequest(`http://127.0.0.1${path}`, {
        headers: { "x-nonce": SPOOFED, "content-security-policy": `script-src 'nonce-${SPOOFED}'` },
    });
}

function policyOf(path = "/"): Record<string, string> {
    const value = (proxy(request(path)).headers.get("content-security-policy") ?? "").replace(NONCE, "'nonce'");
    return Object.fromEntries(value.split("; ").map(item => {
        const [name, ...source] = item.split(" ");
        return [name, source.join(" ")];
    }));
}

afterEach(() => { vi.unstubAllEnvs(); });

describe("public document nonce proxy", () => {
    it("gives every request a fresh 16-byte nonce and never adopts a caller-supplied one", () => {
        const response = [proxy(request()), proxy(request())];
        const nonce = response.map(item => NONCE.exec(item.headers.get("content-security-policy") ?? "")?.[1]);
        expect(nonce[0]).toMatch(/^[A-Za-z0-9+/]{22}==$/);
        expect(nonce[1]).toMatch(/^[A-Za-z0-9+/]{22}==$/);
        expect(nonce[0]).not.toBe(nonce[1]);
        for (const [index, item] of response.entries()) {
            expect(item.headers.get("content-security-policy")).not.toContain(SPOOFED);
            // Rendering receives exactly the nonce of this response's policy.
            expect(item.headers.get("x-middleware-request-x-nonce")).toBe(nonce[index]);
            expect(item.headers.get("x-middleware-request-content-security-policy")).toBe(item.headers.get("content-security-policy"));
        }
    });

    it("allows scripts only from the origin and the request nonce in the default production build", () => {
        vi.stubEnv("NODE_ENV", "production");
        vi.stubEnv("NEXT_PUBLIC_ADSENSE_ENABLED", "false");
        vi.stubEnv("TINYADZ_MODE", "off");
        vi.stubEnv("NEXT_PUBLIC_SUPPORT_ENABLED", "false");
        expect(policyOf()).toEqual({
            "default-src": "'self'",
            "script-src": "'self' 'nonce'",
            "style-src": "'self' 'unsafe-inline'",
            "img-src": "'self' blob: data:",
            "font-src": "'self'",
            "connect-src": "'self' blob:",
            "worker-src": "'self'",
            "frame-src": "'none'",
            "object-src": "'none'",
            "base-uri": "'self'",
            "form-action": "'self'",
            "frame-ancestors": "'none'",
            "manifest-src": "'self'",
        });
    });

    it("widens sources only for enabled providers and never adds inline or string-evaluation permission", () => {
        vi.stubEnv("NODE_ENV", "production");
        vi.stubEnv("NEXT_PUBLIC_ADSENSE_ENABLED", "true");
        vi.stubEnv("TINYADZ_MODE", "demo");
        vi.stubEnv("NEXT_PUBLIC_SUPPORT_ENABLED", "true");
        const policy = policyOf();
        expect(policy["script-src"]).toBe("'self' 'nonce' 'strict-dynamic' https://cdn.apitiny.net https://challenges.cloudflare.com");
        expect(policy["connect-src"]).toBe("'self' blob: https: https://cdn.apitiny.net");
        expect(policy["img-src"]).toBe("'self' blob: data: https:");
        expect(policy["frame-src"]).toBe("https: https://challenges.cloudflare.com");
        expect(Object.values(policy).join(" ")).not.toMatch(/'unsafe-eval'|'wasm-unsafe-eval'/);
        expect(policy["script-src"]).not.toContain("'unsafe-inline'");
    });

    it("adds string evaluation only to development builds", () => {
        vi.stubEnv("NODE_ENV", "development");
        expect(policyOf()["script-src"]).toContain("'unsafe-eval'");
    });

    it("matches documents and APIs but never hashed output, vendor modules or the service worker", () => {
        const matcher = new RegExp(`^${proxyConfig.matcher[0]}$`);
        for (const path of ["/", "/tool/calculator", "/no-such-page", "/api/health", "/robots.txt", "/manifest.webmanifest"]) expect(matcher.test(path), path).toBe(true);
        for (const path of ["/_next/static/chunks/app.js", "/_next/image", "/vendor/qpdf/12.4.2/qpdf.wasm", "/sw.js"]) expect(matcher.test(path), path).toBe(false);
    });
});

describe("next.config.ts security headers", () => {
    it("sets no document policy and gives worker-capable resources the worker policy", async () => {
        const rule = await nextConfig.headers!();
        const all = Object.fromEntries(rule.find(item => item.source === "/:path*")!.headers.map(item => [item.key, item.value]));
        expect(all["Content-Security-Policy"]).toBeUndefined();
        expect(all["X-Content-Type-Options"]).toBe("nosniff");
        expect(all["X-Frame-Options"]).toBe("DENY");
        const worker = [
            "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "connect-src 'self' blob:", "worker-src 'self' blob:",
            "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
        ];
        for (const source of ["/_next/static/:path*", "/vendor/:path*", "/sw.js"]) {
            const headers = rule.find(item => item.source === source)?.headers ?? [];
            expect(headers.map(item => item.key), source).toEqual(["Content-Security-Policy"]);
            expect(headers[0].value.split("; ").sort(), source).toEqual([...worker].sort());
            expect(headers[0].value, source).not.toMatch(/'unsafe-eval'|'unsafe-inline'/);
        }
    });
});

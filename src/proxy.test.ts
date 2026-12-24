import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from "next/constants";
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
        vi.stubEnv("NEXT_PUBLIC_SUPPORT_ENABLED", "true");
        const policy = policyOf();
        expect(policy["script-src"]).toBe("'self' 'nonce' 'strict-dynamic' https://challenges.cloudflare.com");
        expect(policy["connect-src"]).toBe("'self' blob: https:");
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

describe("public dynamic route encoding", () => {
    it.each(["tool", "category", "guide", "workflows"])("rejects malformed %s parameters before routing", async family => {
        for (const slug of ["%E0%A4%A", "%C0%AF", "%ZZ", "%"]) {
            const response = proxy(request(`/${family}/${slug}?probe=1`));
            expect(response.status).toBe(400);
            expect(response.headers.get("cache-control")).toBe("no-store");
            expect(response.headers.get("content-security-policy")).toMatch(NONCE);
            expect(response.headers.get("x-robots-tag")).toBe("noindex");
            expect(response.headers.has("x-middleware-next")).toBe(false);
            expect(await response.text()).toBe("Bad Request");
        }
    });

    it.each([
        "/tool/slugify?probe=%E0%A4%A",
        "/tool/%73lugify",
        "/tool/%C3%A9",
        "/category/unknown",
        "/category/everyday",
        "/guide/prepare-image-for-upload",
        "/workflows/%70repare-image-for-upload",
        "/tool/%ZZ/deeper",
    ])("leaves %s to existing routing and metadata", pathname => {
        expect(proxy(request(pathname)).headers.get("x-middleware-next")).toBe("1");
    });
});

// v0.6.1 M4 (DEF-04): documents name the build's offline generation next to their own nonce policy.
describe("offline generation header", () => {
    const GENERATION = "0123456789abcdef0123456789abcdef";

    it("sends the artifact's generation with every document and keeps each nonce fresh", () => {
        vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", GENERATION);
        const response = [proxy(request("/tool/calculator")), proxy(request("/tool/calculator"))];
        expect(response.map(item => item.headers.get("x-offline-generation"))).toEqual([GENERATION, GENERATION]);
        const nonce = response.map(item => NONCE.exec(item.headers.get("content-security-policy") ?? "")?.[1]);
        expect(nonce[0]).not.toBe(nonce[1]);
    });

    it.each([["missing", undefined], ["uppercase", GENERATION.toUpperCase()], ["short", "abc123"], ["development marker", "development"]])("omits the header for a %s generation", (_label, value) => {
        if (value === undefined) vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", undefined as unknown as string);
        else vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", value);
        expect(proxy(request()).headers.get("x-offline-generation")).toBeNull();
    });
});

describe("next.config.ts offline generation", () => {
    const GENERATION = "fedcba9876543210fedcba9876543210";

    it("compiles a valid generation into server code only in the production build phase", () => {
        vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", GENERATION);
        expect(nextConfig(PHASE_PRODUCTION_BUILD).compiler).toEqual({ defineServer: { "process.env.IWORKHERE_OFFLINE_GENERATION": GENERATION } });
        // No client define: browsers never receive the generation from the bundle.
        expect(nextConfig(PHASE_PRODUCTION_BUILD).compiler?.define).toBeUndefined();
        expect(nextConfig(PHASE_PRODUCTION_BUILD).env).toBeUndefined();
    });

    it.each([["missing", undefined], ["malformed", "not-a-generation"], ["uppercase", GENERATION.toUpperCase()]])("refuses a production build with a %s generation", (_label, value) => {
        if (value === undefined) vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", undefined as unknown as string);
        else vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", value);
        expect(() => nextConfig(PHASE_PRODUCTION_BUILD)).toThrow(/IWORKHERE_OFFLINE_GENERATION.*npm run build/);
    });

    it.each([PHASE_PRODUCTION_SERVER, PHASE_DEVELOPMENT_SERVER])("neither requires nor embeds a generation in the %s phase", phase => {
        vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", undefined as unknown as string);
        expect(nextConfig(phase).compiler).toBeUndefined();
        vi.stubEnv("IWORKHERE_OFFLINE_GENERATION", GENERATION);
        expect(nextConfig(phase).compiler).toBeUndefined();
    });
});

describe("next.config.ts security headers", () => {
    it("sets no document policy and gives worker-capable resources the worker policy", async () => {
        const rule = await nextConfig(PHASE_PRODUCTION_SERVER).headers!();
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

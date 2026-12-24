import { getToolBySlug } from "@/module/tool/registry";
import { ToolPageTemplate } from "@/component/tool/ToolPageTemplate";

import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { ADSENSE_CLIENT, ADSENSE_SLOT, ADSENSE_SCRIPT, ADS_TXT, adsenseEnabled } from "./config";
import { initializeAdSlot, requiresAdvertisingDocument } from "./runtime.client";
import { AdSenseScript } from "@/component/common/AdSenseScript";
import { AdSenseEligiblePage } from "@/component/common/AdSenseEligiblePage";
import { captureError } from "@/module/observability";

vi.mock("@/module/observability", () => ({ captureError: vi.fn() }));
vi.mock("next/script", () => ({ default: (props: { id: string; src: string; crossOrigin: "anonymous"; strategy: string }) => <script async id={props.id} src={props.src} crossOrigin={props.crossOrigin} data-strategy={props.strategy} /> }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
const enable = () => { vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("NEXT_PUBLIC_ADSENSE_ENABLED", "true"); };

describe("shared advertising document navigation", () => {
    const home = new URL("https://iworkhere.space/");
    const discover = new URL("/discover", home);
    const eligible = new URL("/tool/uuid-generator", home);
    const protectedTool = new URL("/tool/password-generator", home);

    it("isolates cross-path AdSense navigation in both directions", () => {
        expect(requiresAdvertisingDocument(eligible, protectedTool, true)).toBe(true);
        expect(requiresAdvertisingDocument(protectedTool, eligible, true)).toBe(true);
        expect(requiresAdvertisingDocument(home, discover, true)).toBe(true);
    });

    it("preserves disabled, external, query and fragment navigation", () => {
        expect(requiresAdvertisingDocument(eligible, protectedTool, false)).toBe(false);
        expect(requiresAdvertisingDocument(eligible, new URL("https://example.com/"), true)).toBe(false);
        expect(requiresAdvertisingDocument(eligible, new URL("?count=2#guide", eligible), true)).toBe(false);
    });

    it("keeps private support forms out of AdSense documents", () => {
        enable();
        vi.stubEnv("VERCEL_ENV", "production");
        vi.stubEnv("NEXT_PUBLIC_SUPPORT_ENABLED", "true");
        const html = renderToStaticMarkup(<AdSenseEligiblePage><h1>JSON Formatter</h1></AdSenseEligiblePage>);
        expect(html).toBe("<h1>JSON Formatter</h1>");
    });
});

describe("centralized AdSense", () => {
    it("preserves script exceptions and excludes browser event payloads", () => {
        enable();
        const script = AdSenseScript();
        const onError = script!.props.onError as (error: unknown) => void;
        const error = new TypeError("Ad script initialization failed");
        onError(error);
        expect(captureError).toHaveBeenLastCalledWith(error, { boundary: "AdSenseScript", failureCategory: "ad-script" });
        onError({ type: "error", target: { input: "private input" } });
        expect(captureError).toHaveBeenLastCalledWith(expect.objectContaining({ message: "Ad script failed" }), { boundary: "AdSenseScript", failureCategory: "ad-script" });
    });
    it("has exact public identities and ads.txt", () => {
        expect(ADSENSE_CLIENT).toBe("ca-pub-7976885058339852");
        expect(ADSENSE_SLOT).toEqual({ header: "4100977160", right: "2496999884" });
        expect(readFileSync("public/ads.txt", "utf8")).toBe(ADS_TXT);
        expect(ADS_TXT).toBe("google.com, pub-7976885058339852, DIRECT, f08c47fec0942fa0\n");
    });
    it.each([undefined, "false", "TRUE", "1"])("disabled for flag %s", flag => expect(adsenseEnabled(flag, "production")).toBe(false));
    it("production is required in addition to explicit true", () => {
        expect(adsenseEnabled("true", "development")).toBe(false);
        expect(adsenseEnabled("true", "test")).toBe(false);
        expect(adsenseEnabled("true", "production")).toBe(true);
    });
    it.each(["preview", "development", "staging", ""])("denies a supplied non-production deployment environment %j even with the flag and production mode", environment => {
        expect(adsenseEnabled("true", "production", environment)).toBe(false);
    });
    it("permits only the production deployment environment, and only with the exact flag and production mode", () => {
        expect(adsenseEnabled("true", "production", "production")).toBe(true);
        expect(adsenseEnabled("false", "production", "production")).toBe(false);
        expect(adsenseEnabled("TRUE", "production", "production")).toBe(false);
        expect(adsenseEnabled("true", "development", "production")).toBe(false);
        expect(adsenseEnabled("true", "test", "production")).toBe(false);
    });
    it("keeps the standalone two-argument behavior when no deployment environment is supplied", () => {
        expect(adsenseEnabled("true", "production")).toBe(true);
        expect(adsenseEnabled("true", "production", undefined)).toBe(true);
        expect(adsenseEnabled("true", "development")).toBe(false);
        expect(adsenseEnabled("false", "production")).toBe(false);
    });
    it.each(["preview", "development", ""])("server gate renders no script, slot, label or placeholder for VERCEL_ENV %j despite an enabled production build", environment => {
        enable();
        vi.stubEnv("VERCEL_ENV", environment);
        const html = renderToStaticMarkup(<AdSenseEligiblePage><h1>JSON Formatter</h1></AdSenseEligiblePage>);
        expect(html).toBe("<h1>JSON Formatter</h1>");
        expect(html).not.toContain("google-adsense");
        expect(html).not.toContain("adsbygoogle");
        expect(html).not.toContain("Advertisement");
        expect(html).not.toContain("advertising area");
    });
    it("server gate composes both slots and the script for VERCEL_ENV production", () => {
        enable();
        vi.stubEnv("VERCEL_ENV", "production");
        const html = renderToStaticMarkup(<AdSenseEligiblePage><h1>JSON Formatter</h1></AdSenseEligiblePage>);
        expect(html.match(/id="google-adsense"/g)).toHaveLength(1);
        expect(html.match(/Advertisements/g)).toHaveLength(2);
    });
    it("renders no script, slot, label or empty placeholder when disabled", () => {
        vi.stubEnv("NEXT_PUBLIC_ADSENSE_ENABLED", "false");
        const html = renderToStaticMarkup(<AdSenseEligiblePage><h1>JSON Formatter</h1></AdSenseEligiblePage>);
        expect(html).toContain("JSON Formatter");
        expect(html).not.toContain("google-adsense");
        expect(html).not.toContain("adsbygoogle");
        expect(html).not.toContain("Advertisement");
    });
    it("renders the script and both correct slots only inside an eligible page frame", () => {
        enable();
        const html = renderToStaticMarkup(<AdSenseEligiblePage><h1>JSON Formatter</h1></AdSenseEligiblePage>);
        expect(html.match(/id="google-adsense"/g)).toHaveLength(1);
        expect(html).toContain(ADSENSE_SCRIPT.replace(/&/g, "&amp;"));
        expect(html).toContain('crossorigin="anonymous"');
        expect(html).toContain('data-strategy="afterInteractive"');
        expect(html).toContain('data-ad-slot="4100977160"');
        expect(html).toContain('data-ad-slot="2496999884"');
        expect(html).toContain('data-ad-format="horizontal"');
        expect(html).toContain('data-ad-format="vertical"');
        expect(html).toContain('data-full-width-responsive="true"');
        expect(html).toContain("min-h-[100px] sm:min-h-[90px]");
        expect(html).not.toContain("overflow-hidden");
        expect(html).not.toContain("max-h-");
    });
    it("deduplicates initialization, waits for a visible width, and honors disabled ads", () => {
        const push = vi.fn();
        vi.stubGlobal("window", { adsbygoogle: { push } });
        const element = { getAttribute: () => null, getBoundingClientRect: () => ({ width: 160 }) } as unknown as HTMLElement;
        initializeAdSlot(element, "right");
        expect(push).not.toHaveBeenCalled();
        enable();
        const hidden = { getAttribute: () => null, getBoundingClientRect: () => ({ width: 0 }) } as unknown as HTMLElement;
        initializeAdSlot(hidden, "right");
        expect(push).not.toHaveBeenCalled();
        initializeAdSlot(element, "right"); initializeAdSlot(element, "right");
        expect(push).toHaveBeenCalledTimes(1);
        expect(push).toHaveBeenCalledWith({});
    });
    it("failed initialization and logging cannot crash rendering", () => {
        enable();
        const error = new TypeError("Ad queue initialization failed");
        vi.stubGlobal("window", { adsbygoogle: { push() { throw error; } } });
        const element = { getAttribute: () => null, getBoundingClientRect: () => ({ width: 160 }) } as unknown as HTMLElement;
        expect(() => initializeAdSlot(element, "header")).not.toThrow();
        expect(captureError).toHaveBeenCalledWith(error, { boundary: "AdSenseSlot", failureCategory: "ad-initialization", placement: "header" });
        vi.mocked(captureError).mockImplementationOnce(() => { throw new Error("logger failed"); });
        expect(() => initializeAdSlot({ ...element }, "header")).not.toThrow();
    });
});

it.each([
    "password-generator", "uuid-generator", "base64-encoder-decoder", "url-encoder-decoder", "jwt-decoder", "regex-tester", "hash-generator", "text-diff", "markdown-to-html",
    "json-formatter",
])("renders the exact production advertising policy for %s", slug => {
    enable();
    vi.stubEnv("VERCEL_ENV", "production");
    const tool = getToolBySlug(slug)!;
    const html = renderToStaticMarkup(<ToolPageTemplate tool={tool} breadcrumb={[]} relatedTool={[]} toolUi={<p>Tool interface</p>} />);
    expect(html).toContain("Tool interface");
    const eligible = slug === "uuid-generator" || slug === "json-formatter";
    expect(html.includes('id="google-adsense"')).toBe(eligible);
    expect((html.match(/<ins[^>]*adsbygoogle/g) ?? []).length).toBe(eligible ? 2 : 0);
    expect(html.includes("Right advertising area")).toBe(eligible);
});

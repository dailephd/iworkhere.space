import { afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Analytics } from "@vercel/analytics/next";
import { VercelWebAnalytics } from "./VercelWebAnalytics";
import { readActivityContext } from "@/module/analytics/activityContext.client";

vi.mock("@vercel/analytics/next", () => ({ Analytics: vi.fn(() => null) }));
vi.mock("@/module/analytics/activityContext.client", () => ({ readActivityContext: vi.fn() }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it("does not mount the SDK when disabled", () => {
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED", undefined);
    expect(renderToStaticMarkup(<VercelWebAnalytics />)).toBe("");
    expect(Analytics).not.toHaveBeenCalled();
});
it("mounts one invisible SDK integration with only the beforeSend policy", () => {
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED", "true");
    expect(renderToStaticMarkup(<VercelWebAnalytics />)).toBe("");
    expect(Analytics).toHaveBeenCalledTimes(1);
    expect(vi.mocked(Analytics).mock.calls[0][0]).toEqual({ beforeSend: expect.any(Function) });
});

it("checks the current activity context before each SDK delivery", () => {
    vi.stubEnv("NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED", "true");
    renderToStaticMarkup(<VercelWebAnalytics />);
    const beforeSend = vi.mocked(Analytics).mock.calls[0][0].beforeSend!;
    const event = { type: "pageview" as const, url: "https://iworkhere.space/privacy?private=value#fragment" };
    vi.mocked(readActivityContext).mockReturnValue("ordinary");
    expect(beforeSend(event)).toEqual({ type: "pageview", url: "https://iworkhere.space/privacy" });
    for (const context of ["owner", "test", "synthetic", "unknown"] as const) {
        vi.mocked(readActivityContext).mockReturnValue(context);
        expect(beforeSend(event)).toBeNull();
    }
    vi.mocked(readActivityContext).mockReturnValue("ordinary");
    expect(beforeSend(event)).toEqual({ type: "pageview", url: "https://iworkhere.space/privacy" });
});

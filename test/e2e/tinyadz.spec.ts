import { test as rawTest, type Page } from "@playwright/test";
import { expect, test } from "./support/fixture";
import { interceptTurnstileWidget } from "./support/turnstileWidget";
import { tool_category_definition_list } from "../../src/module/tool/category";

const mode = process.env.E2E_TINYADZ_MODE ?? "off";
// "live" is a loopback build that claims a Vercel production deployment; the provider stays intercepted.
const enabled = mode === "demo" || mode === "live";
const preferenceKey = "advertising-preference";
const prompt = "[data-advertising-prompt]";
const script = "https://cdn.apitiny.net/scripts/v2.0/main.js";
const slot = "[ta-ad-container]";
const marker = "[data-synthetic-tinyadz]";
const right = '[aria-label="Right advertising area"]';
const footer = '[data-tinyadz-placement="footer"]';
const sensitive = "SYNTHETIC_PRIVATE_TINYADZ_R4";
const catalog = ["/", "/discover", ...tool_category_definition_list.map(category => `/category/${category.id}`)];
const protectedRoutes = [
    "/guide", "/guide/assemble-pdf-packet", "/workflows", "/contact", "/privacy", "/about",
];
const errorRoutes = ["/category/missing-tinyadz-category", "/missing-tinyadz-route"];

test.use({ serviceWorkers: "block" });

function token(page: Page, key = "document"): Promise<string | undefined> {
    return page.evaluate(key => document.documentElement.getAttribute(`data-test-${key}`) ?? undefined, key);
}

async function mockProvider(page: Page, fill = true): Promise<string[]> {
    const requests: string[] = [];
    await page.context().addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => {
            document.documentElement.setAttribute("data-test-document", Math.random().toString());
        }, { once: true });
    });
    await page.context().route("https://cdn.apitiny.net/**", async route => {
        requests.push(route.request().url());
        expect(route.request().url()).toBe(script);
        await route.fulfill({
            contentType: "text/javascript",
            body: `
                const root = document.documentElement;
                const count = Number(root.getAttribute("data-test-init")) || 0;
                root.setAttribute("data-test-init", String(count + 1));
                const placements = document.querySelectorAll("[ta-ad-container]");
                root.setAttribute("data-test-initial-slots", String(placements.length));
                if (${fill}) for (const slot of placements) {
                    const creative = document.createElement("div");
                    creative.setAttribute("data-synthetic-tinyadz", "");
                    creative.style.cssText = "width:100%;height:48px";
                    creative.textContent = "Synthetic inline creative";
                    slot.appendChild(creative);
                }
            `,
        });
    });
    return requests;
}

/** Records an earlier "allow" without overwriting a later decision in the same context. */
async function allowAdvertising(page: Page) {
    await page.context().addInitScript(key => {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify({ version: 1, choice: "allow" }));
    }, preferenceKey);
}

async function assertNoTinyAdz(page: Page) {
    await expect(page.locator(slot)).toHaveCount(0);
    await expect(page.locator('script[src*="apitiny.net"]')).toHaveCount(0);
    await expect(page.locator(marker)).toHaveCount(0);
    expect(await token(page, "init")).toBeUndefined();
}

test("default off keeps the catalog free of TinyAdz markup and preserves client navigation", async ({ page }) => {
    test.skip(mode !== "off" && mode !== "preview", "Requires a default-off or preview-denied build");
    await allowAdvertising(page);
    const requests = await mockProvider(page);
    await page.goto("/");
    await assertNoTinyAdz(page);
    await expect(page.locator(prompt)).toHaveCount(0);
    const catalogDocument = await token(page);
    await page.getByRole("button", { name: "Search tools" }).click();
    await expect(page).toHaveURL(/\/discover#tool-search$/);
    expect(await token(page)).toBe(catalogDocument);
    await assertNoTinyAdz(page);
    expect(requests).toEqual([]);
});

test("the shared support form remains available and suppresses both advertising providers", async ({ page }) => {
    test.skip(mode !== "support", "Requires a support-enabled build with both advertising providers requested");
    await allowAdvertising(page);
    const unexpectedTurnstile = await interceptTurnstileWidget(page.context());
    const submissions: string[] = [];
    await page.context().route("**/api/support/**", async route => {
        if (route.request().method() === "POST") {
            submissions.push(new URL(route.request().url()).pathname);
            await route.abort();
            return;
        }
        await route.fallback();
    });
    const requests = await mockProvider(page);
    await page.route("https://pagead2.googlesyndication.com/**", route => {
        requests.push(route.request().url());
        return route.abort();
    });
    for (const path of ["/", "/tool/json-formatter"]) {
        await page.goto(path);
        const report = page.getByRole("button", { name: /report a problem or suggestion/i });
        await report.click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await expect(page.getByRole("dialog").locator('[data-test-turnstile-rendered="true"]')).toHaveCount(1);
        await page.getByRole("dialog").locator("textarea").first().fill(sensitive);
        await assertNoTinyAdz(page);
        await expect(page.locator("#google-adsense, ins.adsbygoogle")).toHaveCount(0);
    }
    expect(requests).toEqual([]);
    expect(unexpectedTurnstile).toEqual([]);
    expect(submissions).toEqual([]);
});

test("when both providers are configured their scripts execute in separate documents", async ({ page }) => {
    test.skip(mode !== "coexist", "Requires a loopback production build with both providers requested");
    await allowAdvertising(page);
    const requests = await mockProvider(page);
    await page.route("https://pagead2.googlesyndication.com/**", route => {
        requests.push(route.request().url());
        return route.fulfill({
            contentType: "application/javascript",
            body: 'document.documentElement.dataset.testAdsense = "yes";',
        });
    });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-test-init", "1");
    await expect(page.locator("#google-adsense, ins.adsbygoogle")).toHaveCount(0);
    const catalogDocument = await token(page);
    await page.getByRole("main").locator('a[href="/tool/json-formatter"]').click();
    await expect(page.locator("html")).toHaveAttribute("data-test-adsense", "yes");
    await assertNoTinyAdz(page);
    expect(await token(page)).not.toBe(catalogDocument);
    const adsenseDocument = await token(page);
    await page.locator('[data-tool-related] a[href="/tool/html-text-extractor"]').click();
    await expect(page).toHaveURL(/\/tool\/html-text-extractor$/);
    expect(await token(page)).not.toBe(adsenseDocument);
    await assertNoTinyAdz(page);
    await expect(page.locator("#google-adsense, ins.adsbygoogle")).toHaveCount(0);
    expect(await token(page, "adsense")).toBeUndefined();
    expect(requests).toHaveLength(2);
});
test.describe("controlled TinyAdz demo", () => {
    test.beforeEach(async ({ page }) => {
        test.skip(!enabled, "Requires a loopback production build with TINYADZ_MODE=demo");
        await allowAdvertising(page);
    });

    test("right and footer use the existing geometry with one script and no hidden mobile container", async ({ page }, info) => {
        const requests = await mockProvider(page);
        await page.goto("/");
        const width = page.viewportSize()!.width;
        const count = width >= 1280 ? 2 : 1;
        await expect(page.locator(marker)).toHaveCount(count);
        await expect(page.locator("script#tinyadz")).toHaveCount(1);
        const provider = page.locator("script#tinyadz");
        await expect(provider).toHaveAttribute("src", script);
        await expect(provider).toHaveAttribute("data-site-id", "6b0edcc96d8c8bff56d27588");
        await expect(provider).toHaveAttribute("data-test-mode", String(mode === "demo"));
        expect(await provider.evaluate(node => (node as HTMLScriptElement).async)).toBe(true);
        expect(await token(page, "initial-slots")).toBe(String(count));
        expect(await token(page, "init")).toBe("1");
        expect(requests).toEqual([script]);
        await expect(page.locator('header [ta-ad-container], main [ta-ad-container], [aria-label="Left advertising area"]')).toHaveCount(0);
        await expect(page.locator('script[src*="adsbygoogle.js"], ins.adsbygoogle')).toHaveCount(0);
        const geometry = await page.evaluate(() => {
            const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().toJSON();
            const shellFooter = document.querySelector("[data-site-footer]");
            const banner = document.querySelector('[data-tinyadz-placement="footer"]')?.parentElement;
            return {
                page: document.documentElement.scrollWidth,
                viewport: document.documentElement.clientWidth,
                main: box("main#main-content"),
                footer: box("[data-site-footer]"),
                navigation: box("[data-site-header]"),
                search: box("#tool-search"),
                right: box('[aria-label="Right advertising area"]'),
                footerIsNext: banner?.nextElementSibling === shellFooter,
                bannerPosition: banner && getComputedStyle(banner).position,
            };
        });
        expect(geometry.page - geometry.viewport).toBeLessThanOrEqual(1);
        expect(geometry.footerIsNext).toBe(true);
        expect(geometry.bannerPosition).toBe("static");
        expect(geometry.navigation.bottom).toBeLessThanOrEqual(geometry.search.top);
        if (count === 2) {
            expect(geometry.right.width).toBe(176);
            expect(geometry.right.left).toBeGreaterThanOrEqual(geometry.main.right);
        } else {
            expect(geometry.right).toBeUndefined();
        }
        await expect(page.locator("main#main-content")).toHaveCount(1);
        await expect(page.locator("[data-site-footer]")).toHaveCount(1);
        await page.locator("#tool-search").fill("calculator");
        await expect(page.locator('main a[href="/tool/calculator"]').first()).toBeVisible();
        await info.attach("layout", { body: JSON.stringify(geometry), contentType: "application/json" });
    });

    test("breakpoint changes mount and remove only the right container without restarting the provider", async ({ page }) => {
        const requests = await mockProvider(page);
        await page.setViewportSize({ width: 1279, height: 720 });
        await page.goto("/");
        await expect(page.locator(footer).locator(marker)).toHaveCount(1);
        await expect(page.locator(right)).toHaveCount(0);
        await page.setViewportSize({ width: 1280, height: 720 });
        await expect(page.locator(right).locator(slot)).toHaveCount(1);
        expect((await page.locator(right).boundingBox())?.width).toBe(176);
        await page.setViewportSize({ width: 1279, height: 720 });
        await expect(page.locator(right)).toHaveCount(0);
        await expect(page.locator(footer).locator(marker)).toHaveCount(1);
        expect(await token(page, "init")).toBe("1");
        expect(requests).toEqual([script]);
    });

    test("every catalog URL initializes the provider in a fresh document", async ({ page }) => {
        test.setTimeout(75_000);
        const requests = await mockProvider(page);
        for (const href of catalog) {
            await page.goto(href);
            await expect(page.locator(footer).locator(marker)).toHaveCount(1);
            await expect(page.locator("script#tinyadz")).toHaveCount(1);
            expect(await token(page, "init")).toBe("1");
        }
        expect(requests).toEqual(catalog.map(() => script));
    });

    for (const index of [0, 1]) {
        test(`protected fresh routes never initialize TinyAdz (group ${index + 1})`, async ({ page }) => {
            test.setTimeout(100_000);
            const requests = await mockProvider(page);
            const sitemap = await page.request.get("/sitemap.xml");
            expect(sitemap.ok()).toBe(true);
            const tools = [...(await sitemap.text()).matchAll(/<loc>https?:\/\/[^/]+(\/tool\/[^<]+)<\/loc>/g)].map(match => match[1]);
            expect(tools).toHaveLength(27);
            const paths = index === 0 ? tools.slice(0, 14) : [...tools.slice(14), ...protectedRoutes];
            for (const href of paths) {
                await page.goto(href);
                await expect(page.getByRole("main"), href).toBeVisible();
                await assertNoTinyAdz(page);
            }
            if (index === 1) {
                // A document served with a deliberate 404 emits a browser network diagnostic.
                const errorPage = await page.context().newPage();
                const pageErrors: string[] = [];
                errorPage.on("pageerror", error => pageErrors.push(error.message));
                for (const href of errorRoutes) {
                    expect((await errorPage.goto(href))?.status(), href).toBe(404);
                    await expect(errorPage.getByRole("main"), href).toBeVisible();
                    await assertNoTinyAdz(errorPage);
                }
                expect(pageErrors).toEqual([]);
                await errorPage.close();
            }
            expect(requests).toEqual([]);
        });
    }

    test("header, category and keyboard search-result navigation preserve document isolation and theme", async ({ page }) => {
        const requests = await mockProvider(page);
        await page.goto("/");
        await expect(page.locator(marker).first()).toBeVisible();
        const catalogDocument = await token(page);
        await page.getByRole("button", { name: "Themes", exact: true }).click();
        await page.getByRole("radio", { name: "One Dark", exact: true }).click();
        await page.keyboard.press("Escape");
        await page.locator('main a[data-category="developer"]').first().click();
        await expect(page).toHaveURL(/\/category\/developer$/);
        expect(await token(page)).toBe(catalogDocument);
        await page.getByRole("button", { name: "Search tools" }).click();
        await expect(page.locator("#tool-search")).toBeFocused();
        expect(await token(page)).toBe(catalogDocument);
        expect(requests).toEqual([script]);
        await page.locator("#tool-search").fill("jwt decoder");
        const result = page.locator('main a[href="/tool/jwt-decoder"]').first();
        await result.focus();
        await result.press("Enter");
        await expect(page).toHaveURL(/\/tool\/jwt-decoder$/);
        await assertNoTinyAdz(page);
        await expect.poll(() => token(page)).toBeTruthy();
        const toolDocument = await token(page);
        expect(toolDocument).not.toBe(catalogDocument);
        await page.locator("main textarea").first().fill(sensitive);
        expect(await page.evaluate(() => document.documentElement.dataset.palette)).toBe("onedark");
        expect(requests).toEqual([script]);
        await page.goBack();
        await expect(page).toHaveURL(/\/discover#tool-search$/);
        await expect(page.locator(marker).first()).toBeVisible();
        await page.goForward();
        await expect(page).toHaveURL(/\/tool\/jwt-decoder$/);
        await assertNoTinyAdz(page);
        await page.getByRole("button", { name: "Search tools" }).click();
        await expect(page).toHaveURL(/\/discover#tool-search$/);
        await expect(page.locator("#tool-search")).toBeFocused();
        await expect(page.locator(marker).first()).toBeVisible();
        expect(await token(page)).not.toBe(toolDocument);
    });

    test("the catalog card and new-tab navigation enter clean documents", async ({ page, context }) => {
        await mockProvider(page);
        await page.goto("/");
        await expect(page.locator(marker).first()).toBeVisible();
        const origin = await token(page);
        const card = page.locator('main a[href="/tool/calculator"]').first();
        await expect(card).toBeVisible();
        const [tab] = await Promise.all([context.waitForEvent("page"), card.click({ modifiers: ["ControlOrMeta"] })]);
        await tab.waitForLoadState();
        await expect(tab).toHaveURL(/\/tool\/calculator$/);
        await assertNoTinyAdz(tab);
        expect(await token(page)).toBe(origin);
        await tab.close();
        await card.click();
        await expect(page).toHaveURL(/\/tool\/calculator$/);
        await expect.poll(() => token(page)).toBeTruthy();
        expect(await token(page)).not.toBe(origin);
        await assertNoTinyAdz(page);
        await page.getByRole("link", { name: "iworkhere.space" }).first().click();
        await expect(page.locator(marker).first()).toBeVisible();
        await page.locator('[data-site-footer] a[href="/privacy"]').click();
        await expect(page).toHaveURL(/\/privacy$/);
        await assertNoTinyAdz(page);
    });

    test("an empty campaign leaves navigation and search usable", async ({ page }) => {
        await mockProvider(page, false);
        await page.goto("/");
        await expect.poll(() => token(page, "init")).toBe("1");
        await expect(page.locator(marker)).toHaveCount(0);
        await expect(page.locator(footer).locator(slot)).toHaveCount(1);
        await page.getByRole("button", { name: "Search tools" }).click();
        await expect(page.locator("#tool-search")).toBeFocused();
    });
});

test.describe("visitor advertising choice", () => {
    test.beforeEach(() => test.skip(!enabled, "Requires a loopback production build with TINYADZ_MODE=demo"));

    test("nothing is requested before a choice, nothing is preselected and declining persists", async ({ page }) => {
        const requests = await mockProvider(page);
        await page.goto("/");
        await expect(page.locator(prompt)).toBeVisible();
        await expect(page.locator(`${prompt} button[aria-pressed="true"]`)).toHaveCount(0);
        await expect(page.locator(right)).toHaveCount(0);
        await assertNoTinyAdz(page);
        expect(await page.locator(prompt).evaluate(node => getComputedStyle(node.parentElement!).position)).toBe("static");
        await page.getByRole("button", { name: "Decline advertising" }).click();
        await expect(page.locator(prompt)).toHaveCount(0);
        await assertNoTinyAdz(page);
        await page.reload();
        await expect(page.getByRole("main")).toBeVisible();
        await expect(page.locator(prompt)).toHaveCount(0);
        await assertNoTinyAdz(page);
        await page.locator("#tool-search").fill("calculator");
        await expect(page.locator('main a[href="/tool/calculator"]').first()).toBeVisible();
        expect(requests).toEqual([]);
        expect(await page.evaluate(key => localStorage.getItem(key), preferenceKey)).toBe('{"version":1,"choice":"decline"}');
    });

    test("allowing loads one script and withdrawal on the privacy page stops later requests", async ({ page }) => {
        const requests = await mockProvider(page);
        await page.goto("/");
        await page.getByRole("button", { name: "Allow advertising" }).click();
        await expect(page.locator(marker).first()).toBeVisible();
        await expect(page.locator("script#tinyadz")).toHaveCount(1);
        expect(requests).toEqual([script]);
        await page.locator('[data-site-footer] a[href="/privacy"]').click();
        await expect(page).toHaveURL(/\/privacy$/);
        await assertNoTinyAdz(page);
        const control = page.locator("[data-advertising-preference]");
        await expect(control).toContainText("allowed");
        await control.getByRole("button", { name: "Decline advertising" }).click();
        await expect(control).toContainText("declined");
        await page.goBack();
        await expect(page).toHaveURL(/\/$/);
        await expect(page.getByRole("main")).toBeVisible();
        await assertNoTinyAdz(page);
        expect(requests).toEqual([script]);
    });

    test("withdrawal in another tab replaces a document that had run the provider", async ({ page, context }) => {
        await allowAdvertising(page);
        const requests = await mockProvider(page);
        await page.goto("/");
        await expect(page.locator(marker).first()).toBeVisible();
        const before = await token(page);
        const other = await context.newPage();
        await other.goto("/privacy");
        await other.getByRole("button", { name: "Decline advertising" }).click();
        await expect.poll(() => token(page).catch(() => undefined)).not.toBe(before);
        await expect(page.getByRole("main")).toBeVisible();
        await assertNoTinyAdz(page);
        expect(requests).toEqual([script]);
    });

    test("a tool URL carrying input never reaches a catalog document as its referrer", async ({ page, baseURL }) => {
        await allowAdvertising(page);
        await mockProvider(page);
        const response = await page.goto(`/tool/calculator?expression=${sensitive}`);
        expect(response?.headers()["referrer-policy"]).toBe("strict-origin");
        await page.getByRole("link", { name: "iworkhere.space" }).first().click();
        await expect(page.locator(marker).first()).toBeVisible();
        expect(await page.evaluate(() => document.referrer)).toBe(`${new URL(baseURL!).origin}/`);
        expect(await page.evaluate(() => location.href)).not.toContain(sensitive);
    });
});

// A blocked resource deliberately emits a browser console error. Capture the expected
// failure separately from app console/hydration errors in the usual shared fixture.
rawTest.describe("TinyAdz script failures", () => {
    rawTest.use({ serviceWorkers: "block" });
    for (const failure of ["blocked", "unavailable"] as const) {
        rawTest(`${failure} TinyAdz script leaves the catalog usable`, async ({ page }) => {
            rawTest.skip(!enabled, "Requires the controlled TinyAdz demo build");
            await allowAdvertising(page);
            const pageErrors: string[] = [];
            page.on("pageerror", error => pageErrors.push(error.message));
            const requestUrls: string[] = [];
            await page.context().route("https://cdn.apitiny.net/**", async route => {
                requestUrls.push(route.request().url());
                if (failure === "blocked") await route.abort("blockedbyclient");
                else await route.fulfill({ status: 503, body: "Synthetic failure" });
            });
            const outcome = failure === "blocked"
                ? page.waitForEvent("requestfailed", request => request.url() === script).then(request => request.failure()?.errorText)
                : page.waitForResponse(response => response.url() === script).then(response => String(response.status()));
            await page.goto("/");
            expect(await outcome).toMatch(failure === "blocked" ? /BLOCKED_BY_CLIENT/i : /^503$/);
            expect(requestUrls).toEqual([script]);
            await expect(page.locator(marker)).toHaveCount(0);
            await page.getByRole("button", { name: "Search tools" }).click();
            await expect(page.locator("#tool-search")).toBeFocused();
            expect(pageErrors).toEqual([]);
        });
    }
});

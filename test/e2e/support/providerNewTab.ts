import { expect, type Locator, type Page, type Request, type TestInfo } from "@playwright/test";
import { waitForHydration } from "./hydration";

export async function expectPopupDestination(source: Page, popup: Page, destination: string, navigation: readonly Request[]): Promise<void> {
    const opener = await popup.opener();
    if (opener) expect(opener, "Popup belongs to the source page").toBe(source);
    expect(popup.context(), "Popup stays in the isolated browser context").toBe(source.context());
    await expect(popup, "Popup reaches the exact protected destination").toHaveURL(destination);

    // Chromium can open a modifier-clicked tab without an opener or a page-level popup event.
    const referrer = new URL(source.url());
    referrer.hash = "";
    const destinationRequests = navigation.filter(request => request.url() === destination && !request.redirectedFrom());
    expect(destinationRequests.map(request => request.headers()["referer"]), "New tab navigation came from the source document")
        .toEqual([referrer.href]);
}

export async function openToolPopup(source: Page, link: Locator, destination: string, info: TestInfo): Promise<Page> {
    const href = new URL(destination).pathname;
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", href);
    const sourceUrl = source.url();
    await source.evaluate(() => {
        const state = window as Window & { providerNewTabClick?: MouseEvent };
        document.addEventListener("click", event => { state.providerNewTabClick = event; }, { capture: true, once: true });
    });
    const context = source.context();
    const navigation: Request[] = [];
    const pages: Page[] = [];
    const onRequest = (request: Request) => {
        if (request.isNavigationRequest()) navigation.push(request);
    };
    const onPage = (page: Page) => { pages.push(page); };
    context.on("request", onRequest);
    context.on("page", onPage);
    const readClick = () => source.evaluate(() => {
            const event = (window as Window & { providerNewTabClick?: MouseEvent }).providerNewTabClick;
            if (!event) return null;
            const target = event.target instanceof Element ? event.target : null;
            return {
                tag: target?.tagName,
                href: target?.closest("a")?.getAttribute("href"),
                ctrlKey: event.ctrlKey,
                metaKey: event.metaKey,
                defaultPrevented: event.defaultPrevented,
            };
        });
    let click: Awaited<ReturnType<typeof readClick>> | undefined;
    const started = performance.now();
    let popup: Page | undefined;
    try {
        [popup] = await Promise.all([
            context.waitForEvent("page"),
            link.click({ modifiers: ["ControlOrMeta"] }),
        ]);
        click = await readClick();
        expect(click?.href, "The intended link received the native click").toBe(href);
        expect(click?.ctrlKey || click?.metaKey, "The native click carries Ctrl or Meta").toBe(true);
        expect(click?.defaultPrevented, "The browser owns the modified navigation").toBe(false);
        await expect(source, "The modified click preserves the opener URL").toHaveURL(sourceUrl);
        await expectPopupDestination(source, popup, destination, navigation);
        expect(pages, "The activation opened exactly one new tab").toEqual([popup]);
        return popup;
    } finally {
        context.off("request", onRequest);
        context.off("page", onPage);
        const observedClick = click ?? await readClick().catch(error => ({ unavailable: String(error) }));
        await info.attach("provider-new-tab", {
            body: JSON.stringify({ sourceUrl, href, click: observedClick, popupObserved: Boolean(popup), popupUrl: popup?.url(), referers: navigation.filter(request => request.url() === destination).map(request => request.headers()["referer"]), elapsedMs: performance.now() - started }),
            contentType: "application/json",
        });
    }
}

export async function waitForProtectedTool(page: Page, title: string): Promise<void> {
    await expect(page.getByRole("heading", { name: title, level: 1, exact: true })).toBeVisible();
    await waitForHydration(page);
}

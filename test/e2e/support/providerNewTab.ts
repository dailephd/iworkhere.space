import { expect, type BrowserContext, type Locator, type Page, type Request, type Route, type TestInfo } from "@playwright/test";
import { waitForHydration } from "./hydration";

const TAB_READY_PATH = "/__e2e-new-tab-ready";
const TAB_READY_TIMEOUT_MS = 10_000;

export interface NewTabGate {
    /** Rejects if a navigation to the destination was refused because no new tab reported ready. */
    failure: Promise<never>;
    isTabReady: () => boolean;
    release: () => Promise<void>;
}

/*
 * CI-R1 (DEF-21). Chromium starts a modifier-clicked tab's navigation as soon as Playwright asks the tab to resume,
 * which can be before the new renderer has applied Playwright's DevTools setup. Events fired in that gap are lost:
 * without the frame navigation there is no "page" event, and without the request event an intercepted subresource
 * stays paused, so a blocked stylesheet stops the document before DOMContentLoaded.
 *
 * A new tab's initial blank document runs context init scripts only after that setup, so its beacon is the observable
 * signal that the tab can be watched. This holds the browser's own navigation request until the beacon arrives and
 * aborts it if none does. Install it while no other page in the context is blank.
 */
export async function holdNewTabNavigation(context: BrowserContext, destination: string, timeoutMs = TAB_READY_TIMEOUT_MS): Promise<NewTabGate> {
    const beacon = new URL(TAB_READY_PATH, destination).href;
    let tabReady = false;
    let signalReady!: () => void;
    const ready = new Promise<void>(resolve => { signalReady = resolve; });
    let fail!: (error: Error) => void;
    const failure = new Promise<never>((_, reject) => { fail = reject; });
    // The rejection belongs to whoever awaits the gate; this keeps an unawaited one from ending the worker.
    failure.catch(() => {});

    const onBeacon = async (route: Route) => {
        tabReady = true;
        signalReady();
        await route.fulfill({ status: 204 });
    };
    const onDestination = async (route: Route) => {
        if (!route.request().isNavigationRequest()) return route.fallback();
        let timer: NodeJS.Timeout | undefined;
        await Promise.race([ready, new Promise<void>(resolve => { timer = setTimeout(resolve, timeoutMs); })]);
        clearTimeout(timer);
        if (tabReady) return route.fallback();
        fail(new Error(`No new tab reported ready within ${timeoutMs} ms; its navigation was not released`));
        await route.abort();
    };
    await context.route(beacon, onBeacon);
    await context.route(destination, onDestination);
    const script = await context.addInitScript(url => {
        if (window === window.top && location.href === "about:blank") new Image().src = url;
    }, beacon);

    return {
        failure,
        isTabReady: () => tabReady,
        release: async () => {
            await script.dispose();
            await context.unroute(destination, onDestination);
            await context.unroute(beacon, onBeacon);
        },
    };
}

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
    const gate = await holdNewTabNavigation(context, destination);
    try {
        [popup] = await Promise.all([
            Promise.race([context.waitForEvent("page"), gate.failure]),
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
            body: JSON.stringify({ sourceUrl, href, click: observedClick, popupObserved: Boolean(popup), popupUrl: popup?.url(), tabReady: gate.isTabReady(), referers: navigation.filter(request => request.url() === destination).map(request => request.headers()["referer"]), elapsedMs: performance.now() - started }),
            contentType: "application/json",
        });
        await gate.release();
    }
}

export async function waitForProtectedTool(page: Page, title: string): Promise<void> {
    await expect(page.getByRole("heading", { name: title, level: 1, exact: true })).toBeVisible();
    await waitForHydration(page);
}

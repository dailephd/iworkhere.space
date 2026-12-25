import type { BrowserContext } from "@playwright/test";

export const TURNSTILE_WIDGET_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** The controlled Turnstile widget: renders a marker instead of a challenge and contacts nothing. */
export const TURNSTILE_WIDGET_DOUBLE = `
            window.turnstile = {
                render(container) {
                    container.setAttribute("data-test-turnstile-rendered", "true");
                    return "widget-1";
                },
                reset() {},
                remove() {}
            };`;

export async function interceptTurnstileWidget(context: BrowserContext) {
    const unexpected: string[] = [];
    await context.route("https://challenges.cloudflare.com/**", async route => {
        const request = route.request();
        if (request.url() !== TURNSTILE_WIDGET_SCRIPT || request.method() !== "GET") {
            unexpected.push(new URL(request.url()).pathname);
            await route.abort();
            return;
        }
        await route.fulfill({ contentType: "application/javascript", body: TURNSTILE_WIDGET_DOUBLE });
    });
    return unexpected;
}

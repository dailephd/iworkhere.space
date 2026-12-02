import type { BrowserContext } from "@playwright/test";

const widgetScript = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export async function interceptTurnstileWidget(context: BrowserContext) {
    const unexpected: string[] = [];
    await context.route("https://challenges.cloudflare.com/**", async route => {
        const request = route.request();
        if (request.url() !== widgetScript || request.method() !== "GET") {
            unexpected.push(new URL(request.url()).pathname);
            await route.abort();
            return;
        }
        await route.fulfill({ contentType: "application/javascript", body: `
            window.turnstile = {
                render(container) {
                    container.setAttribute("data-test-turnstile-rendered", "true");
                    return "widget-1";
                },
                reset() {},
                remove() {}
            };` });
    });
    return unexpected;
}

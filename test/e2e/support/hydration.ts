import type { Locator, Page } from "@playwright/test";

/*
 * v0.6.1 M6 (DEF-08, DEF-21). Input made before hydration is silently ignored: the server HTML already shows
 * controls and default results, but no handler is attached yet. The header's Themes control enables only once
 * React has hydrated. Hydration takes as long as the host load makes it, so this waits for the signal itself,
 * bounded by the test timeout rather than the 5 s assertion default.
 */
export async function waitForHydration(page: Page): Promise<void> {
    const themes = await page.getByRole("button", { name: "Themes", exact: true }).elementHandle();
    await themes!.waitForElementState("enabled");
}

export async function waitForFileInput(page: Page, input: Locator): Promise<void> {
    await waitForHydration(page);
    const handle = await input.elementHandle();
    await handle.waitForElementState("enabled");
}

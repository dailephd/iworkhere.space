import type { BrowserContext, Page } from "@playwright/test";
import { test, expect } from "./support/fixture";

/**
 * v0.6.1 M5 (DEF-11): browser acceptance of the shared clipboard lifecycle in the production build.
 * Synthetic inputs only. Clipboard readback is used here, in the test harness, to verify exact payloads;
 * the application never reads the clipboard. A pass-through gate can hold the settlement of an already
 * issued native write so navigation can happen while the copy is pending.
 */

const SENTINEL = "M5 browser sentinel ✓";
const JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJtNS1icm93c2VyIn0.c2ln";

test.use({ timezoneId: "UTC" });

/** Records every write and, while held, delays only the settlement of the real native write. */
async function installClipboardGate(context: BrowserContext): Promise<void> {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await context.addInitScript(() => {
        const native = navigator.clipboard.writeText.bind(navigator.clipboard);
        const state = { written: [] as string[], hold: false, release: [] as (() => void)[] };
        Object.assign(window, { m5Clipboard: state });
        navigator.clipboard.writeText = (text: string) => {
            state.written.push(text);
            const write = native(text);
            if (!state.hold) return write;
            return new Promise<void>((resolve, reject) => { state.release.push(() => { write.then(resolve, reject); }); });
        };
    });
}
const written = (page: Page) => page.evaluate(() => (Reflect.get(window, "m5Clipboard") as { written: string[] }).written);
const readBack = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const hold = (page: Page) => page.evaluate(() => { (Reflect.get(window, "m5Clipboard") as { hold: boolean }).hold = true; });
const release = (page: Page) => page.evaluate(() => {
    const state = Reflect.get(window, "m5Clipboard") as { hold: boolean; release: (() => void)[] };
    state.hold = false;
    for (const next of state.release.splice(0)) next();
});
/**
 * The exact text handed to the native write, plus the OS clipboard readback. Windows stores clipboard text with
 * CRLF line breaks, so readback there differs from the written LF payload only by that platform representation.
 */
async function expectCopied(page: Page, expected: string): Promise<void> {
    expect((await written(page)).at(-1)).toBe(expected);
    const lineBreak = process.platform === "win32" ? String.fromCharCode(13, 10) : String.fromCharCode(10);
    expect(await readBack(page)).toBe(expected.split(String.fromCharCode(10)).join(lineBreak));
}
const announced = (page: Page, role: "status" | "alert") => page.locator(`[data-tool-ui] [role=${role}]`).filter({ hasText: /\S/ });

async function percentage(page: Page, a: string, b: string): Promise<void> {
    await page.locator("#percentage-a").fill(a);
    await page.locator("#percentage-b").fill(b);
    await page.locator("#percentage-calculate").click();
    await expect(page.locator("#percentage-result-value")).toBeVisible();
}

test.describe("v0.6.1 M5 clipboard lifecycle", () => {
    test.beforeEach(async ({ context }) => { await installClipboardGate(context); });

    test("direct load copies the exact encoded result and announces it", async ({ page }) => {
        await page.goto("/tool/base64-encoder-decoder");
        await page.locator("#base64-input").fill(SENTINEL);
        await page.getByRole("button", { name: "Encode", exact: true }).click();
        const expected = Buffer.from(SENTINEL, "utf8").toString("base64");
        await expect(page.locator("#base64-output")).toHaveValue(expected);
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(page.getByRole("button", { name: "Copied!", exact: true })).toBeVisible();
        await expectCopied(page, expected);
        await page.locator("#base64-input").fill(`${SENTINEL}!`);
        await expect(page.getByRole("button", { name: "Copy result", exact: true })).toBeDisabled();
    });

    test("multiple distinct result fields copy their own exact values", async ({ page }) => {
        await page.goto("/tool/timestamp-date-converter");
        await page.locator("#timestamp-input").fill("1704067200");
        await page.locator("#timestamp-convert").click();
        for (const [label, expected] of [["UTC / ISO 8601", "2024-01-01T00:00:00.000Z"], ["Unix seconds", "1704067200"], ["Unix milliseconds", "1704067200000"]] as const) {
            await page.getByRole("button", { name: `Copy ${label}`, exact: true }).click();
            await expect(announced(page, "status")).toHaveText(`${label} copied to the clipboard.`);
            await expect(page.locator("[data-tool-ui] button", { hasText: /^Copied$/ })).toHaveCount(1);
            await expectCopied(page, expected);
        }
        await page.goto("/tool/jwt-decoder");
        await page.locator("#jwt-input").fill(JWT);
        await page.getByRole("button", { name: "Decode token", exact: true }).click();
        await page.getByRole("button", { name: "Copy header", exact: true }).click();
        await expectCopied(page, '{\n  "alg": "HS256",\n  "typ": "JWT"\n}');
        await page.getByRole("button", { name: "Copy payload", exact: true }).click();
        await expect(page.getByRole("button", { name: "Copy header", exact: true })).toBeVisible();
        await expectCopied(page, '{\n  "sub": "m5-browser"\n}');
    });

    test("Reset clears copy feedback and a new result copies its own value", async ({ page }) => {
        await page.goto("/tool/percentage-calculator");
        await percentage(page, "-12.5", "80");
        await page.locator("#percentage-copy").click();
        await expect(announced(page, "status")).toHaveText("Result copied to the clipboard.");
        await expectCopied(page, "-10");
        await page.locator("#percentage-reset").click();
        await expect(announced(page, "status")).toHaveCount(0);
        await expect(page.locator("#percentage-copy")).toHaveCount(0);
        await expect(page.locator("#percentage-a")).toBeFocused();
        await percentage(page, "25", "80");
        await expect(page.locator("#percentage-copy")).toHaveText("Copy result");
        await page.locator("#percentage-copy").click();
        await expect(page.locator("#percentage-copy")).toHaveText("Copied");
        await expectCopied(page, "20");
    });

    test("worker-produced output copies exactly and shares the tool's status region", async ({ page }) => {
        await page.goto("/tool/markdown-to-html");
        await page.locator("[data-tool-ui] textarea").first().fill("# M5\n\nSentinel *text* ✓");
        await page.getByRole("button", { name: "Convert to HTML", exact: true }).click();
        await expect(announced(page, "status")).toHaveText("Conversion complete.");
        const output = await page.locator("[data-tool-ui] textarea").nth(1).inputValue();
        await page.getByRole("button", { name: "Copy HTML", exact: true }).click();
        await expect(announced(page, "status")).toHaveText("HTML copied.");
        await expectCopied(page, output);
        await page.locator("[data-tool-ui] textarea").first().fill("# other");
        await expect(announced(page, "status")).toHaveCount(0);
    });

    test("client and tool-to-tool navigation keep copying correct and start each tool idle", async ({ page }) => {
        await page.goto("/", { waitUntil: "networkidle" });
        await page.locator('a[href="/tool/percentage-calculator"]').first().click();
        await page.waitForURL("**/tool/percentage-calculator");
        await percentage(page, "15", "240");
        await page.locator("#percentage-copy").click();
        await expect(page.locator("#percentage-copy")).toHaveText("Copied");
        await expectCopied(page, "36");

        await page.goBack();
        await page.locator('a[href="/tool/age-calculator"]').first().click();
        await page.waitForURL("**/tool/age-calculator");
        await page.locator("#age-birth-date").fill("1990-06-15");
        await page.locator("#age-reference-date").fill("2026-12-03");
        await page.locator("#age-calculate").click();
        await page.locator("#age-copy-summary").click();
        await expect(announced(page, "status")).toHaveText("Summary copied to the clipboard.");
        expect(await readBack(page)).toContain("Age on 2026-12-03: 36 years, 5 months, 18 days");

        await page.goBack();
        await page.goForward();
        await page.waitForURL("**/tool/age-calculator");
        await expect(page.locator("#age-copy-summary")).toHaveCount(0);
        await expect(announced(page, "status")).toHaveCount(0);
    });

    test("a copy that settles after navigating away changes nothing on the next tool", async ({ page }) => {
        await page.goto("/", { waitUntil: "networkidle" });
        await page.locator('a[href="/tool/percentage-calculator"]').first().click();
        await page.waitForURL("**/tool/percentage-calculator");
        await percentage(page, "15", "240");
        await hold(page);
        await page.locator("#percentage-copy").click();
        await expect.poll(() => written(page)).toEqual(["36"]);
        await expect(page.locator("#percentage-copy")).toHaveText("Copy result");

        await page.goBack();
        await page.locator('a[href="/tool/base64-encoder-decoder"]').first().click();
        await page.waitForURL("**/tool/base64-encoder-decoder");
        await release(page);
        await page.locator("#base64-input").fill(SENTINEL);
        await page.getByRole("button", { name: "Encode", exact: true }).click();
        await expect(page.getByRole("button", { name: "Copy result", exact: true })).toBeEnabled();
        await expect(announced(page, "alert")).toHaveCount(0);
        // The already issued native write was not cancelled; only the stale UI outcome was discarded.
        await expectCopied(page, "36");
    });

    test("a copy pending during reload leaves the remounted tool idle", async ({ page }) => {
        await page.goto("/tool/percentage-calculator");
        await percentage(page, "25", "80");
        await hold(page);
        await page.locator("#percentage-copy").click();
        await page.reload();
        await expect(page.locator("#percentage-calculate")).toBeVisible();
        await expect(page.locator("#percentage-result-value")).toHaveCount(0);
        await expect(announced(page, "status")).toHaveCount(0);
        await expect(announced(page, "alert")).toHaveCount(0);
    });
});

test("clipboard rejection shows each tool's failure feedback with only the fixed diagnostic", async ({ createIsolatedContext }, testInfo) => {
    // Own context: the expected captureError diagnostics are asserted here instead of by the shared console contract.
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    const consoleError: string[] = [];
    const pageError: string[] = [];
    try {
        await context.addInitScript(() => {
            Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied M5-PRIVATE-8841")) } });
        });
        const page = await context.newPage();
        page.on("console", message => { if (message.type() === "error") consoleError.push(message.text()); });
        page.on("pageerror", error => pageError.push(error.message));

        await page.goto("/tool/percentage-calculator");
        await percentage(page, "8841", "100");
        await page.locator("#percentage-copy").click();
        await expect(announced(page, "alert")).toHaveText("Copying failed. Select the result above and copy it manually.");
        await expect(announced(page, "status")).toHaveCount(0);

        await page.goto("/tool/html-text-extractor");
        await page.locator("[data-tool-ui] textarea").first().fill("<p>M5-PRIVATE-8841</p>");
        await page.getByRole("button", { name: "Extract text", exact: true }).click();
        await expect(announced(page, "status")).toHaveText("Conversion complete.");
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(announced(page, "alert")).toHaveText("Failed to copy to clipboard.");
        await expect(announced(page, "status")).toHaveCount(0);

        await expect.poll(() => consoleError.length).toBe(2);
        for (const message of consoleError) {
            expect(message).toContain("Clipboard write failed");
            for (const leaked of ["M5-PRIVATE", "8841", "denied"]) expect(message).not.toContain(leaked);
        }
        expect(pageError).toEqual([]);
    } finally {
        await context.close();
    }
});

test("a warmed, controlled tool copies offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL, timezoneId: "UTC" });
    await installClipboardGate(context);
    const page = await context.newPage();
    const failure: string[] = [];
    page.on("pageerror", error => failure.push(error.message));
    page.on("console", message => { if (message.type() === "error") failure.push(message.text()); });
    try {
        await page.goto("/tool/json-formatter");
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // M4: the worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await page.waitForLoadState("networkidle");
        await context.setOffline(true);
        await page.locator("#json-input").fill(`{"note":"${SENTINEL}","n":-12.5}`);
        await page.getByRole("button", { name: "Format JSON", exact: true }).click();
        const expected = `{\n  "note": "${SENTINEL}",\n  "n": -12.5\n}`;
        await expect(page.locator("#json-output")).toHaveValue(expected);
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(page.getByRole("button", { name: "Copied!", exact: true })).toBeVisible();
        await expectCopied(page, expected);
        await page.getByRole("button", { name: "Reset", exact: true }).click();
        await expect(page.getByRole("button", { name: "Copy result", exact: true })).toBeDisabled();
        await context.setOffline(false);
        expect(failure).toEqual([]);
    } finally {
        await context.setOffline(false);
    }
});

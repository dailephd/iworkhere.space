import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { isolatedTest as test } from "./support/fixture";

/*
 * v0.6.1 M3 diagnostic (DEF-03): records the JavaScript and other resources a route needs to reach its
 * usable state, with the same procedure for the baseline and the candidate. It asserts nothing about
 * bundle size and only runs when M3_MEASURE_DIR names a measurement directory.
 */

const outDir = process.env.M3_MEASURE_DIR;
const repetition = Math.max(1, Number(process.env.M3_REPETITIONS ?? "3"));

test.use({ serviceWorkers: "block" });
test.skip(!outDir, "Set M3_MEASURE_DIR to record a measurement");

const NON_TOOL_ROUTE = ["/", "/discover", "/about", "/privacy", "/guide", "/workflows", "/category/document", "/category/time", "/category/math", "/category/converter", "/no-such-page"];
const TOOL_ROUTE = [
    "/tool/timestamp-date-converter", "/tool/age-calculator", "/tool/percentage-calculator",
    "/tool/calculator", "/tool/merge-pdf", "/tool/compress-pdf", "/tool/heic-converter",
    "/tool/markdown-to-html", "/tool/regex-tester", "/tool/json-formatter",
    "/tool/length-converter", "/tool/temperature-converter", "/tool/volume-converter", "/tool/area-converter", "/tool/speed-converter", "/tool/data-storage-converter", "/tool/pressure-converter", "/tool/energy-converter", "/tool/power-converter", "/tool/fuel-economy-converter", "/tool/angle-converter",
];

interface ResourceRecord {
    path: string;
    hasRscQuery: boolean;
    initiatorType: string;
    transferSize: number;
    encodedBodySize: number;
    decodedBodySize: number;
    startTime: number;
    responseEnd: number;
}

async function install(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const store: string[] = [];
        (window as unknown as { __m3Csp: string[] }).__m3Csp = store;
        document.addEventListener("securitypolicyviolation", event => store.push(`${event.violatedDirective}|${event.blockedURI}`));
    });
}

async function snapshot(page: Page): Promise<{ resource: ResourceRecord[]; navigation: Record<string, number> | null; csp: string[] }> {
    return page.evaluate(() => {
        const resource = performance.getEntriesByType("resource").map(entry => {
            const item = entry as PerformanceResourceTiming;
            const url = new URL(item.name);
            return {
                path: url.pathname,
                hasRscQuery: url.searchParams.has("_rsc"),
                initiatorType: item.initiatorType,
                transferSize: item.transferSize,
                encodedBodySize: item.encodedBodySize,
                decodedBodySize: item.decodedBodySize,
                startTime: Math.round(item.startTime * 10) / 10,
                responseEnd: Math.round(item.responseEnd * 10) / 10,
            };
        });
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        const navigation = nav ? {
            transferSize: nav.transferSize, encodedBodySize: nav.encodedBodySize, decodedBodySize: nav.decodedBodySize,
            domContentLoaded: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), responseEnd: Math.round(nav.responseEnd),
        } : null;
        return { resource, navigation, csp: (window as unknown as { __m3Csp?: string[] }).__m3Csp ?? [] };
    });
}

/** Milliseconds from navigation start until the first tool control carries React props (hydrated and usable). */
async function hydratedControlMs(page: Page): Promise<number | null> {
    try {
        const handle = await page.waitForFunction(() => {
            const control = document.querySelector("[data-tool-ui] input, [data-tool-ui] textarea, [data-tool-ui] select, [data-tool-ui] button");
            return control && Object.keys(control).some(key => key.startsWith("__reactProps$")) ? performance.now() : false;
        }, undefined, { polling: "raf", timeout: 20_000 });
        return Math.round(await handle.jsonValue() as number);
    } catch {
        return null;
    }
}

function write(name: string, body: unknown): void {
    mkdirSync(outDir!, { recursive: true });
    writeFileSync(path.join(outDir!, name), JSON.stringify(body, null, 2));
}

for (const [kind, list] of [["non-tool", NON_TOOL_ROUTE], ["tool", TOOL_ROUTE]] as const) {
    for (const route of list) {
        for (let rep = 1; rep <= repetition; rep++) {
            test(`measure ${route} #${rep}`, async ({ page }, testInfo) => {
                const consoleError: string[] = [];
                const pageError: string[] = [];
                page.on("console", message => { if (message.type() === "error") consoleError.push(message.text().slice(0, 200)); });
                page.on("pageerror", error => pageError.push(error.message.slice(0, 200)));
                await install(page);
                const started = Date.now();
                const response = await page.goto(route, { waitUntil: "commit" });
                const hydratedMs = kind === "tool" ? await hydratedControlMs(page) : null;
                await page.waitForLoadState("networkidle");
                const settledMs = Date.now() - started;
                const html = response ? (await response.body()).length : 0;
                const cold = await snapshot(page);

                await page.reload({ waitUntil: "networkidle" });
                const warm = await snapshot(page);

                const safe = route.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home";
                write(`route-${testInfo.project.name}-${safe}-${String(rep).padStart(2, "0")}.json`, {
                    route, kind, repetition: rep, project: testInfo.project.name,
                    status: response?.status() ?? null, htmlDecodedBytes: html, hydratedControlMs: hydratedMs, settledMs,
                    cold, warm, consoleError, pageError,
                });
            });
        }
    }
}

for (const [from, link] of [["/", "/tool/calculator"], ["/discover", "/tool/merge-pdf"], ["/category/time", "/tool/age-calculator"]] as const) {
    for (let rep = 1; rep <= repetition; rep++) {
        test(`navigate ${from} -> ${link} #${rep}`, async ({ page }, testInfo) => {
            await install(page);
            await page.goto(from, { waitUntil: "networkidle" });
            const before = await snapshot(page);
            const started = Date.now();
            await page.locator(`a[href="${link}"]`).first().click();
            await page.waitForURL(`**${link}`);
            const hydratedMs = await hydratedControlMs(page);
            const latencyMs = Date.now() - started;
            await page.waitForLoadState("networkidle");
            const after = await snapshot(page);
            const known = new Set(before.resource.map(item => item.path + item.hasRscQuery));
            const added = after.resource.filter(item => !known.has(item.path + item.hasRscQuery));
            const safe = `${from}__${link}`.replace(/[^a-z0-9]+/gi, "_");
            write(`navigate-${testInfo.project.name}-${safe}-${String(rep).padStart(2, "0")}.json`, {
                from, link, repetition: rep, project: testInfo.project.name, latencyMs, hydratedControlMs: hydratedMs,
                addedResource: added, prefetchBeforeClick: before.resource.filter(item => item.hasRscQuery).map(item => item.path),
            });
        });
    }
}

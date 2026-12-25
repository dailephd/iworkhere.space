import path from "node:path";
import type { BrowserContext, Page, Response, TestInfo } from "@playwright/test";
import { test, expect } from "./support/fixture";

/**
 * v0.6.0 B4: permanent HEIC and Markdown/HTML heavy-runtime delivery boundaries.
 *
 * The heavy engines are bundled only into dedicated workers (heic-to in heicConverter.worker.ts; micromark,
 * hast-util-from-html/parse5, hast-util-to-mdast and mdast-util-to-markdown in markdown.worker.ts; hast-util-from-html
 * in textHtml.worker.ts). Production chunk names are hashed, so detection reads every same-origin JavaScript response,
 * including requests made by workers, and looks for strings that only the dependency itself contains. Each marker is
 * proven by a positive operation in this file before an absence assertion can rely on it. The PDF counterpart lives in
 * pdf-page-copy.spec.ts ("cold Home, Discover and image tool keep heavy PDF runtimes absent").
 */

const HEIC_FIXTURE = path.resolve("test/fixtures/images/heic-source.heic");

const MARKER = {
    // heic-to (libheif build) - the HEIC decoding engine.
    heicEngine: "heif_context_alloc",
    // micromark HTML compiler options - Markdown to HTML.
    markdownCompiler: "allowDangerousProtocol",
    // mdast-util-to-markdown - HTML to Markdown serializer.
    markdownSerializer: "Cannot handle unknown node",
    // parse5 error codes via hast-util-from-html - the HTML parser shared by the Markdown and Text/HTML workers.
    htmlParser: "eof-in-element-that-can-contain-only-text",
} as const;
type MarkerName = keyof typeof MARKER;
const ALL_MARKER = Object.keys(MARKER) as MarkerName[];

interface ScriptRecord { url: string; bytes: number; marker: MarkerName[] }
interface RuntimeLog { workers: string[] }
interface Observation { script: ScriptRecord[]; pending: Promise<void>[]; dispose: () => void }

/** Records every Worker constructed by the page, like the PDF and HEIC precedents. */
async function instrumentWorkers(page: Page) {
    await page.addInitScript(() => {
        const log: RuntimeLog = { workers: [] };
        Object.assign(window, { heavyRuntimeLog: log });
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
            constructor(url: string | URL, option?: WorkerOptions) { super(url, option); log.workers.push(new URL(String(url), location.href).href); }
        };
    });
}
const workers = (page: Page) => page.evaluate(() => (window as unknown as { heavyRuntimeLog: RuntimeLog }).heavyRuntimeLog.workers);

/** Reads each same-origin JavaScript response (page and worker requests) and records which heavy markers it carries. */
function observeScripts(context: BrowserContext, origin: string): Observation {
    const script: ScriptRecord[] = [];
    const pending: Promise<void>[] = [];
    const listener = (response: Response) => {
        const url = new URL(response.url());
        if (url.origin !== origin || !/\.m?js$/.test(url.pathname)) return;
        pending.push(response.body().then(body => {
            const text = body.toString("utf8");
            script.push({ url: url.pathname, bytes: body.length, marker: ALL_MARKER.filter(name => text.includes(MARKER[name])) });
        }, () => { script.push({ url: url.pathname, bytes: -1, marker: [] }); }));
    };
    context.on("response", listener);
    return { script, pending, dispose: () => context.off("response", listener) };
}
async function settled(page: Page, observation: Observation) {
    await page.waitForLoadState("networkidle");
    await Promise.all(observation.pending.splice(0));
}
const carrying = (script: ScriptRecord[], name: MarkerName) => script.filter(record => record.marker.includes(name));
// Response events can repeat a URL (P0 known limitation), so byte totals are also reported per unique URL.
const unique = (script: ScriptRecord[]) => [...new Map(script.map(record => [record.url, record])).values()];
const summary = (script: ScriptRecord[]) => ({
    count: script.length,
    bytes: script.reduce((total, record) => total + Math.max(record.bytes, 0), 0),
    uniqueUrlCount: unique(script).length,
    uniqueBytes: unique(script).reduce((total, record) => total + Math.max(record.bytes, 0), 0),
    unreadable: script.filter(record => record.bytes < 0).map(record => record.url),
    heavy: script.filter(record => record.marker.length).map(record => ({ url: record.url, bytes: record.bytes, marker: record.marker })),
});

// Files chosen or text entered before hydration can be dropped; Themes enables only after mount.
async function waitForHydration(page: Page) { await expect(page.getByRole("button", { name: "Themes", exact: true })).toBeEnabled(); }

async function attach(info: TestInfo, name: string, body: unknown) {
    await info.attach(name, { body: JSON.stringify(body, null, 2), contentType: "application/json" });
}

/** Loads a route cold, settles it, and returns the observed script delivery and worker creation. */
async function loadCold(page: Page, route: string, origin: string) {
    const observation = observeScripts(page.context(), origin);
    try {
        const response = await page.goto(route, { waitUntil: "networkidle" });
        expect(response?.status(), route).toBe(200);
        await waitForHydration(page);
        await settled(page, observation);
        return { script: [...observation.script], workers: await workers(page) };
    } finally {
        observation.dispose();
    }
}

const COLD_ROUTE = [
    "/", "/discover",
    "/category/image", "/category/text", "/category/time", "/category/math",
    "/tool/timestamp-date-converter", "/tool/age-calculator", "/tool/percentage-calculator",
    "/tool/image-converter", "/tool/calculator",
];

test.describe("v0.6.0 heavy-runtime isolation", () => {
    test.setTimeout(120_000);

    test("cold catalog, category and unrelated tool routes start no worker and receive no HEIC or Markdown/HTML engine", async ({ page, baseURL }, info) => {
        await instrumentWorkers(page);
        const evidence: Record<string, ReturnType<typeof summary> & { workers: string[] }> = {};
        for (const route of COLD_ROUTE) {
            const cold = await loadCold(page, route, new URL(baseURL!).origin);
            evidence[route] = { ...summary(cold.script), workers: cold.workers };
            expect(cold.workers, `${route} creates no worker`).toEqual([]);
            expect(cold.script.length, `${route} delivered readable JavaScript to scan`).toBeGreaterThan(0);
            expect(summary(cold.script).unreadable, `${route} script bodies are readable`).toEqual([]);
            for (const name of ALL_MARKER) expect(carrying(cold.script, name).map(record => record.url), `${route} carries no ${name}`).toEqual([]);
        }
        await attach(info, "cold-route-heavy-runtime-isolation", evidence);
    });

    test("HEIC: the idle tool starts nothing; a real file starts the engine worker and converts", async ({ page, baseURL }, info) => {
        await instrumentWorkers(page);
        const origin = new URL(baseURL!).origin;
        const idle = await loadCold(page, "/tool/heic-converter", origin);
        expect(idle.workers, "idle HEIC tool creates no worker").toEqual([]);
        expect(carrying(idle.script, "heicEngine"), "idle HEIC tool does not receive the engine").toEqual([]);

        const observation = observeScripts(page.context(), origin);
        try {
            await page.getByLabel("Choose HEIC image").setInputFiles(HEIC_FIXTURE);
            await expect(page.getByAltText("Selected HEIC source preview")).toBeVisible();
            await expect(page.getByRole("region", { name: "Source HEIC image" })).toContainText("480 × 320");
            await page.getByRole("button", { name: "Convert image", exact: true }).click();
            await expect(page.getByRole("heading", { name: "Converted image ready" })).toBeVisible();
            const output = await page.getByAltText("Converted image preview").evaluate(async image => {
                const element = image as HTMLImageElement;
                await element.decode();
                return { width: element.naturalWidth, height: element.naturalHeight };
            });
            expect(output).toEqual({ width: 480, height: 320 });
            await expect(page.getByRole("link", { name: "Download converted image" })).toBeVisible();
            await settled(page, observation);
            const created = await workers(page);
            // One worker inspects the selected file and one converts it; both are same-origin application workers.
            expect(created).toHaveLength(2);
            expect(created.map(url => new URL(url).origin)).toEqual([origin, origin]);
            const engine = carrying(observation.script, "heicEngine");
            expect(engine.length, "the operation delivered the HEIC engine (positive detection witness)").toBeGreaterThan(0);
            expect(Math.min(...engine.map(record => record.bytes)), "the engine is the multi-megabyte libheif build").toBeGreaterThan(1_000_000);
            for (const name of ["markdownCompiler", "markdownSerializer", "htmlParser"] as const) expect(carrying(observation.script, name)).toEqual([]);
            await attach(info, "heic-runtime-delivery", { idle: { ...summary(idle.script), workers: idle.workers }, operation: { ...summary(observation.script), workers: created } });
        } finally {
            observation.dispose();
        }
    });

    test("Markdown/HTML: the idle tool starts nothing; both conversion directions run in the operation-started worker", async ({ page, baseURL }, info) => {
        await instrumentWorkers(page);
        const origin = new URL(baseURL!).origin;
        const idle = await loadCold(page, "/tool/markdown-to-html", origin);
        expect(idle.workers, "idle Markdown / HTML tool creates no worker").toEqual([]);
        for (const name of ALL_MARKER) expect(carrying(idle.script, name), `idle Markdown / HTML tool carries no ${name}`).toEqual([]);

        const observation = observeScripts(page.context(), origin);
        try {
            await page.getByLabel("Markdown input").fill("# Heavy &copy; check\n\n*inert* text");
            await page.getByRole("button", { name: "Convert to HTML" }).click();
            await expect(page.getByLabel("HTML output")).toHaveValue("<h1>Heavy © check</h1>\n<p><em>inert</em> text</p>");
            await settled(page, observation);
            const forward = [...observation.script];
            expect((await workers(page)).length, "Markdown to HTML started a worker").toBeGreaterThan(0);
            expect(carrying(forward, "markdownCompiler").length, "Markdown compiler delivered (positive detection witness)").toBeGreaterThan(0);

            const direction = page.getByLabel("Conversion direction");
            await direction.selectOption("html-to-markdown");
            await expect(direction).toHaveValue("html-to-markdown");
            await page.getByLabel("HTML input").fill("<h1>&copy; Heavy</h1><p><strong>bold</strong> text</p>");
            await page.getByRole("button", { name: "Convert to Markdown" }).click();
            await expect(page.getByLabel("Markdown output")).toHaveValue("# © Heavy\n\n**bold** text\n");
            await settled(page, observation);
            const created = await workers(page);
            expect(created.length, "each operation runs in a worker").toBeGreaterThanOrEqual(2);
            expect(created.every(url => new URL(url).origin === origin)).toBe(true);
            expect(carrying(observation.script, "markdownSerializer").length, "Markdown serializer delivered (positive detection witness)").toBeGreaterThan(0);
            expect(carrying(observation.script, "htmlParser").length, "HTML parser delivered (positive detection witness)").toBeGreaterThan(0);
            expect(carrying(observation.script, "heicEngine")).toEqual([]);
            await attach(info, "markdown-runtime-delivery", { idle: { ...summary(idle.script), workers: idle.workers }, forward: summary(forward), operation: { ...summary(observation.script), workers: created } });
        } finally {
            observation.dispose();
        }
    });

    test("Text/HTML: the idle extractor starts nothing; extraction delivers only the shared HTML parser in its own worker", async ({ page, baseURL }, info) => {
        await instrumentWorkers(page);
        const origin = new URL(baseURL!).origin;
        const idle = await loadCold(page, "/tool/html-text-extractor", origin);
        expect(idle.workers, "idle Text / HTML tool creates no worker").toEqual([]);
        for (const name of ALL_MARKER) expect(carrying(idle.script, name), `idle Text / HTML tool carries no ${name}`).toEqual([]);

        const observation = observeScripts(page.context(), origin);
        try {
            const tool = page.locator("[data-tool-ui]");
            await tool.getByLabel("HTML input").fill("<p>&copy; Heavy <b>runtime</b></p>");
            await tool.getByRole("button", { name: "Extract text" }).click();
            await expect(tool.getByLabel("Plain text output")).toHaveValue("© Heavy runtime");
            await settled(page, observation);
            const created = await workers(page);
            expect(created).toHaveLength(1);
            expect(new URL(created[0]).origin).toBe(origin);
            expect(carrying(observation.script, "htmlParser").length, "HTML parser delivered (positive detection witness)").toBeGreaterThan(0);
            // The Markdown compiler/serializer and the HEIC engine belong to other workers.
            for (const name of ["markdownCompiler", "markdownSerializer", "heicEngine"] as const) expect(carrying(observation.script, name)).toEqual([]);
            await attach(info, "text-html-runtime-delivery", { idle: { ...summary(idle.script), workers: idle.workers }, operation: { ...summary(observation.script), workers: created } });
        } finally {
            observation.dispose();
        }
    });
});

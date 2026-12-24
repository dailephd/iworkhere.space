import { createHash } from "node:crypto";
import { isolatedTest as test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";
import { EXPECTED_COUNT, PUBLIC_PAGE_TITLE, TOOL_SLUG } from "../acceptance/inventory";

const additions = [
    ["exif-viewer-remover", "image", "EXIF Viewer / Remover"],
    ["image-to-text", "image", "Image to Text"],
    ["background-remover", "image", "Background Remover"],
    ["mp4-to-mp3", "media", "MP4 to MP3"],
    ["currency-converter", "converter", "Currency Converter"],
] as const;
const engine = /\/vendor\/(?:npm\/(?:tesseract|onnxruntime)|assets\/(?:tessdata_fast|u2netp|ffmpeg-reduced))/;
const origin = "https://iworkhere.space";

test("production routes and discovery expose the exact integrated catalog", async ({ request, page }) => {
    test.setTimeout(120_000);
    const xml = await (await request.get("/sitemap.xml")).text();
    const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(new Set(listed).size).toBe(EXPECTED_COUNT.publicPath);
    expect(listed.sort()).toEqual(Object.keys(PUBLIC_PAGE_TITLE).map(path => origin + path).sort());
    for (const slug of TOOL_SLUG) {
        const path = `/tool/${slug}`;
        const response = await request.get(path);
        expect(response.status(), path).toBe(200);
        const html = await response.text();
        expect(html, path).toContain(`<title>${PUBLIC_PAGE_TITLE[path]}</title>`);
        expect(html, path).toContain(`href="${origin}${path}"`);
    }
    expect((await request.get("/tool/b3-no-such-tool")).status()).toBe(404);
    for (const path of ["/", "/discover"]) {
        await page.goto(path);
        await waitForHydration(page);
        for (const [slug] of additions) await expect(page.locator(`main a[href="/tool/${slug}"]`)).toHaveCount(1);
    }
    const category = page.locator('[data-category-nav-list] a[href^="/category/"]');
    const href = await category.evaluateAll(list => [...new Set(list.map(one => one.getAttribute("href")))]);
    expect(href).toEqual(["document", "text", "math", "converter", "time", "image", "media", "developer"].map(id => `/category/${id}`));
    await page.goto("/category/media");
    await expect(page.getByRole("heading", { level: 1, name: "Media" })).toBeVisible();
    await expect(page.locator('main a[href^="/tool/"]')).toHaveCount(1);
    await expect(page.locator('[data-tool-icon="mp4-to-mp3"]')).toHaveCount(1);
    const [media, image] = await page.locator('main [data-category="media"]').first().evaluate(element => {
        const style = getComputedStyle(element);
        return [style.getPropertyValue("--category-color").trim(), style.getPropertyValue("--category-image").trim()];
    });
    expect(media).not.toBe("");
    expect(media).toBe(image);
    await page.goto("/category/converter");
    await expect(page.locator('main a[href^="/tool/"]')).toHaveCount(13);
    for (const [slug, category, name] of additions) {
        await page.goto(`/tool/${slug}`);
        await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
        await expect(page.locator(`nav[aria-label="Breadcrumb"] a[href="/category/${category}"]`)).toHaveCount(1);
        await expect(page.locator("ins.adsbygoogle")).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
});

test("catalog and idle file utilities start no new engine or tool worker", async ({ page }) => {
    const resources: string[] = [];
    const workers: string[] = [];
    page.context().on("request", request => {
        const pathname = new URL(request.url()).pathname;
        if (engine.test(pathname)) resources.push(pathname);
    });
    page.on("worker", worker => workers.push(worker.url()));
    for (const path of ["/", "/discover", "/category/image", "/tool/calculator", ...additions.slice(0, 4).map(([id]) => `/tool/${id}`)]) {
        await page.goto(path);
        await waitForHydration(page);
    }
    expect(resources).toEqual([]);
    expect(workers).toEqual([]);
});

test("production CSP and byte identities cover all new heavyweight resources", async ({ request }) => {
    const first = await request.get("/tool/background-remover");
    const second = await request.get("/tool/background-remover");
    const policy = first.headers()["content-security-policy"];
    expect(policy).toMatch(/script-src[^;]+ 'nonce-[^']+'/);
    expect(policy).not.toContain("'unsafe-eval'");
    expect(second.headers()["content-security-policy"]).not.toBe(policy);
    expect(first.headers()["cross-origin-opener-policy"]).toBeUndefined();
    expect(first.headers()["cross-origin-embedder-policy"]).toBeUndefined();
    for (const [path, hash] of [
        ["/vendor/npm/tesseract.js@6.0.1/dist/worker.min.js", "38645599043239c0eb6db08a6504a92dcdc292200535f3e9339cd77c4443b842"],
        ["/vendor/npm/tesseract.js-core@6.1.2/tesseract-core-simd-lstm.wasm.js", "9d7c43fb206dc9f48475228b46bf35f888fa9e6259da2e67d5a75c77049f2dc7"],
        ["/vendor/assets/tessdata_fast/4.1.0/eng.traineddata", "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2"],
        ["/vendor/assets/u2netp/rembg-v0.0.0/u2netp.onnx", "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"],
        ["/vendor/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs", "c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234"],
        ["/vendor/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.mjs", "30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3"],
        ["/vendor/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm", "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d"],
        ["/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/ffmpeg-core.js", "96d84279c31375bcc5fcce1270c19a644755ef80283a612679715d580dd65a1b"],
        ["/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/ffmpeg-core.wasm", "4f88e6199feabd70b4e96f4f06b1f8db56568d326cfed3b355ad560c7585c8b6"],
    ]) {
        const asset = await request.get(path);
        expect(asset.status(), path).toBe(200);
        expect(createHash("sha256").update(await asset.body()).digest("hex"), path).toBe(hash);
        const workerPolicy = asset.headers()["content-security-policy"];
        expect(workerPolicy).toContain("script-src 'self' 'wasm-unsafe-eval'");
        expect(workerPolicy).not.toContain("'unsafe-eval'");
        if (path.endsWith(".wasm")) expect(asset.headers()["content-type"]).toContain("application/wasm");
    }
    expect((await request.get("/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/missing.wasm")).status()).toBe(404);
    const exifr = await request.get("/licenses/exifr-7.1.3-LICENSE.txt");
    expect(exifr.status()).toBe(200);
    expect(createHash("sha256").update(await exifr.body()).digest("hex")).toBe("e32a745bc4816c774d8e26bb9f04acde451b54669079e8b728d22fe9805c1225");
    const ocr = await request.get("/licenses/tesseract-6.0.1/NOTICE.md");
    expect(ocr.status()).toBe(200);
    expect(await ocr.text()).toContain("This software is based in part on the work of the Independent JPEG Group.");
});

test("the installed generation leaves currency and advanced assets outside Cache Storage", async ({ request, createIsolatedContext }, info) => {
    const context = await createIsolatedContext({ viewport: info.project.use.viewport });
    const page = await context.newPage();
    const worker = await request.get("/sw.js");
    const generation = /^var GENERATION = "([0-9a-f]{32})";/.exec(await worker.text())?.[1];
    expect(generation).toBeDefined();
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.route("**/api/currency-rates?b3=1", route => route.continue());
    const response = await request.get("/api/currency-rates?b3=1");
    expect(response.status()).toBe(400);
    expect(response.headers()["cache-control"]).toBe("no-store");
    expect(await page.evaluate(async () => (await fetch("/api/currency-rates?b3=1")).status)).toBe(400);
    await page.goto("/tool/image-to-text");
    await waitForHydration(page);
    const cached = await page.evaluate(async () => {
        const names = await caches.keys();
        const paths = (await Promise.all(names.map(async name => (await (await caches.open(name)).keys()).map(entry => new URL(entry.url).pathname)))).flat();
        return { names, paths };
    });
    expect(cached.names).toEqual([`iworkhere-shell-g1-${generation}`]);
    expect(cached.paths.filter(path => engine.test(path) || path.startsWith("/api/"))).toEqual([]);
    await context.setOffline(true);
    expect(await page.evaluate(async () => fetch("/api/currency-rates?b3=1").then(() => "response", () => "unavailable"))).toBe("unavailable");
    for (const slug of ["exif-viewer-remover", "background-remover", "mp4-to-mp3", "currency-converter"]) {
        const cold = await page.goto(`/tool/${slug}`);
        expect(cold?.status(), slug).toBe(503);
        expect(await cold?.text(), slug).toContain("not available offline");
    }
    await context.setOffline(false);
    expect((await page.goto("/tool/background-remover"))?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Background Remover", level: 1 })).toBeVisible();
});

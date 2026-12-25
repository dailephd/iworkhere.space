/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getAllTool, getAvailableCategory } from "@/module/tool/metadata";
import { getToolByCategory, getToolBySlug } from "@/module/tool/registry";
import { getGuideNode } from "@/module/content/toolFinder";
import { getValueExample } from "@/module/tool/valueExamples";
import { getToolCategoryLabel } from "@/module/tool/category";
import { searchToolItem } from "@/component/common/toolSearchMatch";
import { PUBLIC_PATH } from "../../test/acceptance/inventory";
import Home from "./page";
import Discover from "./discover/page";
import CategoryPage, { generateMetadata as categoryMetadata } from "./category/[category]/page";
import ToolPage, { generateMetadata as toolMetadata } from "./tool/[slug]/page";
import sitemap from "./sitemap";

vi.mock("@/component/tool/ToolClientFrame", () => ({
    ToolClientFrame: ({ toolId }: { toolId: string }) => <span data-boundary-tool={toolId} />,
}));

const catalog = [
    ["exif-viewer-remover", "image", "EXIF Viewer / Remover", "EXIF Viewer / Remover", "client-only"],
    ["image-to-text", "image", "Image to Text", "Image to Text (OCR)", "client-only"],
    ["background-remover", "image", "Background Remover", "Image Background Remover", "client-only"],
    ["mp4-to-mp3", "media", "MP4 to MP3", "MP4 to MP3 Converter", "client-only"],
    ["currency-converter", "converter", "Currency Converter", "Currency Converter", "requires-network"],
] as const;
const origin = "https://iworkhere.space";

function host(html: string) {
    const document = new DOMParser().parseFromString(html, "text/html");
    return document.body;
}

describe("v0.9.0 local catalog integration", () => {
    it("adds each exact tool once on Home, Discover, its category and finder, with its private policy", async () => {
        const home = host(renderToStaticMarkup(<Home />));
        const discover = host(renderToStaticMarkup(<Discover />));
        for (const [slug, category, name, , capability] of catalog) {
            const href = `/tool/${slug}`;
            expect(getAllTool().filter(tool => tool.id === slug || tool.slug === slug)).toHaveLength(1);
            expect(getToolBySlug(slug)).toMatchObject({
                id: slug, slug, category, name, capability: [capability], adsEligible: false,
                statePolicy: { persist: "none", shareableQuery: false }, seo: { canonicalPath: href },
            });
            const categoryPage = host(renderToStaticMarkup(await CategoryPage({ params: Promise.resolve({ category }) })));
            for (const surface of [home, discover, categoryPage]) {
                expect(surface.querySelectorAll(`a[href="${href}"]`), href).toHaveLength(1);
            }
            expect(getGuideNode(`recommend-tool-${slug}`)).toMatchObject({ target: { kind: "tool", toolId: slug } });
            expect(getValueExample(slug)).toBeUndefined();
        }
        expect(getToolByCategory("converter")).toHaveLength(13);
        expect(getAllTool().filter(tool => tool.adsEligible === false)).toHaveLength(27);
    });

    it("keeps the canonical Media order, label, membership and inherited accent roles", async () => {
        expect(getAvailableCategory()).toEqual(["document", "text", "math", "converter", "time", "image", "media", "developer"]);
        const media = host(renderToStaticMarkup(await CategoryPage({ params: Promise.resolve({ category: "media" }) })));
        expect(media.querySelector("h1")?.textContent).toBe("Media");
        expect([...media.querySelectorAll('a[href^="/tool/"]')].map(item => item.getAttribute("href"))).toEqual(["/tool/mp4-to-mp3"]);
        expect(media.querySelector('svg[data-tool-icon="mp4-to-mp3"]')?.getAttribute("aria-hidden")).toBe("true");
        expect(readFileSync("src/style/theme.css", "utf8")).toContain(
            ':is([data-category="image"], [data-category="media"]) { --category-color: var(--category-image); --category-soft: var(--category-image-soft); }',
        );
        const category = await categoryMetadata({ params: Promise.resolve({ category: "media" }) });
        expect(category.title).toBe("Media - iworkhere");
        expect(category.alternates?.canonical).toBe(origin + "/category/media");
    });

    it.each([
        ["gps metadata", "exif-viewer-remover"], ["english ocr", "image-to-text"],
        ["transparent background", "background-remover"], ["media mp3", "mp4-to-mp3"],
        ["ecb exchange", "currency-converter"],
    ])("matches %s to its exact catalog identity", (query, slug) => {
        const item = getAllTool().map(tool => ({ ...tool, categoryLabel: getToolCategoryLabel(tool.category) }));
        expect(searchToolItem(item, query).map(tool => tool.slug)).toEqual([slug]);
    });

    it.each(catalog)("renders %s through the existing tool route with its breadcrumb, title and guide", async (slug, category, name, title) => {
        const args = { params: Promise.resolve({ slug }) };
        const metadata = await toolMetadata(args);
        expect(metadata.title).toBe(`${title} - iworkhere`);
        expect(metadata.alternates?.canonical).toBe(`${origin}/tool/${slug}`);
        const page = host(renderToStaticMarkup(await ToolPage(args)));
        expect(page.querySelector("h1")?.textContent).toBe(name);
        expect(page.querySelector(`nav[aria-label="Breadcrumb"] a[href="/category/${category}"]`)).not.toBeNull();
        expect(page.querySelector("[data-boundary-tool]")?.getAttribute("data-boundary-tool")).toBe(slug);
        expect(page.querySelectorAll("[data-tool-guide] li").length).toBeGreaterThan(0);
        if (slug === "exif-viewer-remover") expect(page.querySelector('a[href="/licenses/exifr-7.1.3-LICENSE.txt"]')).not.toBeNull();
        if (slug === "image-to-text") expect(page.querySelector('a[href="/licenses/tesseract-6.0.1/NOTICE.md"]')).not.toBeNull();
        if (slug === "currency-converter") expect(page.textContent).toContain("European Central Bank (ECB) euro foreign exchange reference rates");
    });

    it("generates the exact canonical set and keeps aliases, API and private assets out", async () => {
        const url = sitemap().map(entry => entry.url);
        expect(url).toHaveLength(64);
        expect([...url].sort()).toEqual(PUBLIC_PATH.map(route => origin + route).sort());
        for (const slug of ["media", "currency", "EXIF-viewer-remover", "toString"]) {
            const args = { params: Promise.resolve({ slug }) };
            await expect(ToolPage(args)).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
            expect((await toolMetadata(args)).robots).toMatchObject({ index: false, follow: false });
        }
    });
});

describe("v0.9.0 literal lazy bindings", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("defers the exact named component and does not acquire any engine when the binding module loads", async () => {
        const fetch = vi.fn();
        const worker = vi.fn();
        vi.stubGlobal("fetch", fetch);
        vi.stubGlobal("Worker", worker);
        const binding = await import("@/module/tool/componentRegistry.client");
        for (const [slug] of catalog) {
            expect(binding.getBoundToolId().filter(id => id === slug)).toHaveLength(1);
            expect(binding.resolveToolComponent(slug)).toBeDefined();
        }
        const source = readFileSync("src/module/tool/componentRegistry.client.tsx", "utf8");
        for (const [slug, module, name] of [
            ["exif-viewer-remover", "./image/ExifMetadataTool", "ExifMetadataTool"],
            ["image-to-text", "./image/ImageOcrTool", "ImageOcrTool"],
            ["background-remover", "./image/BackgroundRemovalTool", "BackgroundRemovalTool"],
            ["mp4-to-mp3", "./media/Mp4ToMp3Tool", "Mp4ToMp3Tool"],
            ["currency-converter", "./converter/CurrencyConverterTool", "CurrencyConverterTool"],
        ]) {
            expect(source).toContain(`"${slug}": dynamic(() => import("${module}").then(module => module.${name}))`);
        }
        expect(binding.resolveToolComponent("no-such-tool")).toBeUndefined();
        expect(fetch).not.toHaveBeenCalled();
        expect(worker).not.toHaveBeenCalled();
    });
});

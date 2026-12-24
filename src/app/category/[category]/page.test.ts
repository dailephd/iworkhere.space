import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AppShell from "@/component/layout/AppShell";
import { ThemeProvider } from "@/component/common/ThemeProvider";
import { tool_category_definition_list } from "@/module/tool/category";
import { tool_definition_list } from "@/module/tool/registry";

vi.mock("next/navigation", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/navigation")>()), usePathname: () => "/category/image", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({
    default: ({ href, children, ...props }: { href: string; children: unknown }) =>
        createElement("a", { href, ...props }, children as never),
}));

import CategoryPage, { generateMetadata } from "./page";

describe("category route", () => {
    it("renders Image Resizer through the existing image category", async () => {
        const content = await CategoryPage({ params: Promise.resolve({ category: "image" }) });
        const html = renderToStaticMarkup(content);
        expect(html).toContain("Image Tools");
        expect(html).toContain('href="/tool/image-resizer"');
        expect(html).toContain("Image Resizer");
        expect(html).toContain('href="/tool/image-compressor"');
        expect(html).toContain("Image Compressor");
        expect(html).toContain('href="/tool/image-converter"');
        expect(html).toContain("JPG / PNG / WebP Converter");
        expect(html).not.toContain("No tool available");
    });
    it("renders existing category tools inside the shell's single main landmark", async () => {
        const categoryContent = await CategoryPage({
            params: Promise.resolve({ category: "text" }),
        });
        const html = renderToStaticMarkup(
            createElement(ThemeProvider, null, createElement(AppShell, null, categoryContent)),
        );
        expect(html.match(/<main\b/g)).toHaveLength(1);
        expect(html).toContain("Text Tools");
        expect(html).toContain('href="/tool/slugify"');
        expect(html).toContain('id="main-content"');
    });
    it("renders the developer category with the JSON Formatter / Validator", async () => {
        const content = await CategoryPage({ params: Promise.resolve({ category: "developer" }) });
        const html = renderToStaticMarkup(content);
        expect(html).toContain("Developer Tools");
        expect(html).toContain("Format JSON, generate identifiers, encode text, inspect tokens, test patterns, and hash data.");
        expect(html).toContain('href="/tool/json-formatter"');
        expect(html).toContain("JSON Formatter / Validator");
        expect(html).not.toContain("No tool available");
    });
    it("keeps the exact title of each unchanged pre-v0.4 category", async () => {
        const titles = { document: "PDF Tools", image: "Image Tools", text: "Text Tools", math: "Math Tools", time: "Time Tools" };
        for (const [category, title] of Object.entries(titles)) {
            const html = renderToStaticMarkup(await CategoryPage({ params: Promise.resolve({ category }) }));
            expect(html).toContain(`>${title}</h1>`);
        }
    });
    it("calls notFound for an unknown category and returns only the noindex, nofollow not-found metadata", async () => {
        await expect(CategoryPage({ params: Promise.resolve({ category: "unknown" }) })).rejects.toThrow();
        expect(await generateMetadata({ params: Promise.resolve({ category: "unknown" }) })).toEqual({
            title: "Page Not Found - iworkhere",
            robots: { index: false, follow: false },
        });
    });
    it("builds canonical metadata for developer from the category owner", async () => {
        const metadata = await generateMetadata({ params: Promise.resolve({ category: "developer" }) });
        expect(metadata.title).toBe("Developer Tools - iworkhere");
        expect(metadata.openGraph).toMatchObject({ title: "Developer Tools — iworkhere.space" });
        expect(metadata.description).toBe("Format JSON, generate identifiers, encode text, inspect tokens, test patterns, and hash data.");
    });
});

it("redirects the historical category permanently for page and metadata requests", async () => {
    const params = Promise.resolve({ category: "everyday" });
    for (const operation of [CategoryPage, generateMetadata]) {
        await expect(operation({ params })).rejects.toMatchObject({ digest: "NEXT_REDIRECT;replace;/category/converter;308;" });
    }
});

it("renders only the two converters and emits converter canonical metadata", async () => {
    const params = Promise.resolve({ category: "converter" });
    const html = renderToStaticMarkup(await CategoryPage({ params }));
    expect(html).toContain(">Converters</h1>");
    expect(html).toContain('href="/tool/length-converter"');
    expect(html).toContain('href="/tool/weight-converter"');
    expect(html).not.toContain("qr-code-generator");
    const metadata = await generateMetadata({ params });
    expect(metadata.title).toBe("Converters - iworkhere");
    expect(metadata.openGraph).toMatchObject({ title: "Converters — iworkhere.space" });
    expect(metadata.alternates?.canonical).toBe("https://iworkhere.space/category/converter");
});

describe("category task guidance", () => {
    const render = async (category: string) => renderToStaticMarkup(await CategoryPage({ params: Promise.resolve({ category }) }));
    const escaped = (text: string) => text.replaceAll("&", "&amp;").replaceAll("'", "&#x27;").replaceAll('"', "&quot;");

    it("renders identity, then registered tools, then task guidance, with one H1 and no tool links inside the guidance", async () => {
        for (const definition of tool_category_definition_list) {
            const html = await render(definition.id);
            const tools = tool_definition_list.filter(tool => tool.category === definition.id);
            expect(html.match(/<h1\b/g), definition.id).toHaveLength(1);
            const guidance = html.indexOf('id="category-guidance-title"'), available = html.indexOf('id="category-tool-title"');
            // AUD-031: the tool cards precede the guidance so the first usable card is in the first mobile viewport.
            const guidanceEnd = html.indexOf("</section>", guidance);
            expect(html.indexOf("</h1>"), definition.id).toBeLessThan(available);
            expect(available, definition.id).toBeLessThan(guidance);
            // A one-tool category would not restate the task or a one-item choice list next to the card; after B3 every
            // category has at least two tools.
            if (tools.length > 1) expect(html).toContain(escaped(definition.guidance.task));
            else expect(html).not.toContain(escaped(definition.guidance.task));
            expect(html).toContain(escaped(definition.guidance.limitation));
            for (const tool of tools) {
                expect(html.match(new RegExp(`href="/tool/${tool.slug}"`, "g")), `${definition.id}/${tool.slug} card`).toHaveLength(1);
            }
            expect(html.match(/href="\/tool\//g), definition.id).toHaveLength(tools.length);
            expect(html.slice(guidance, guidanceEnd)).not.toContain("<a ");
            for (const choice of tools.length > 1 ? definition.guidance.choice : []) {
                const tool = tools.find(one => one.id === choice.toolId)!;
                expect(html.slice(guidance, guidanceEnd), `${definition.id}/${choice.toolId}`).toContain(escaped(`${tool.name}</strong>: ${choice.when}`));
            }
        }
    });

    it("keeps the guidance visible rather than hidden or collapsed", async () => {
        for (const definition of tool_category_definition_list) {
            const html = await render(definition.id);
            // Decorative card icons legitimately carry aria-hidden; the guidance region itself must stay visible.
            const guidance = html.match(/<section aria-labelledby="category-guidance-title"[\s\S]*?<\/section>/);
            expect(guidance, definition.id).not.toBeNull();
            expect(guidance![0], definition.id).not.toMatch(/<details|hidden|display:\s*none|aria-hidden/i);
        }
    });

    it("keeps Math as an honest two-tool category and Time as a three-tool category, both indexable", async () => {
        const math = await render("math"), time = await render("time");
        expect(math).toContain('href="/tool/calculator"');
        expect(math).toContain('href="/tool/percentage-calculator"');
        expect(math.indexOf('href="/tool/calculator"')).toBeLessThan(math.indexOf('href="/tool/percentage-calculator"'));
        expect(math).toContain('data-tool-icon="percentage-calculator"');
        expect(math).toContain("Choosing a tool");
        expect(math).toContain("Calculator can show small rounding errors. Percentage Calculator uses exact decimals and rounds only for display.");
        expect(math).toContain("Neither tool solves symbolic equations or handles unlimited precision");
        expect(math).not.toMatch(/href="\/tool\/age-calculator"|timestamp-date-converter/);
        expect(time).toContain('href="/tool/time-arithmetic"');
        expect(time).toContain('href="/tool/timestamp-date-converter"');
        expect(time).toContain('href="/tool/age-calculator"');
        expect(time.indexOf('href="/tool/timestamp-date-converter"')).toBeLessThan(time.indexOf('href="/tool/age-calculator"'));
        expect(time).toContain('data-tool-icon="age-calculator"');
        expect(time).toContain("Time Arithmetic handles durations only.");
        expect(time).toContain("Named time zones and leap seconds are unsupported");
        expect(time).toContain("Age uses Gregorian calendar dates and the stated leap-day convention.");
        for (const category of ["math", "time"]) {
            const metadata = await generateMetadata({ params: Promise.resolve({ category }) });
            expect(metadata.alternates?.canonical).toBe(`https://iworkhere.space/category/${category}`);
            // No category-specific noindex: the shared indexing policy decides, identically for every category.
            expect(metadata.robots).toEqual((await generateMetadata({ params: Promise.resolve({ category: "image" }) })).robots);
        }
    });

    it("builds Time metadata from the corrected category description", async () => {
        const metadata = await generateMetadata({ params: Promise.resolve({ category: "time" }) });
        expect(metadata.description).toBe("Add or subtract durations, convert Unix timestamps and dates, and calculate calendar age.");
    });
});

describe("category workflow guides", () => {
    const guideHref = async (category: string) => {
        const html = renderToStaticMarkup(await CategoryPage({ params: Promise.resolve({ category }) }));
        return [...html.matchAll(/href="(\/workflows\/[^"]+)"/g)].map(match => match[1]);
    };

    it("offers the two PDF guides on the document page only", async () => {
        expect(await guideHref("document")).toEqual(["/workflows/assemble-pdf-packet", "/workflows/pdf-pages-for-slides"]);
    });
    it("offers the two picture guides on the image page only", async () => {
        expect(await guideHref("image")).toEqual(["/workflows/prepare-image-for-upload", "/workflows/heic-photos-to-pdf"]);
    });
    it("lists no guide on any other category page", async () => {
        for (const definition of tool_category_definition_list) {
            if (definition.id === "document" || definition.id === "image") continue;
            expect(await guideHref(definition.id), definition.id).toEqual([]);
        }
    });
});

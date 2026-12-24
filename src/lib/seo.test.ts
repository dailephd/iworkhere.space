import { afterEach, describe, it, expect, vi } from "vitest"
import { buildBrowserTitle, buildToolMetadata, buildCategoryMetadata, buildNotFoundMetadata, buildPageMetadata, canonicalUrl, isIndexable } from "./seo"

afterEach(() => vi.unstubAllEnvs())

const environmentCase = [
    { name: "Vercel production", vercel: "production", node: "production", indexable: true },
    { name: "generic production", vercel: undefined, node: "production", indexable: true },
    { name: "Vercel preview", vercel: "preview", node: "production", indexable: false },
    { name: "Vercel development", vercel: "development", node: "production", indexable: false },
    { name: "local development", vercel: undefined, node: "development", indexable: false },
]

describe("buildNotFoundMetadata", () => {
    it.each(environmentCase)("never indexes or follows a missing resource in $name", ({ vercel, node }) => {
        vi.stubEnv("VERCEL_ENV", vercel)
        vi.stubEnv("NODE_ENV", node)
        expect(buildNotFoundMetadata().robots).toEqual({ index: false, follow: false })
    })

    it("supplies only the not-found title and robots policy", () => {
        expect(buildNotFoundMetadata()).toEqual({
            title: "Page Not Found - iworkhere",
            robots: { index: false, follow: false },
        })
    })

    it("never carries Home or any other page's canonical, description or social metadata", () => {
        const metadata = buildNotFoundMetadata()
        expect(metadata.alternates).toBeUndefined()
        expect(metadata.description).toBeUndefined()
        expect(metadata.openGraph).toBeUndefined()
        expect(metadata.twitter).toBeUndefined()
    })
})

describe("valid-resource robots semantics", () => {
    it.each(environmentCase)("tool, category and page metadata follow the indexing boundary in $name", ({ vercel, node, indexable }) => {
        vi.stubEnv("VERCEL_ENV", vercel)
        vi.stubEnv("NODE_ENV", node)
        const expected = { index: indexable, follow: indexable }
        expect(buildPageMetadata({ title: "Page", description: "Purpose", canonicalPath: "/" }).robots).toEqual(expected)
        expect(buildToolMetadata({ title: "Tool", description: "Purpose", canonicalPath: "/tool/calculator" }).robots).toEqual(expected)
        expect(buildCategoryMetadata("math", "Math Tools", "Purpose").robots).toEqual(expected)
    })
})

describe("buildToolMetadata", () => {
    const seo = {
        title: "Slugify Text",
        description: "Free slug generator",
        canonicalPath: "/tool/slugify",
    }

    it("appends the browser suffix once and keeps the descriptive social title", () => {
        const result = buildToolMetadata(seo)
        expect(result.title).toBe("Slugify Text - iworkhere")
        expect(result.openGraph).toMatchObject({ title: "Slugify Text — iworkhere.space" })
        expect(result.twitter).toMatchObject({ title: "Slugify Text — iworkhere.space" })
    })

    it("passes description through", () => {
        const result = buildToolMetadata(seo)
        expect(result.description).toBe("Free slug generator")
    })

    it("generates canonical URL", () => {
        const result = buildToolMetadata(seo)
        expect(result.alternates?.canonical).toBe(
            "https://iworkhere.space/tool/slugify",
        )
    })

    it("generates openGraph metadata", () => {
        const result = buildToolMetadata(seo)
        const og = result.openGraph as Record<string, unknown>
        expect(og).toBeDefined()
        expect(og.title).toBe("Slugify Text — iworkhere.space")
        expect(og.description).toBe("Free slug generator")
        expect(og.url).toBe("https://iworkhere.space/tool/slugify")
        expect(og.siteName).toBe("iworkhere.space")
        expect(og.type).toBe("website")
    })

    it("handles different seo input", () => {
        const other = {
            title: "Calculator",
            description: "Free calculator for quick math.",
            canonicalPath: "/tool/calculator",
        }
        const result = buildToolMetadata(other)
        expect(result.title).toBe("Calculator - iworkhere")
        expect(result.alternates?.canonical).toBe(
            "https://iworkhere.space/tool/calculator",
        )
    })
})

describe("indexability and public metadata", () => {
    it.each([
        [{ VERCEL_ENV: "production", NODE_ENV: "production" }, true],
        [{ VERCEL_ENV: "preview", NODE_ENV: "production" }, false],
        [{ VERCEL_ENV: "development", NODE_ENV: "production" }, false],
        [{ VERCEL_ENV: "unknown", NODE_ENV: "production" }, false],
        [{ NODE_ENV: "production" }, true],
        [{ NODE_ENV: "development" }, false],
        [{}, false],
    ])("uses a conservative environment boundary for %j", (environment, expected) => {
        expect(isIndexable(environment)).toBe(expected)
    })

    it.each(["/", "/discover", "/tool/image-resizer", "/tool/calculator", "/category/image"])("builds canonical and social fields for %s", canonicalPath => {
        const result = buildPageMetadata({ title: "Page", description: "Visible purpose", canonicalPath })
        const canonical = `https://iworkhere.space${canonicalPath}`
        expect(result.alternates?.canonical).toBe(canonical)
        expect(result.openGraph).toMatchObject({ title: "Page — iworkhere.space", description: "Visible purpose", url: canonical })
        expect(result.twitter).toMatchObject({ card: "summary", title: "Page — iworkhere.space", description: "Visible purpose" })
    })

    it("removes shared query and hash state from canonical identity", () => {
        expect(canonicalUrl("/tool/calculator?a=10&b=2#result")).toBe("https://iworkhere.space/tool/calculator")
    })
})

describe("buildBrowserTitle", () => {
    it("appends exactly one suffix to an unbranded title", () => {
        expect(buildBrowserTitle("Merge PDF Files Online")).toBe("Merge PDF Files Online - iworkhere")
        expect(buildBrowserTitle("Page Not Found")).toBe("Page Not Found - iworkhere")
    })

    it("applies the suffix to page metadata without branding the social titles twice", () => {
        const result = buildPageMetadata({ title: "All Tools", description: "d", canonicalPath: "/discover" })
        expect(result.title).toBe("All Tools - iworkhere")
        expect((result.title as string).match(/iworkhere/g)).toHaveLength(1)
        expect(result.openGraph).toMatchObject({ title: "All Tools — iworkhere.space" })
    })
})

describe("buildCategoryMetadata", () => {
    it("appends the browser suffix once for category pages", () => {
        const result = buildCategoryMetadata("text", "Text Tool", "Format and transform text.")
        expect(result.title).toBe("Text Tool - iworkhere")
    })

    it("passes description through", () => {
        const result = buildCategoryMetadata("text", "Text Tool", "Format and transform text.")
        expect(result.description).toBe("Format and transform text.")
    })

    it("generates canonical URL from slug", () => {
        const result = buildCategoryMetadata("math", "Math Tool", "Calculator and more.")
        expect(result.alternates?.canonical).toBe(
            "https://iworkhere.space/category/math",
        )
    })

    it("generates openGraph metadata", () => {
        const result = buildCategoryMetadata("time", "Time Tool", "Timezone utility.")
        const og = result.openGraph as Record<string, unknown>
        expect(og).toBeDefined()
        expect(og.title).toBe("Time Tool — iworkhere.space")
        expect(og.description).toBe("Timezone utility.")
        expect(og.url).toBe("https://iworkhere.space/category/time")
        expect(og.siteName).toBe("iworkhere.space")
        expect(og.type).toBe("website")
    })
})

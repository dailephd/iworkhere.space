import { describe, it, expect } from "vitest"
import {
    getAllTool,
    getToolSeoBySlug,
    getAllToolSeo,
    getAvailableCategory,
    getToolCount,
    getAllTag,
    getToolByTag,
    getToolByPopularity,
    getCatalogSearchItem,
} from "./metadata"
import { getToolGuide } from "./guide"
import { tool_definition_list } from "./registry"

describe("tool metadata index", () => {
    it("exposes GIF frame extraction under the existing converter and guide", () => {
        const converter = getCatalogSearchItem().find(item => item.slug === "image-converter")
        expect(converter?.publicOperations).toContainEqual(expect.objectContaining({
            id: "gif-frames", searchTerms: expect.arrayContaining(["gif to png", "gif frame zip"]),
        }))
        expect(getToolGuide("image-converter")?.section).toContainEqual(expect.objectContaining({
            operationId: ["gif-frames"], heading: "Animated GIF frame extraction",
        }))
        expect(getToolCount()).toBe(45)
    })

    it("discovers static and animated GIF creation as distinct operations of Image Converter", () => {
        const converter = getCatalogSearchItem().find(item => item.slug === "image-converter")
        const guide = getToolGuide("image-converter")
        expect(converter?.publicOperations).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: "gif-static", searchTerms: expect.arrayContaining(["png to gif"]) }),
            expect.objectContaining({ id: "gif-animated", searchTerms: expect.arrayContaining(["make animated gif", "edit gif"]) }),
        ]))
        expect(guide?.section).toEqual(expect.arrayContaining([
            expect.objectContaining({ operationId: ["gif-static"] }),
            expect.objectContaining({ operationId: ["gif-animated"] }),
        ]))
    })
    it("discovers animation interchange and extraction on the existing Image Converter route", () => {
        const converter = getCatalogSearchItem().find(item => item.slug === "image-converter")
        expect(converter?.publicOperations).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: "animation-interchange", searchTerms: expect.arrayContaining(["apng to gif", "animated webp to apng"]) }),
            expect.objectContaining({ id: "animation-frames", searchTerms: expect.arrayContaining(["apng frames to png", "animated webp frames to png"]) }),
        ]))
        const guide = getToolGuide("image-converter")
        expect(guide?.section).toEqual(expect.arrayContaining([
            expect.objectContaining({ operationId: ["animation-interchange"] }),
            expect.objectContaining({ operationId: ["animation-frames"] }),
        ]))
        expect(getToolCount()).toBe(45)
    })

    it("discovers supported MP4 clips under the existing Image Converter operation and guide", () => {
        const converter = getCatalogSearchItem().find(item => item.slug === "image-converter")
        expect(converter?.publicOperations).toContainEqual(expect.objectContaining({
            id: "video-clip-gif", availability: "conditional", searchTerms: ["mp4 to gif", "video clip to gif", "sample video frames"],
        }))
        expect(getToolGuide("image-converter")?.section).toContainEqual(expect.objectContaining({
            operationId: ["video-clip-gif"], text: expect.stringContaining("GIF contains no audio"),
        }))
        expect(getToolCount()).toBe(45)
    })

    it("discovers TIFF page extraction on the existing Converter route", () => {
        const converter = getCatalogSearchItem().find(item => item.slug === "image-converter")
        expect(converter?.publicOperations).toContainEqual(expect.objectContaining({
            id: "tiff-pages", searchTerms: expect.arrayContaining(["multipage tiff", "tiff to png", "tiff to jpg", "tiff to webp"]),
        }))
        expect(getToolGuide("image-converter")?.section).toContainEqual(expect.objectContaining({ operationId: ["tiff-pages"] }))
        expect(getToolCount()).toBe(45)
    })

    it("discovers both TIFF creation operations on the existing Converter route", () => {
        const converter = getCatalogSearchItem().find(item => item.slug === "image-converter")
        expect(converter?.publicOperations).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: "tiff-single", searchTerms: expect.arrayContaining(["png to tiff"]) }),
            expect.objectContaining({ id: "tiff-multipage", searchTerms: expect.arrayContaining(["create multipage tiff"]) }),
        ]))
        expect(getToolGuide("image-converter")?.section).toContainEqual(expect.objectContaining({
            operationId: ["tiff-single", "tiff-multipage"],
        }))
        expect(getToolCount()).toBe(45)
    })

    it("derives Image Resizer SEO and the populated image category from the registry", () => {
        expect(getToolSeoBySlug("image-resizer")).toEqual({
            title: "Image Resizer",
            description: "Resize, fit, crop or pad JPEG, PNG and WebP images, or export size variants as a ZIP.",
            canonicalPath: "/tool/image-resizer",
        })
        expect(getAvailableCategory()).toContain("image")
    })
    describe("getAllTool", () => {
        it("returns all tools from registry", () => {
            const result = getAllTool()
            expect(result).toBe(tool_definition_list)
            expect(result.length).toBe(tool_definition_list.length)
        })

        it("returns an array", () => {
            expect(Array.isArray(getAllTool())).toBe(true)
        })
    })

    it("derives Image Compressor SEO from the registry", () => {
        expect(getToolSeoBySlug("image-compressor")).toEqual({
            title: "Image Compressor",
            description: "Reduce image file size with quality or target-size controls, compare JPEG, WebP and eligible AVIF output, or compress in batches.",
            canonicalPath: "/tool/image-compressor",
        })
    })

    it("derives Converter SEO from the registry", () => {
        expect(getToolSeoBySlug("image-converter")).toEqual({
            title: "Image Converter", description: "Convert JPEG, PNG and WebP, with source-dependent options for SVG, ICO, BMP and AVIF.", canonicalPath: "/tool/image-converter",
        })
    })

    describe("getToolSeoBySlug", () => {
        it("returns seo for existing slug", () => {
            const seo = getToolSeoBySlug("slugify")
            expect(seo).toBeDefined()
            expect(seo?.title).toBe("Slug Generator")
            expect(seo?.canonicalPath).toBe("/tool/slugify")
        })

        it("returns seo for calculator slug", () => {
            const seo = getToolSeoBySlug("calculator")
            expect(seo).toBeDefined()
            expect(seo?.title).toBe("Online Calculator")
        })

        it("returns undefined for nonexistent slug", () => {
            expect(getToolSeoBySlug("nonexistent")).toBeUndefined()
        })

        it("returns undefined for empty string", () => {
            expect(getToolSeoBySlug("")).toBeUndefined()
        })
    })

    describe("getAllToolSeo", () => {
        it("returns seo data for every tool", () => {
            const result = getAllToolSeo()
            expect(result.length).toBe(tool_definition_list.length)
        })

        it("each seo entry has required fields", () => {
            const result = getAllToolSeo()
            for (const seo of result) {
                expect(seo).toHaveProperty("title")
                expect(seo).toHaveProperty("description")
                expect(seo).toHaveProperty("canonicalPath")
                expect(typeof seo.title).toBe("string")
                expect(typeof seo.description).toBe("string")
                expect(typeof seo.canonicalPath).toBe("string")
            }
        })
    })

    describe("getAvailableCategory", () => {
        it("returns an array of unique categories", () => {
            const result = getAvailableCategory()
            expect(Array.isArray(result)).toBe(true)
            const unique = new Set(result)
            expect(unique.size).toBe(result.length)
        })

        it("includes categories present in registry", () => {
            const result = getAvailableCategory()
            const registryCategory = new Set(
                tool_definition_list.map((t) => t.category),
            )
            for (const cat of registryCategory) {
                expect(result).toContain(cat)
            }
        })

        it("returns populated categories in canonical order", () => {
            expect(getAvailableCategory()).toEqual(["document", "text", "math", "converter", "time", "image", "media", "developer"])
        })

        it("does not include categories absent from registry", () => {
            const result = getAvailableCategory()
            const registryCategory = new Set(
                tool_definition_list.map((t) => t.category),
            )
            for (const cat of result) {
                expect(registryCategory.has(cat)).toBe(true)
            }
        })
    })

    describe("getToolCount", () => {
        it("returns the correct count", () => {
            expect(getToolCount()).toBe(tool_definition_list.length)
        })

        it("returns a positive number", () => {
            expect(getToolCount()).toBeGreaterThan(0)
        })
    })

    describe("getAllTag", () => {
        it("returns sorted unique tags", () => {
            const result = getAllTag()
            const expected = Array.from(
                new Set(tool_definition_list.flatMap((t) => t.tag ?? [])),
            ).sort()
            expect(result).toEqual(expected)
        })
    })

    describe("getToolByTag", () => {
        it("returns tools containing the tag", () => {
            const allTags = getAllTag()
            if (allTags.length > 0) {
                const tag = allTags[0]
                const result = getToolByTag(tag)
                expect(result.every((t) => t.tag?.includes(tag))).toBe(true)
                expect(result.length).toBeGreaterThan(0)
            }
        })

        it("returns empty array for unknown tag", () => {
            expect(getToolByTag("unknown-tag-xyz")).toEqual([])
        })
    })

    describe("getToolByPopularity", () => {
        it("returns tools sorted by popularity descending", () => {
            const result = getToolByPopularity()
            expect(result.length).toBe(tool_definition_list.length)
            for (let i = 0; i < result.length - 1; i++) {
                expect(result[i].popularity ?? 0).toBeGreaterThanOrEqual(
                    result[i + 1].popularity ?? 0,
                )
            }
        })
    })
})

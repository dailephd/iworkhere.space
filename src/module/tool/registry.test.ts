import { describe, expect, it } from "vitest"
import { getToolByCategory, getToolBySlug, tool_definition_list } from "./registry"
import { tool_category_definition_list } from "./category"
import { buildToolMetadata } from "@/lib/seo"

const EXPECTED_TOOL_BROWSER_TITLE: Record<string, string> = {
    "merge-pdf": "Merge PDF Files Online - iworkhere",
    "split-pdf": "Split PDF Pages Online - iworkhere",
    "images-to-pdf": "Images to PDF Converter - iworkhere",
    "pdf-to-image": "PDF to JPG and PNG Converter - iworkhere",
    "compress-pdf": "Compress PDF Files Online - iworkhere",
    "slugify": "Slug Generator - iworkhere",
    "calculator": "Online Calculator - iworkhere",
    "length-converter": "Length Converter - iworkhere",
    "html-text-extractor": "Text and HTML Converter - iworkhere",
    "weight-converter": "Weight Converter - iworkhere",
    "time-arithmetic": "Add and Subtract Time - iworkhere",
    "image-resizer": "Image Resizer - iworkhere",
    "image-compressor": "Image Compressor - iworkhere",
    "image-converter": "Image Converter - iworkhere",
    "heic-converter": "HEIC Converter - iworkhere",
    "json-formatter": "JSON Formatter and Validator - iworkhere",
    "word-character-counter": "Word and Character Counter - iworkhere",
    "qr-code-generator": "QR Code Generator - iworkhere",
    "password-generator": "Password Generator - iworkhere",
    "uuid-generator": "UUID Generator - iworkhere",
    "base64-encoder-decoder": "Base64 Encoder and Decoder - iworkhere",
    "url-encoder-decoder": "URL Encoder and Decoder - iworkhere",
    "jwt-decoder": "JWT Decoder - iworkhere",
    "regex-tester": "Regex Tester - iworkhere",
    "hash-generator": "Hash Generator - iworkhere",
    "text-diff": "Text Diff Checker - iworkhere",
    "markdown-to-html": "Markdown and HTML Converter - iworkhere",
    "timestamp-date-converter": "Unix Timestamp and Date Converter - iworkhere",
    "age-calculator": "Age Calculator by Birth Date - iworkhere",
    "percentage-calculator": "Percentage Calculator - iworkhere",
    "temperature-converter": "Temperature Converter - iworkhere",
    "volume-converter": "Volume Converter - iworkhere",
    "area-converter": "Area Converter - iworkhere",
    "speed-converter": "Speed Converter - iworkhere",
    "data-storage-converter": "Data Storage Converter - iworkhere",
    "pressure-converter": "Pressure Converter - iworkhere",
    "energy-converter": "Energy Converter - iworkhere",
    "power-converter": "Power Converter - iworkhere",
    "fuel-economy-converter": "Fuel Economy Converter - iworkhere",
    "angle-converter": "Angle Converter - iworkhere",
    "exif-viewer-remover": "EXIF Viewer / Remover - iworkhere",
    "image-to-text": "Image to Text (OCR) - iworkhere",
    "background-remover": "Image Background Remover - iworkhere",
    "mp4-to-mp3": "MP4 to MP3 Converter - iworkhere",
    "currency-converter": "Currency Converter - iworkhere",
}

const EXPECTED_FIXED_AND_CATEGORY_BROWSER_TITLE = [
    "Browser Tools for PDFs, Images and Text - iworkhere",
    "All Tools - iworkhere",
    "About - iworkhere",
    "Contact Us - iworkhere",
    "Privacy Policy - iworkhere",
    "PDF Tools - iworkhere",
    "Image Tools - iworkhere",
    "Text Tools - iworkhere",
    "Math Tools - iworkhere",
    "Converters - iworkhere",
    "Time Tools - iworkhere",
    "Media - iworkhere",
    "Developer Tools - iworkhere",
]

describe("registry browser titles", () => {
    it("maps all 45 registered tools to their exact descriptive browser titles", () => {
        expect(tool_definition_list).toHaveLength(45)
        for (const tool of tool_definition_list) {
            expect(buildToolMetadata(tool.seo).title, tool.slug).toBe(EXPECTED_TOOL_BROWSER_TITLE[tool.slug])
        }
    })

    it("keeps all 58 normal public route titles unique", () => {
        const all = [...Object.values(EXPECTED_TOOL_BROWSER_TITLE), ...EXPECTED_FIXED_AND_CATEGORY_BROWSER_TITLE]
        expect(all).toHaveLength(58)
        expect(new Set(all).size).toBe(58)
    })

    it("derives the eight category titles from the category owner", () => {
        const derived = tool_category_definition_list.map(category => `${category.title} - iworkhere`)
        expect(derived).toHaveLength(8)
        for (const title of derived) expect(EXPECTED_FIXED_AND_CATEGORY_BROWSER_TITLE).toContain(title)
    })
})

describe("registry invariants", () => {
    it("registers exactly the five implemented public document tools", () => {
        expect(getToolByCategory("document").map(tool => tool.id)).toEqual(["merge-pdf", "split-pdf", "images-to-pdf", "pdf-to-image", "compress-pdf"])
        for (const slug of ["merge-pdf", "split-pdf", "images-to-pdf", "pdf-to-image", "compress-pdf"]) {
            expect(getToolBySlug(slug)).toMatchObject({ id: slug, slug, category: "document", capability: ["client-only", "offline"], statePolicy: { persist: "none", shareableQuery: false }, seo: { canonicalPath: `/tool/${slug}` } })
        }
    })
    it("registers the local-only Image Resizer and resolves its image category", () => {
        const tool = getToolBySlug("image-resizer")
        expect(tool).toMatchObject({
            id: "image-resizer", slug: "image-resizer", name: "Image Resizer", category: "image",
            seo: { title: "Image Resizer", canonicalPath: "/tool/image-resizer" },
            capability: ["client-only", "offline"], tag: ["image", "resize", "utility"],
            statePolicy: { persist: "none", shareableQuery: false },
        })
        expect(getToolByCategory("image")).toContain(tool)
    })
    it("all tools have unique ids", () => {
        const ids = tool_definition_list.map(t => t.id)
        const uniqueIds = new Set(ids)
        expect(uniqueIds.size).toBe(ids.length)
    })

    it("all tools have unique slugs", () => {
        const slugs = tool_definition_list.map(t => t.slug)
        const uniqueSlugs = new Set(slugs)
        expect(uniqueSlugs.size).toBe(slugs.length)
    })

    it("all tools have valid categories", () => {
        const validCategories: string[] = tool_category_definition_list.map(definition => definition.id)
        for (const tool of tool_definition_list) {
            expect(validCategories).toContain(tool.category)
        }
    })

    it("all tools have required metadata", () => {
        for (const tool of tool_definition_list) {
            expect(tool.id).toBeDefined()
            expect(tool.slug).toBeDefined()
            expect(tool.name).toBeDefined()
            expect(tool.description).toBeDefined()
            expect(tool.seo).toBeDefined()
            expect(tool.seo.title).toBeDefined()
            expect(tool.seo.description).toBeDefined()
            expect(tool.seo.canonicalPath).toBeDefined()
            expect(tool.capability).toBeDefined()
        }
    })

    it("tags are lowercase and alphanumeric-ish", () => {
        for (const tool of tool_definition_list) {
            if (tool.tag) {
                for (const tag of tool.tag) {
                    expect(tag).toBe(tag.toLowerCase())
                    expect(tag).toMatch(/^[a-z0-9-]+$/)
                }
            }
        }
    })

    it("popularity is a non-negative number if present", () => {
        for (const tool of tool_definition_list) {
            if (tool.popularity !== undefined) {
                expect(typeof tool.popularity).toBe("number")
                expect(tool.popularity).toBeGreaterThanOrEqual(0)
            }
        }
    })

    it("includes the time arithmetic tool for discovery and routing", () => {
        const tool = tool_definition_list.find((entry) => entry.slug === "time-arithmetic")

        expect(tool).toBeDefined()
        expect(tool?.id).toBe("time-arithmetic")
        expect(tool?.category).toBe("time")
        expect(tool?.seo.canonicalPath).toBe("/tool/time-arithmetic")
        expect(tool?.statePolicy).toEqual({
            persist: "none",
            shareableQuery: false,
        })
    })

    it("resolves the time arithmetic tool by slug", () => {
        const tool = getToolBySlug("time-arithmetic")

        expect(tool?.id).toBe("time-arithmetic")
        expect(tool?.name).toBe("Time Arithmetic")
    })

    it("registers the local offline Image Compressor and the seven image tools in order", () => {
        const tool = getToolBySlug("image-compressor")
        expect(tool).toMatchObject({ id: "image-compressor", slug: "image-compressor", name: "Image Compressor", category: "image",
            seo: { title: "Image Compressor", canonicalPath: "/tool/image-compressor", description: "Reduce image file size with quality or target-size controls, compare JPEG, WebP and eligible AVIF output, or compress in batches." },
            capability: ["client-only", "offline"], tag: ["image", "compress", "utility"], statePolicy: { persist: "none", shareableQuery: false } })
        expect(getToolByCategory("image").map(entry => entry.slug)).toEqual(["image-resizer", "image-compressor", "image-converter", "heic-converter", "exif-viewer-remover", "image-to-text", "background-remover"])
        expect(tool_definition_list).toHaveLength(45)
    })

    it("registers Converter with its exact offline contract", () => {
        expect(getToolBySlug("image-converter")).toMatchObject({
            id: "image-converter", slug: "image-converter", name: "Image Converter", category: "image",
            description: "Convert JPEG, PNG and WebP, with source-dependent options for SVG, ICO, BMP and AVIF.",
            seo: { title: "Image Converter", description: "Convert JPEG, PNG and WebP, with source-dependent options for SVG, ICO, BMP and AVIF.", canonicalPath: "/tool/image-converter" },
            capability: ["client-only", "offline"], tag: ["image", "converter", "jpg", "png", "webp"],
            statePolicy: { persist: "none", shareableQuery: false },
        })
        expect(getToolBySlug("image-converter")?.popularity).toBeUndefined()
    })

    it("registers JSON Formatter / Validator with its exact local offline developer contract", () => {
        const tool = getToolBySlug("json-formatter")
        expect(tool).toMatchObject({
            id: "json-formatter", slug: "json-formatter", name: "JSON Formatter / Validator", category: "developer",
            description: "Format, minify or validate strict JSON text.",
            seo: { title: "JSON Formatter and Validator", description: "Format, minify, and validate strict JSON locally in your browser without uploading your data.", canonicalPath: "/tool/json-formatter" },
            capability: ["client-only", "offline"], tag: ["json", "developer", "format", "validate", "minify", "utility"],
            statePolicy: { persist: "none", shareableQuery: false },
        })
        expect(tool?.popularity).toBeUndefined()
        expect(getToolByCategory("developer").map(entry => entry.id)).toEqual(["json-formatter", "qr-code-generator", "password-generator", "uuid-generator", "base64-encoder-decoder", "url-encoder-decoder", "jwt-decoder", "regex-tester", "hash-generator"])
    })

    it("registers Word / Character Counter with its exact local offline text contract", () => {
        const tool = getToolBySlug("word-character-counter")
        expect(tool).toMatchObject({
            id: "word-character-counter", slug: "word-character-counter", name: "Word / Character Counter", category: "text",
            description: expect.stringMatching(/words.*lines.*character.*whitespace/i),
            seo: { title: "Word and Character Counter", description: "Count words, Unicode characters, characters excluding whitespace, and lines locally in your browser.", canonicalPath: "/tool/word-character-counter" },
            capability: ["client-only", "offline"], tag: ["text", "word", "character", "counter", "utility"],
            statePolicy: { persist: "none", shareableQuery: false },
        })
        expect(tool?.popularity).toBeUndefined()
        expect(getToolByCategory("text").map(entry => entry.id)).toEqual(["slugify", "html-text-extractor", "word-character-counter", "text-diff", "markdown-to-html"])
    })

    it("registers QR Code Generator with its exact local offline developer contract", () => {
        const tool = getToolBySlug("qr-code-generator")
        expect(tool).toMatchObject({
            id: "qr-code-generator", slug: "qr-code-generator", name: "QR Code Generator", category: "developer",
            description: "Turn text or a URL into a downloadable QR code PNG.",
            seo: { title: "QR Code Generator", description: "Generate a QR code from text or a URL locally in your browser and download it as a PNG.", canonicalPath: "/tool/qr-code-generator" },
            capability: ["client-only", "offline"], tag: ["qr", "code", "generator", "url", "developer", "utility"],
            statePolicy: { persist: "none", shareableQuery: false },
        })
        expect(tool?.popularity).toBeUndefined()
        expect(getToolByCategory("converter").map(entry => entry.id)).toEqual(["length-converter", "weight-converter", "temperature-converter", "volume-converter", "area-converter", "speed-converter", "data-storage-converter", "pressure-converter", "energy-converter", "power-converter", "fuel-economy-converter", "angle-converter", "currency-converter"])
        expect(getToolByCategory("developer").map(entry => entry.id)).toEqual(["json-formatter", "qr-code-generator", "password-generator", "uuid-generator", "base64-encoder-decoder", "url-encoder-decoder", "jwt-decoder", "regex-tester", "hash-generator"])
    })

    it("returns undefined for an unknown slug", () => {
        expect(getToolBySlug("unknown-tool")).toBeUndefined()
    })

    it("registers HEIC with its exact local offline contract", () => {
        expect(getToolBySlug("heic-converter")).toMatchObject({
            id: "heic-converter", slug: "heic-converter", name: "HEIC Converter", category: "image",
            description: "Convert supported HEIC and HEIF photos to JPEG or PNG, with WebP also available in batch mode.",
            seo: { title: "HEIC Converter", description: "Convert supported HEIC and HEIF photos to JPEG or PNG, with WebP also available in batch mode.", canonicalPath: "/tool/heic-converter" },
            capability: ["client-only", "offline"], tag: ["image", "converter", "heic", "heif", "jpg", "png", "webp"],
            statePolicy: { persist: "none", shareableQuery: false },
        })
    })

    it("includes the time arithmetic tool in the time category", () => {
        const tools = getToolByCategory("time")

        expect(tools.some((tool) => tool.slug === "time-arithmetic")).toBe(true)
    })

    it("returns only time-category tools for the time category query", () => {
        const tools = getToolByCategory("time")

        expect(tools.length).toBeGreaterThan(0)
        expect(tools.every((tool) => tool.category === "time")).toBe(true)
    })
})

/** The 27 v0.5.0 registrations in their canonical order; v0.6.0 tools are appended after them. */
const V050_TOOL_ORDER = [
    "merge-pdf", "split-pdf", "images-to-pdf", "pdf-to-image", "compress-pdf", "slugify", "calculator", "length-converter",
    "html-text-extractor", "weight-converter", "time-arithmetic", "image-resizer", "image-compressor", "image-converter",
    "heic-converter", "json-formatter", "word-character-counter", "qr-code-generator", "password-generator", "uuid-generator",
    "base64-encoder-decoder", "url-encoder-decoder", "jwt-decoder", "regex-tester", "hash-generator", "text-diff", "markdown-to-html",
]
/** Explicitly advertising-ineligible identities: the nine inherited from v0.5.0 plus each implemented later tool. */
const AD_INELIGIBLE_ID = new Set([
    "html-text-extractor", "password-generator", "base64-encoder-decoder", "url-encoder-decoder", "jwt-decoder", "regex-tester",
    "hash-generator", "text-diff", "markdown-to-html", "timestamp-date-converter", "age-calculator", "percentage-calculator",
    "temperature-converter", "volume-converter", "area-converter", "speed-converter", "data-storage-converter",
    "pressure-converter",
    "energy-converter",
    "power-converter",
    "fuel-economy-converter",
    "angle-converter",
    "exif-viewer-remover", "image-to-text", "background-remover", "mp4-to-mp3", "currency-converter",
])

it("keeps the v0.5.0 order and appends later tools after it", () => {
    expect(tool_definition_list.map(tool => tool.id)).toEqual([...V050_TOOL_ORDER, "timestamp-date-converter", "age-calculator", "percentage-calculator", "temperature-converter", "volume-converter", "area-converter", "speed-converter", "data-storage-converter", "pressure-converter", "energy-converter", "power-converter", "fuel-economy-converter", "angle-converter", "exif-viewer-remover", "image-to-text", "background-remover", "mp4-to-mp3", "currency-converter"])
})

it("declares advertising eligibility by explicit identity, preserving every inherited flag", () => {
    expect(AD_INELIGIBLE_ID.size).toBe(27)
    for (const tool of tool_definition_list) {
        expect(tool.adsEligible, tool.id).toBe(AD_INELIGIBLE_ID.has(tool.id) ? false : undefined)
    }
    expect(tool_definition_list.filter(tool => tool.adsEligible === false).map(tool => tool.id).sort()).toEqual([...AD_INELIGIBLE_ID].sort())
})

it("keeps the nine v0.5.0 local utilities on their local state policies", () => {
    for (const id of ["password-generator", "uuid-generator", "base64-encoder-decoder", "url-encoder-decoder", "jwt-decoder", "regex-tester", "hash-generator", "text-diff", "markdown-to-html"]) {
        const tool = getToolBySlug(id)!
        expect(tool.capability).toEqual(["client-only", "offline"])
        expect(tool.statePolicy).toEqual({ persist: "none", shareableQuery: false })
        expect(tool.seo.canonicalPath).toBe("/tool/" + id)
    }
})

it("registers Timestamp / Date Converter with its exact local, offline, non-shareable time contract", () => {
    const tool = getToolBySlug("timestamp-date-converter")
    expect(tool).toMatchObject({
        id: "timestamp-date-converter", slug: "timestamp-date-converter", name: "Timestamp / Date Converter", category: "time",
        description: "Convert Unix seconds or milliseconds to dates and convert dates with explicit UTC offsets back to timestamps.",
        seo: {
            title: "Unix Timestamp and Date Converter",
            description: "Convert Unix seconds or milliseconds to dates and convert dates with explicit UTC offsets back to timestamps.",
            canonicalPath: "/tool/timestamp-date-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["unix", "epoch", "timestamp", "seconds", "milliseconds", "date", "utc", "timezone", "time-zone"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
    expect(tool?.popularity).toBeUndefined()
    expect(getToolByCategory("time").map(entry => entry.id)).toEqual(["time-arithmetic", "timestamp-date-converter", "age-calculator"])
    expect(tool_definition_list.map(entry => entry.id).indexOf("timestamp-date-converter")).toBe(V050_TOOL_ORDER.length)
})

it("registers Temperature Converter with its exact local, offline, non-shareable converter contract", () => {
    const tool = getToolBySlug("temperature-converter")
    expect(tool).toMatchObject({
        id: "temperature-converter", slug: "temperature-converter", name: "Temperature Converter", category: "converter",
        description: "Convert temperatures between Celsius, Fahrenheit and Kelvin.",
        seo: {
            title: "Temperature Converter",
            description: "Convert Celsius, Fahrenheit and Kelvin temperatures locally in your browser, with absolute-zero validation.",
            canonicalPath: "/tool/temperature-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["temperature", "celsius", "fahrenheit", "kelvin", "weather", "unit-conversion"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
})

it("registers Volume Converter with its exact local, offline, non-shareable converter contract", () => {
    const tool = getToolBySlug("volume-converter")
    expect(tool).toMatchObject({
        id: "volume-converter", slug: "volume-converter", name: "Volume Converter", category: "converter",
        description: "Convert metric, US liquid and Imperial volume units.",
        seo: {
            title: "Volume Converter",
            description: "Convert litres, millilitres, cubic metres and US liquid or Imperial volume units locally in your browser.",
            canonicalPath: "/tool/volume-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["volume", "liter", "litre", "milliliter", "gallon", "fluid-ounce", "unit-conversion"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
})

it("registers Area Converter with its exact local, offline, non-shareable converter contract", () => {
    const tool = getToolBySlug("area-converter")
    expect(tool).toMatchObject({
        id: "area-converter", slug: "area-converter", name: "Area Converter", category: "converter",
        description: "Convert metric and customary area measurements.",
        seo: {
            title: "Area Converter",
            description: "Convert square metres, square feet, hectares, international acres and other supported area units locally in your browser.",
            canonicalPath: "/tool/area-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["area", "square-meter", "square-foot", "hectare", "acre", "unit-conversion"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
})

it("registers Speed Converter with its exact local, offline, non-shareable converter contract", () => {
    const tool = getToolBySlug("speed-converter")
    expect(tool).toMatchObject({
        id: "speed-converter", slug: "speed-converter", name: "Speed Converter", category: "converter",
        description: "Convert speed between metric, customary and nautical units.",
        seo: {
            title: "Speed Converter",
            description: "Convert metres per second, kilometres per hour, miles per hour, feet per second and knots locally in your browser.",
            canonicalPath: "/tool/speed-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["speed", "velocity", "mph", "km-h", "knot", "unit-conversion"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
})

it("registers Data Storage Converter with its exact local, offline, non-shareable converter contract", () => {
    const tool = getToolBySlug("data-storage-converter")
    expect(tool).toMatchObject({
        id: "data-storage-converter", slug: "data-storage-converter", name: "Data Storage Converter", category: "converter",
        description: "Convert bits, bytes, and decimal or binary data storage units.",
        seo: {
            title: "Data Storage Converter",
            description: "Convert bits, bytes, kilobytes, gigabytes and binary storage units locally in your browser with exact arithmetic.",
            canonicalPath: "/tool/data-storage-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["data-storage", "bits", "bytes", "kilobyte", "gigabyte", "binary-prefix", "unit-conversion"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
})

it("registers Pressure Converter with its exact local, offline, non-shareable converter contract", () => {
    const tool = getToolBySlug("pressure-converter")
    expect(tool).toMatchObject({
        id: "pressure-converter", slug: "pressure-converter", name: "Pressure Converter", category: "converter",
        description: "Convert between metric and customary pressure units.",
        seo: {
            title: "Pressure Converter",
            description: "Convert pascals, kilopascals, megapascals, bar, millibar, atmospheres, psi and Torr locally in your browser.",
            canonicalPath: "/tool/pressure-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["pressure", "pascal", "psi", "bar", "atmosphere", "torr", "unit-conversion"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
    expect(buildToolMetadata(tool!.seo).title).toBe("Pressure Converter - iworkhere")
})

it("registers Energy Converter with its exact local, offline, non-shareable converter contract", () => {
    const tool = getToolBySlug("energy-converter")
    expect(tool).toMatchObject({
        id: "energy-converter", slug: "energy-converter", name: "Energy Converter", category: "converter",
        description: "Convert between joules, watt-hours, calories and British thermal units.",
        seo: {
            title: "Energy Converter",
            description: "Convert joules, kilojoules, megajoules, watt-hours, kilowatt-hours, thermochemical calories and International Table BTU locally in your browser.",
            canonicalPath: "/tool/energy-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["energy", "joule", "kwh", "calorie", "btu", "unit-conversion"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
    expect(buildToolMetadata(tool!.seo).title).toBe("Energy Converter - iworkhere")
})

it("registers Power Converter with its exact local, offline, non-shareable converter contract", () => {
    const tool = getToolBySlug("power-converter")
    expect(tool).toMatchObject({
        id: "power-converter", slug: "power-converter", name: "Power Converter", category: "converter",
        description: "Convert between watts, kilowatts, megawatts and distinct horsepower units.",
        seo: {
            title: "Power Converter",
            description: "Convert watts, kilowatts, megawatts, mechanical horsepower and metric horsepower locally in your browser.",
            canonicalPath: "/tool/power-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["power", "watt", "kilowatt", "megawatt", "horsepower", "unit-conversion"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
    expect(buildToolMetadata(tool!.seo).title).toBe("Power Converter - iworkhere")
})

it("registers Fuel Economy Converter with its exact local, offline, non-shareable converter contract", () => {
    const tool = getToolBySlug("fuel-economy-converter")
    expect(tool).toMatchObject({
        id: "fuel-economy-converter", slug: "fuel-economy-converter", name: "Fuel Economy Converter", category: "converter",
        description: "Convert vehicle fuel efficiency and consumption between US, Imperial and metric units.",
        seo: {
            title: "Fuel Economy Converter",
            description: "Convert US mpg, Imperial mpg, kilometres per litre and litres per 100 kilometres locally in your browser.",
            canonicalPath: "/tool/fuel-economy-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["fuel-economy", "fuel-consumption", "mpg", "imperial-gallon", "km-l", "l-100km", "unit-conversion"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
    expect(buildToolMetadata(tool!.seo).title).toBe("Fuel Economy Converter - iworkhere")
})

it("registers Angle Converter with its exact local, offline, non-shareable converter contract", () => {
    const tool = getToolBySlug("angle-converter")
    expect(tool).toMatchObject({
        id: "angle-converter", slug: "angle-converter", name: "Angle Converter", category: "converter",
        description: "Convert between degrees, radians, gradians, turns and angular subdivisions.",
        seo: {
            title: "Angle Converter",
            description: "Convert degrees, radians, gradians, turns, arcminutes and arcseconds locally in your browser, with clearly identified approximate results.",
            canonicalPath: "/tool/angle-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["angle", "degree", "radian", "gradian", "arcminute", "arcsecond", "unit-conversion"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
    expect(buildToolMetadata(tool!.seo).title).toBe("Angle Converter - iworkhere")
})

it("registers Age Calculator with its exact local, offline, non-shareable time contract", () => {
    const tool = getToolBySlug("age-calculator")
    expect(tool).toMatchObject({
        id: "age-calculator", slug: "age-calculator", name: "Age Calculator", category: "time",
        description: "Calculate calendar age, elapsed days and the next birthday from a birth date and reference date.",
        seo: {
            title: "Age Calculator by Birth Date",
            description: "Calculate calendar age, elapsed days and the next birthday from a birth date and reference date.",
            canonicalPath: "/tool/age-calculator",
        },
        capability: ["client-only", "offline"],
        tag: ["age", "birthday", "birth-date", "calendar", "years", "months", "days", "weeks"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
    expect(tool?.popularity).toBeUndefined()
    expect(tool_definition_list.map(entry => entry.id).indexOf("age-calculator")).toBe(tool_definition_list.map(entry => entry.id).indexOf("timestamp-date-converter") + 1)
    expect(tool_definition_list.filter(entry => entry.category === "math").map(entry => entry.id)).toEqual(["calculator", "percentage-calculator"])
})

it("registers Percentage Calculator with its exact local, offline, non-shareable math contract", () => {
    const tool = getToolBySlug("percentage-calculator")
    expect(tool).toMatchObject({
        id: "percentage-calculator", slug: "percentage-calculator", name: "Percentage Calculator", category: "math",
        description: "Calculate percentages, percentage change, increases, decreases and percentage differences.",
        seo: {
            title: "Percentage Calculator",
            description: "Calculate percentages, percentage change, increases, decreases and percentage differences.",
            canonicalPath: "/tool/percentage-calculator",
        },
        capability: ["client-only", "offline"],
        tag: ["percentage", "percent", "discount", "increase", "decrease", "change", "difference", "ratio"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
    })
    expect(tool?.popularity).toBeUndefined()
    for (const tag of tool?.tag ?? []) expect(tag).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    const ids = tool_definition_list.map(entry => entry.id)
    expect(ids.indexOf("percentage-calculator")).toBe(ids.indexOf("age-calculator") + 1)
    expect(new Set(ids).size).toBe(ids.length)
    // The general Calculator keeps its own shareable floating-point contract.
    expect(getToolBySlug("calculator")?.statePolicy?.shareableQuery).toBe(true)
})

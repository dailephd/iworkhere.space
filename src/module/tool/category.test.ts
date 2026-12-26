import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { getToolCategoryDefinition, getToolCategoryLabel, isToolCategory, tool_category_definition_list } from "./category"
import { getAvailableCategory } from "./metadata"
import { tool_definition_list } from "./registry"

const categoryId = tool_category_definition_list.map((definition) => definition.id)

describe("canonical category definitions", () => {
    it("pins the canonical order with developer last", () => {
        expect(categoryId).toEqual(["document", "text", "math", "converter", "time", "image", "media", "developer"])
    })

    it("has unique ids and non-empty titles and descriptions", () => {
        expect(new Set(categoryId).size).toBe(categoryId.length)
        for (const definition of tool_category_definition_list) {
            expect(definition.title.trim()).not.toBe("")
            expect(definition.description.trim()).not.toBe("")
        }
    })

    it("uses natural public titles and descriptions for the Document, Image and Math categories", () => {
        // B3: the final two-tool Math description names percentages only because Percentage Calculator is registered there.
        const legacy = {
            document: ["PDF Tools", "Merge, split, convert and compress PDF files in your browser."],
            image: ["Image Tools", "Resize, compress and convert images, inspect JPEG metadata, recognize text or remove a background in your browser."],
            math: ["Math Tools", "Evaluate arithmetic expressions and calculate percentages."],
        } as const
        for (const [id, [title, description]] of Object.entries(legacy)) {
            expect(getToolCategoryDefinition(id as keyof typeof legacy)).toMatchObject({ id, title, description })
        }
    })

    it("names Text without claiming code and describes Time by its registered duration, timestamp and age tools", () => {
        // v0.4.3: "text and code" (no code tool in Text) and "Timezone, date, and calendar" were false claims.
        expect(getToolCategoryDefinition("text")).toMatchObject({ id: "text", title: "Text Tools", description: "Create slugs, convert between text and HTML, count text, compare lines, or convert between Markdown and HTML." })
        expect(getToolCategoryDefinition("text").description).not.toMatch(/timezone|calendar|\bcode\b/i)
        // B2: Time holds Time Arithmetic, Timestamp / Date Converter and Age Calculator. "Calendar age" is truthful only
        // because Age Calculator is registered there; Time still claims no time zone conversion.
        expect(getToolCategoryDefinition("time")).toMatchObject({ id: "time", title: "Time Tools", description: "Add or subtract durations, convert Unix timestamps and dates, and calculate calendar age." })
        expect(getToolCategoryDefinition("time").description).not.toMatch(/time ?zone|world clock|legal/i)
        expect(tool_definition_list.filter((tool) => tool.category === "time").map((tool) => tool.id)).toEqual(["time-arithmetic", "timestamp-date-converter", "age-calculator"])
    })

    it("defines developer", () => {
        expect(getToolCategoryDefinition("developer")).toMatchObject({
            id: "developer",
            title: "Developer Tools",
            description: "Format JSON, generate identifiers, encode text, inspect tokens, test patterns, and hash data.",
        })
    })

    it("validates only canonical ids", () => {
        expect(isToolCategory("developer")).toBe(true)
        for (const id of categoryId) expect(isToolCategory(id)).toBe(true)
        for (const value of ["", "everyday", "Converter", "Developer", "unknown", "toString", "__proto__", "document "]) {
            expect(isToolCategory(value)).toBe(false)
        }
    })
})

describe("category population stays registry-derived", () => {
    it("registers only canonical categories", () => {
        for (const tool of tool_definition_list) expect(isToolCategory(tool.category)).toBe(true)
    })

    it("returns populated categories in canonical order", () => {
        expect(getAvailableCategory()).toEqual(["document", "text", "math", "converter", "time", "image", "media", "developer"])
    })

    it("omits a canonical category that has no registered tool", () => {
        const original = [...tool_definition_list]
        const remaining = original.filter(tool => tool.category !== "developer")
        tool_definition_list.splice(0, tool_definition_list.length, ...remaining)
        try {
            expect(getAvailableCategory()).toEqual(["document", "text", "math", "converter", "time", "image", "media"])
            expect(getAvailableCategory()).not.toContain("developer")
        } finally {
            tool_definition_list.splice(0, tool_definition_list.length, ...original)
        }
        expect(getAvailableCategory()).toContain("developer")
    })
})

describe("category guidance", () => {
    const guidance = tool_category_definition_list.map((definition) => ({ id: definition.id, ...definition.guidance }))

    it("makes the advanced image tasks discoverable from the category", () => {
        const image = getToolCategoryDefinition("image").guidance
        const choice = Object.fromEntries(image.choice.map(item => [item.toolId, item.when]))
        expect(choice["image-resizer"]).toMatch(/crop.*pad.*several sizes/)
        expect(choice["image-compressor"]).toMatch(/byte target.*batch/)
        expect(choice["image-converter"]).toMatch(/trace an SVG.*ICO/)
        expect(choice["heic-converter"]).toMatch(/JPEG.*PNG.*WebP/)
        expect(choice["background-remover"]).toMatch(/brush refinement.*batch/)
        expect(image.limitation).not.toMatch(/HEIC .*one image at a time/)
    })

    it("gives every populated category a task, at least one tool choice and a limitation", () => {
        expect(guidance.map((one) => one.id)).toEqual(getAvailableCategory())
        for (const one of guidance) {
            expect(one.task.trim().length, `${one.id} task`).toBeGreaterThan(40)
            expect(one.limitation.trim().length, `${one.id} limitation`).toBeGreaterThan(40)
            expect(one.choice.length, `${one.id} choice`).toBeGreaterThan(0)
            for (const choice of one.choice) expect(choice.when.trim().length, `${one.id}/${choice.toolId}`).toBeGreaterThan(10)
        }
    })

    it("is distinct per category rather than one paragraph with names substituted", () => {
        for (const field of ["task", "limitation"] as const) {
            expect(new Set(guidance.map((one) => one[field])).size, field).toBe(guidance.length)
        }
        const when = guidance.flatMap((one) => one.choice.map((choice) => choice.when))
        expect(new Set(when).size).toBe(when.length)
    })

    it("resolves every choice to a registered tool of the same category and covers every registered tool once", () => {
        for (const one of guidance) {
            const registered = tool_definition_list.filter((tool) => tool.category === one.id).map((tool) => tool.id)
            expect(one.choice.map((choice) => choice.toolId).sort(), one.id).toEqual([...registered].sort())
        }
    })

    it("does not advertise capabilities that no registered tool provides", () => {
        for (const one of guidance) {
            expect(one.task, `${one.id} task`).not.toMatch(/translat|time ?zone|calendar|world clock|debug|compile|\bOffice\b|\bsign(?:ing|ature)?\b/i)
            if (one.id !== "converter") expect(one.task).not.toMatch(/currency/i)
            if (one.id !== "image") expect(one.task).not.toMatch(/\bOCR\b/i)
        }
    })

    it("states the honest limits of the final two-tool Math and three-tool Time categories", () => {
        expect(getToolCategoryDefinition("math").guidance).toEqual({
            task: "Choose a calculator for arithmetic or percentage calculations.",
            choice: [
                { toolId: "calculator", when: "Evaluate expressions with addition, subtraction, multiplication, division and parentheses." },
                { toolId: "percentage-calculator", when: "Find a percentage, compare two values or apply an increase or decrease." },
            ],
            limitation: "Calculator can show small rounding errors. Percentage Calculator uses exact decimals and rounds only for display. Neither tool solves symbolic equations or handles unlimited precision.",
        })
        // The limitation states the Calculator's real floating-point precision and denies arbitrary precision for both tools.
        expect(getToolCategoryDefinition("math").guidance.limitation).toMatch(/rounding errors/)
        expect(getToolCategoryDefinition("math").guidance.limitation).toMatch(/Neither tool solves symbolic equations or handles unlimited precision/)
        expect(tool_definition_list.filter((tool) => tool.category === "math").map((tool) => tool.id)).toEqual(["calculator", "percentage-calculator"])
        expect(getToolCategoryDefinition("time").guidance).toEqual({
            task: "Choose a tool for durations, timestamps and dates, or age and birthdays.",
            choice: [
                { toolId: "time-arithmetic", when: "Add or subtract durations in HH:MM." },
                { toolId: "timestamp-date-converter", when: "Convert Unix seconds or milliseconds and calendar dates with an explicit UTC offset." },
                { toolId: "age-calculator", when: "Calculate calendar age and the next birthday on a chosen reference date." },
            ],
            limitation: "Time Arithmetic handles durations only. Choose seconds or milliseconds for timestamps. For dates, enter a UTC offset. Named time zones and leap seconds are unsupported. Age uses Gregorian calendar dates and the stated leap-day convention.",
        })
        expect(JSON.stringify(getToolCategoryDefinition("time"))).not.toMatch(/percentage-calculator/i)
        // "percentage-calculator" contains "age-calculator" as a substring, so match the exact quoted identity.
        expect(JSON.stringify(getToolCategoryDefinition("math"))).not.toMatch(/"age-calculator"|timestamp/i)
    })

    it("keeps the Document, Image and Converter boundaries the batch requires", () => {
        expect(getToolCategoryDefinition("document").guidance.limitation).toMatch(/do not get smaller/)
        expect(getToolCategoryDefinition("document").guidance.limitation).toMatch(/not full PDF editors/)
        expect(getToolCategoryDefinition("image").guidance.limitation).toMatch(/does not recover detail/)
        expect(getToolCategoryDefinition("converter").guidance.limitation).toMatch(/US and Imperial gallons differ/)
        // Fuel economy is now covered, so the limitation no longer claims it is unsupported.
        expect(getToolCategoryDefinition("converter").guidance.limitation).not.toMatch(/no [^,;]*fuel economy/)
        expect(getToolCategoryDefinition("converter").guidance.choice.map(one => one.toolId)).toContain("fuel-economy-converter")
        // Angle is covered; the limitation separates the precision regimes instead of claiming every result is exact.
        expect(getToolCategoryDefinition("converter").guidance.choice.map(one => one.toolId)).toContain("angle-converter")
        expect(getToolCategoryDefinition("converter").guidance.limitation).not.toMatch(/no [^,;]*angle/)
        expect(getToolCategoryDefinition("converter").guidance.limitation).toMatch(/Length and weight results use up to six decimal places/)
        expect(getToolCategoryDefinition("converter").guidance.limitation).toMatch(/exact fractions.*18 significant digits/)
        expect(getToolCategoryDefinition("converter").guidance.limitation).toMatch(/Fuel economy uses a reciprocal conversion/)
        expect(getToolCategoryDefinition("converter").guidance.limitation).toMatch(/radians are approximate except at zero/)
        expect(getToolCategoryDefinition("converter").guidance.limitation).toMatch(/Currency estimates are for information only/)
        expect(getToolCategoryDefinition("developer").guidance.limitation).toMatch(/do not run, debug or compile code/)
    })
})

describe("single category identity owner", () => {
    function sourceFile(directory: string): string[] {
        return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
            const path = join(directory, entry.name)
            if (entry.isDirectory()) return sourceFile(path)
            return /\.(ts|tsx)$/.test(entry.name) ? [path] : []
        })
    }

    it("leaves no route-local category list or title/description switch under src", () => {
        const forbidden = ["VALID_" + "CATEGORY", "formatCategory" + "Title", "category" + "Description"]
        for (const path of sourceFile(join(process.cwd(), "src"))) {
            const text = readFileSync(path, "utf8")
            for (const name of forbidden) expect(text, `${path} still defines ${name}`).not.toContain(name)
        }
    })

    it("keeps ToolCategory derived rather than a hand-written union in type.ts", () => {
        const text = readFileSync(join(process.cwd(), "src/module/tool/type.ts"), "utf8")
        expect(text).not.toMatch(/"everyday"/)
        expect(text).toContain('from "./category"')
    })
})

it("migrates the public converter title and labels without accepting the historical id", () => {
    expect(getToolCategoryDefinition("converter")).toMatchObject({ id: "converter", title: "Converters", description: "Convert units of measure and estimate currency conversions using ECB reference rates." });
    expect(getToolCategoryLabel("converter")).toBe("Converters");
    expect(getToolCategoryLabel("developer")).toBe("Developer Tools");
    expect(isToolCategory("everyday")).toBe(false);
});

it("labels every category with its canonical definition title, never a capitalized id", () => {
    expect(tool_category_definition_list.map(definition => getToolCategoryLabel(definition.id))).toEqual([
        "PDF Tools", "Text Tools", "Math Tools", "Converters", "Time Tools", "Image Tools", "Media", "Developer Tools",
    ]);
    for (const definition of tool_category_definition_list) expect(getToolCategoryLabel(definition.id)).toBe(definition.title);
});

it("uses plural, natural category headings and describes only supported capabilities", () => {
    for (const definition of tool_category_definition_list) {
        expect(definition.title, definition.id).not.toMatch(/\bTool\b(?!s)/)
        expect(definition.title, definition.id).not.toContain("&")
        const claim = `${definition.description} ${definition.guidance.task}`
        // Dates are a supported Time capability only because Timestamp / Date Converter is registered there, and
        // calendar age only because Age Calculator is registered there.
        expect(claim, definition.id).not.toMatch(definition.id === "time" ? /time ?zone|media/i : /time ?zone|calendar|\bdates?\b|media/i)
    }
    expect(getToolCategoryDefinition("time").description).toMatch(/\bdates\b/)
    expect(getToolCategoryDefinition("time").description).toMatch(/calendar age/)
    expect(tool_definition_list.some((tool) => tool.category === "time" && tool.id === "timestamp-date-converter")).toBe(true)
    expect(tool_definition_list.some((tool) => tool.category === "time" && tool.id === "age-calculator")).toBe(true)
})

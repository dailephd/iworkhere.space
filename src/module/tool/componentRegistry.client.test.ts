import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { getBoundToolId, resolveToolComponent } from "./componentRegistry.client"
import { tool_definition_list } from "./registry"

/*
 * Independent oracle for DEF-03 binding parity. This table is deliberately not derived from the binding file: it
 * records, for every registered id, the implementation module and export that the v0.6.0 registry bound to it.
 * A swapped, missing or orphan binding fails here even though the keys of the binding table still match.
 */
const EXPECTED_BINDING: Record<string, [string, string]> = {
    "merge-pdf": ["./document/MergePdfTool", "MergePdfTool"],
    "split-pdf": ["./document/SplitPdfTool", "SplitPdfTool"],
    "images-to-pdf": ["./document/ImagesToPdfTool", "ImagesToPdfTool"],
    "pdf-to-image": ["./document/PdfToImageTool", "PdfToImageTool"],
    "compress-pdf": ["./document/CompressPdfTool", "CompressPdfTool"],
    "slugify": ["./text/SlugifyTool", "SlugifyTool"],
    "calculator": ["./math/CalculatorTool", "CalculatorTool"],
    "length-converter": ["./everyday/LengthConverterTool", "LengthConverterTool"],
    "html-text-extractor": ["./text/HtmlTextExtractorTool", "HtmlTextExtractorTool"],
    "weight-converter": ["./everyday/WeightConverterTool", "WeightConverterTool"],
    "time-arithmetic": ["./time/TimeArithmeticTool", "TimeArithmeticTool"],
    "image-resizer": ["./image/ImageResizerTool", "ImageResizerTool"],
    "image-compressor": ["./image/ImageCompressorTool", "ImageCompressorTool"],
    "image-converter": ["./image/ImageConverterTool", "ImageConverterTool"],
    "heic-converter": ["./image/HeicConverterTool", "HeicConverterTool"],
    "json-formatter": ["./developer/JsonFormatterTool", "JsonFormatterTool"],
    "word-character-counter": ["./text/WordCharacterCounterTool", "WordCharacterCounterTool"],
    "qr-code-generator": ["./everyday/QrCodeGeneratorTool", "QrCodeGeneratorTool"],
    "password-generator": ["./developer/PasswordGeneratorTool", "PasswordGeneratorTool"],
    "uuid-generator": ["./developer/UuidGeneratorTool", "UuidGeneratorTool"],
    "base64-encoder-decoder": ["./developer/Base64Tool", "Base64Tool"],
    "url-encoder-decoder": ["./developer/UrlCodecTool", "UrlCodecTool"],
    "jwt-decoder": ["./developer/JwtDecoderTool", "JwtDecoderTool"],
    "regex-tester": ["./developer/RegexTesterTool", "RegexTesterTool"],
    "hash-generator": ["./developer/HashGeneratorTool", "HashGeneratorTool"],
    "text-diff": ["./text/TextDiffTool", "TextDiffTool"],
    "markdown-to-html": ["./text/MarkdownToHtmlTool", "MarkdownToHtmlTool"],
    "timestamp-date-converter": ["./time/TimestampDateConverterTool", "TimestampDateConverterTool"],
    "age-calculator": ["./time/AgeCalculatorTool", "AgeCalculatorTool"],
    "percentage-calculator": ["./math/PercentageCalculatorTool", "PercentageCalculatorTool"],
    "temperature-converter": ["./converter/TemperatureConverterTool", "TemperatureConverterTool"],
    "volume-converter": ["./converter/VolumeConverterTool", "VolumeConverterTool"],
    "area-converter": ["./converter/AreaConverterTool", "AreaConverterTool"],
    "speed-converter": ["./converter/SpeedConverterTool", "SpeedConverterTool"],
    "data-storage-converter": ["./converter/DataStorageConverterTool", "DataStorageConverterTool"],
    "pressure-converter": ["./converter/PressureConverterTool", "PressureConverterTool"],
    "energy-converter": ["./converter/EnergyConverterTool", "EnergyConverterTool"],
    "power-converter": ["./converter/PowerConverterTool", "PowerConverterTool"],
    "fuel-economy-converter": ["./converter/FuelEconomyConverterTool", "FuelEconomyConverterTool"],
    "angle-converter": ["./converter/AngleConverterTool", "AngleConverterTool"],
    "exif-viewer-remover": ["./image/ExifMetadataTool", "ExifMetadataTool"],
    "image-to-text": ["./image/ImageOcrTool", "ImageOcrTool"],
    "background-remover": ["./image/BackgroundRemovalTool", "BackgroundRemovalTool"],
    "mp4-to-mp3": ["./media/Mp4ToMp3Tool", "Mp4ToMp3Tool"],
    "currency-converter": ["./converter/CurrencyConverterTool", "CurrencyConverterTool"],
}

const toolDirectory = path.resolve(__dirname)
const bindingSource = readFileSync(path.join(toolDirectory, "componentRegistry.client.tsx"), "utf8")

function boundTarget(toolId: string): [string, string] | undefined {
    const pattern = new RegExp(`"${toolId}": dynamic\\(\\(\\) => import\\("([^"]+)"\\)\\.then\\(module => module\\.(\\w+)\\)\\)`)
    const match = bindingSource.match(pattern)
    return match ? [match[1], match[2]] : undefined
}

describe("tool component binding parity", () => {
    const registeredId = tool_definition_list.map(tool => tool.id)

    it("binds exactly the registered tools, with no missing and no orphan binding", () => {
        expect([...getBoundToolId()].sort()).toEqual([...registeredId].sort())
        expect(Object.keys(EXPECTED_BINDING).sort()).toEqual([...registeredId].sort())
    })

    it.each(registeredId)("%s binds to its own implementation module and export", toolId => {
        expect(boundTarget(toolId)).toEqual(EXPECTED_BINDING[toolId])
    })

    it("names an existing module that exports each bound component", () => {
        for (const [toolId, [modulePath, exportName]] of Object.entries(EXPECTED_BINDING)) {
            const file = ["tsx", "ts"].map(extension => path.join(toolDirectory, `${modulePath}.${extension}`)).find(existsSync)
            expect(file, toolId).toBeDefined()
            expect(readFileSync(file!, "utf8"), toolId).toMatch(new RegExp(`export (function|const) ${exportName}\\b`))
        }
    })

    it("uses one distinct implementation per tool", () => {
        const target = registeredId.map(toolId => boundTarget(toolId)!.join(":"))
        expect(new Set(target).size).toBe(registeredId.length)
    })

    it("detects a swapped binding that keeps the key set intact", () => {
        const swapped = bindingSource
            .replace('import("./time/AgeCalculatorTool").then(module => module.AgeCalculatorTool)', "TEMP_SWAP")
            .replace('import("./math/PercentageCalculatorTool").then(module => module.PercentageCalculatorTool)', 'import("./time/AgeCalculatorTool").then(module => module.AgeCalculatorTool)')
            .replace("TEMP_SWAP", 'import("./math/PercentageCalculatorTool").then(module => module.PercentageCalculatorTool)')
        expect(swapped).not.toBe(bindingSource)
        const pattern = /"age-calculator": dynamic\(\(\) => import\("([^"]+)"\)\.then\(module => module\.(\w+)\)\)/
        expect(swapped.match(pattern)?.slice(1)).not.toEqual(EXPECTED_BINDING["age-calculator"])
    })
})

describe("tool component resolver", () => {
    it("resolves every registered id to a stable component", () => {
        for (const tool of tool_definition_list) {
            const first = resolveToolComponent(tool.id)
            expect(first, tool.id).toBeDefined()
            expect(resolveToolComponent(tool.id)).toBe(first)
        }
    })

    it.each(["", "unknown-tool", "constructor", "__proto__", "toString", "hasOwnProperty", "MERGE-PDF", " merge-pdf"])("returns no component for %j", toolId => {
        expect(resolveToolComponent(toolId)).toBeUndefined()
    })
})

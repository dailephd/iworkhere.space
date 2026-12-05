import type { ToolDefinition } from "./type";
import { SlugifyTool } from "./text/SlugifyTool";
import { HtmlTextExtractorTool } from "./text/HtmlTextExtractorTool";
import { CalculatorTool } from "@/module/tool/math/CalculatorTool";
import { LengthConverterTool } from "./everyday/LengthConverterTool";
import { WeightConverterTool } from "./everyday/WeightConverterTool";
import { TimeArithmeticTool } from "./time/TimeArithmeticTool";
import { ImageResizerTool } from "./image/ImageResizerTool";
import { ImageCompressorTool } from "./image/ImageCompressorTool";
import { ImageConverterTool } from "./image/ImageConverterTool";
import { HeicConverterTool } from "./image/HeicConverterTool";
import { MergePdfTool } from "./document/MergePdfTool";
import { SplitPdfTool } from "./document/SplitPdfTool";
import { ImagesToPdfTool } from "./document/ImagesToPdfTool";
import { PdfToImageTool } from "./document/PdfToImageTool";
import { CompressPdfTool } from "./document/CompressPdfTool";
import { JsonFormatterTool } from "./developer/JsonFormatterTool";
import { WordCharacterCounterTool } from "./text/WordCharacterCounterTool";
import { QrCodeGeneratorTool } from "./everyday/QrCodeGeneratorTool";

import { PasswordGeneratorTool } from "./developer/PasswordGeneratorTool";
import { UuidGeneratorTool } from "./developer/UuidGeneratorTool";
import { Base64Tool } from "./developer/Base64Tool";
import { UrlCodecTool } from "./developer/UrlCodecTool";
import { JwtDecoderTool } from "./developer/JwtDecoderTool";
import { RegexTesterTool } from "./developer/RegexTesterTool";
import { HashGeneratorTool } from "./developer/HashGeneratorTool";
import { TextDiffTool } from "./text/TextDiffTool";
import { MarkdownToHtmlTool } from "./text/MarkdownToHtmlTool";
import { TimestampDateConverterTool } from "./time/TimestampDateConverterTool";
import { AgeCalculatorTool } from "./time/AgeCalculatorTool";
import { PercentageCalculatorTool } from "./math/PercentageCalculatorTool";

export const tool_definition_list: ToolDefinition[] = [
    {
        id: "merge-pdf", slug: "merge-pdf", name: "Merge PDF",
        description: "Combine several PDF files into one PDF, in the order you choose.",
        category: "document",
        seo: { title: "Merge PDF Files Online", description: "Merge 2 to 10 PDF files into one PDF locally in your browser.", canonicalPath: "/tool/merge-pdf" },
        capability: ["client-only", "offline"],
        tag: ["pdf", "document", "merge", "combine", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: MergePdfTool,
    },
    {
        id: "split-pdf", slug: "split-pdf", name: "Split PDF",
        description: "Turn page ranges from one PDF into separate PDF files.",
        category: "document",
        seo: { title: "Split PDF Pages Online", description: "Split a PDF into up to 20 page groups locally in your browser.", canonicalPath: "/tool/split-pdf" },
        capability: ["client-only", "offline"],
        tag: ["pdf", "document", "split", "pages", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: SplitPdfTool,
    },
    {
        id: "images-to-pdf", slug: "images-to-pdf", name: "Images to PDF",
        description: "Turn JPEG and PNG images into one PDF, one image per page.",
        category: "document",
        seo: { title: "Images to PDF Converter", description: "Combine up to 20 JPEG and PNG images into one PDF locally in your browser.", canonicalPath: "/tool/images-to-pdf" },
        capability: ["client-only", "offline"],
        tag: ["pdf", "document", "image", "jpg", "jpeg", "png", "convert", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: ImagesToPdfTool,
    },
    {
        id: "pdf-to-image", slug: "pdf-to-image", name: "PDF to JPG / PNG",
        description: "Turn selected PDF pages into JPG or PNG images.",
        category: "document",
        seo: { title: "PDF to JPG and PNG Converter", description: "Convert selected PDF pages to JPG or PNG images locally in your browser.", canonicalPath: "/tool/pdf-to-image" },
        capability: ["client-only", "offline"],
        tag: ["pdf", "document", "image", "jpg", "jpeg", "png", "convert", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: PdfToImageTool,
    },
    {
        id: "compress-pdf", slug: "compress-pdf", name: "Compress PDF",
        description: "Reduce a PDF's size by restructuring it, without rasterizing pages.",
        category: "document",
        seo: { title: "Compress PDF Files Online", description: "Compress PDF structure locally in your browser with lossless QPDF optimization.", canonicalPath: "/tool/compress-pdf" },
        capability: ["client-only", "offline"],
        tag: ["pdf", "document", "compress", "optimize", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: CompressPdfTool,
    },
    {
        id: "slugify",
        slug: "slugify",
        name: "Slugify Text",
        description: "Turn a title or phrase into a lowercase, hyphenated URL slug.",
        category: "text",
        seo: {
            title: "Slug Generator",
            description: "Turn a title or phrase into a lowercase, hyphenated URL slug in your browser.",
            canonicalPath: "/tool/slugify",
        },
        capability: ["client-only", "offline"],
        tag: ["text", "utility"],
        popularity: 10,
        Component: SlugifyTool,
    },

    {
        id: "calculator",
        slug: "calculator",
        name: "Calculator",
        description: "Evaluate an arithmetic expression with + - * / and parentheses.",
        category: "math",
        seo: {
            title: "Online Calculator",
            description: "Evaluate arithmetic with + - * / and parentheses in your browser. Uses ordinary JavaScript numbers.",
            canonicalPath: "/tool/calculator",
        },
        capability: ["client-only", "offline"],
        tag: ["math", "calculate", "utility"],
        popularity: 20,
        statePolicy: {
            persist: "none",
            shareableQuery: true,
            defaultQuery: {
                expr: "",
            },
        },
        Component: CalculatorTool,
    },

    {
        id: "length-converter",
        slug: "length-converter",
        name: "Length Converter",
        description: "Convert a length between units such as meters, feet and miles.",
        category: "converter",
        seo: {
            title: "Length Converter",
            description: "Convert between meters, kilometers, centimeters, millimeters, inches, feet, yards and miles.",
            canonicalPath: "/tool/length-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["unit-converter", "converter"],
        popularity: 15,
        Component: LengthConverterTool,
    },

    {
        id: "html-text-extractor",
        slug: "html-text-extractor",
        name: "Text / HTML Converter",
        description: "Extract readable text from HTML or convert plain text into escaped HTML source.",
        category: "text",
        seo: {
            title: "Text and HTML Converter",
            description: "Convert HTML to plain text or plain text to HTML locally in your browser, with configurable extraction, local file import and download options.",
            canonicalPath: "/tool/html-text-extractor",
        },
        capability: ["client-only", "offline"],
        tag: ["text", "html", "extract", "convert", "plain", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        popularity: 14,
        Component: HtmlTextExtractorTool,
    },

    {
        id: "weight-converter",
        slug: "weight-converter",
        name: "Weight Converter",
        description: "Convert a mass between grams, kilograms, pounds and ounces.",
        category: "converter",
        seo: {
            title: "Weight Converter",
            description: "Convert between grams, kilograms, pounds and ounces.",
            canonicalPath: "/tool/weight-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["unit-converter", "converter"],
        popularity: 12,
        Component: WeightConverterTool,
    },

    {
        id: "time-arithmetic",
        slug: "time-arithmetic",
        name: "Time Arithmetic",
        description: "Add or subtract two HH:MM durations to get a new duration.",
        category: "time",
        seo: {
            title: "Add and Subtract Time",
            description: "Add or subtract two HH:MM durations. A subtraction that would go below 00:00 is rejected.",
            canonicalPath: "/tool/time-arithmetic",
        },
        capability: ["client-only", "offline"],
        tag: ["time", "utility"],
        popularity: 11,
        statePolicy: {
            persist: "none",
            shareableQuery: false,
        },
        Component: TimeArithmeticTool,
    },
    {
        id: "image-resizer",
        slug: "image-resizer",
        name: "Image Resizer",
        description: "Change the pixel width and height of a JPEG, PNG or WebP image.",
        category: "image",
        seo: {
            title: "Image Resizer",
            description: "Resize JPEG, PNG, and WebP images locally in your browser.",
            canonicalPath: "/tool/image-resizer",
        },
        capability: ["client-only", "offline"],
        tag: ["image", "resize", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: ImageResizerTool,
    },
    {
        id: "image-compressor",
        slug: "image-compressor",
        name: "Image Compressor",
        description: "Reduce the file size of a JPEG, PNG or WebP image.",
        category: "image",
        seo: {
            title: "Image Compressor",
            description: "Compress JPEG, PNG, and WebP images locally in your browser.",
            canonicalPath: "/tool/image-compressor",
        },
        capability: ["client-only", "offline"],
        tag: ["image", "compress", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: ImageCompressorTool,
    },
    {
        id: "image-converter",
        slug: "image-converter",
        name: "JPG / PNG / WebP Converter",
        description: "Convert an image between JPEG, PNG and WebP.",
        category: "image",
        seo: {
            title: "JPG, PNG and WebP Converter",
            description: "Convert JPEG, PNG, and WebP images locally in your browser.",
            canonicalPath: "/tool/image-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["image", "converter", "jpg", "png", "webp"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: ImageConverterTool,
    },
    {
        id: "heic-converter",
        slug: "heic-converter",
        name: "HEIC → JPG / PNG Converter",
        description: "Turn a HEIC or HEIF photo into a JPEG or PNG image.",
        category: "image",
        seo: {
            title: "HEIC to JPG and PNG Converter",
            description: "Convert HEIC and HEIF images to JPEG or PNG locally in your browser.",
            canonicalPath: "/tool/heic-converter",
        },
        capability: ["client-only", "offline"],
        tag: ["image", "converter", "heic", "heif", "jpg", "png"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: HeicConverterTool,
    },
    {
        id: "json-formatter",
        slug: "json-formatter",
        name: "JSON Formatter / Validator",
        description: "Format, minify or validate strict JSON text.",
        category: "developer",
        seo: {
            title: "JSON Formatter and Validator",
            description: "Format, minify, and validate strict JSON locally in your browser without uploading your data.",
            canonicalPath: "/tool/json-formatter",
        },
        capability: ["client-only", "offline"],
        tag: ["json", "developer", "format", "validate", "minify", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: JsonFormatterTool,
    },
    {
        id: "word-character-counter",
        slug: "word-character-counter",
        name: "Word / Character Counter",
        description: "Count words, characters, characters without whitespace and lines in text.",
        category: "text",
        seo: {
            title: "Word and Character Counter",
            description: "Count words, Unicode characters, characters excluding whitespace, and lines locally in your browser.",
            canonicalPath: "/tool/word-character-counter",
        },
        capability: ["client-only", "offline"],
        tag: ["text", "word", "character", "counter", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: WordCharacterCounterTool,
    },
    {
        id: "qr-code-generator",
        slug: "qr-code-generator",
        name: "QR Code Generator",
        description: "Turn text or a URL into a downloadable QR code PNG.",
        category: "developer",
        seo: {
            title: "QR Code Generator",
            description: "Generate a QR code from text or a URL locally in your browser and download it as a PNG.",
            canonicalPath: "/tool/qr-code-generator",
        },
        capability: ["client-only", "offline"],
        tag: ["qr", "code", "generator", "url", "developer", "utility"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: QrCodeGeneratorTool,
    },
    {
        id: "password-generator",
        slug: "password-generator",
        name: "Password Generator",
        description: "Generate random passwords with selected character classes in your browser.",
        category: "developer",
        seo: {
            title: "Password Generator",
            description: "Create secure random passwords in your browser with length and character-set controls, without saving the generated value.",
            canonicalPath: "/tool/password-generator",
        },
        capability: ["client-only", "offline"],
        tag: ["password", "generate", "random", "security", "developer"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: PasswordGeneratorTool,
    },
    {
        id: "uuid-generator",
        slug: "uuid-generator",
        name: "UUID Generator",
        description: "Generate one or more random version 4 UUID identifiers.",
        category: "developer",
        seo: {
            title: "UUID Generator",
            description: "Generate random UUID v4 identifiers locally in your browser, individually or in batches of up to 100.",
            canonicalPath: "/tool/uuid-generator",
        },
        capability: ["client-only", "offline"],
        tag: ["uuid", "guid", "generate", "identifier", "developer"],
        statePolicy: { persist: "none", shareableQuery: false },
        Component: UuidGeneratorTool,
    },
    {
        id: "base64-encoder-decoder",
        slug: "base64-encoder-decoder",
        name: "Base64 Encoder / Decoder",
        description: "Encode and decode UTF-8 text as standard or URL-safe Base64.",
        category: "developer",
        seo: {
            title: "Base64 Encoder and Decoder",
            description: "Encode and decode UTF-8 text with strict Base64 and Base64URL formats locally in your browser.",
            canonicalPath: "/tool/base64-encoder-decoder",
        },
        capability: ["client-only", "offline"],
        tag: ["base64", "encode", "decode", "utf8", "developer"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: Base64Tool,
    },
    {
        id: "url-encoder-decoder",
        slug: "url-encoder-decoder",
        name: "URL Encoder / Decoder",
        description: "Percent-encode and decode text as a URL component or whole URI.",
        category: "developer",
        seo: {
            title: "URL Encoder and Decoder",
            description: "Percent-encode and decode URL components or complete URI text in your browser without opening the URL.",
            canonicalPath: "/tool/url-encoder-decoder",
        },
        capability: ["client-only", "offline"],
        tag: ["url", "encode", "decode", "percent", "developer"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: UrlCodecTool,
    },
    {
        id: "jwt-decoder",
        slug: "jwt-decoder",
        name: "JWT Decoder",
        description: "Inspect JWT header and payload JSON without verifying trust.",
        category: "developer",
        seo: {
            title: "JWT Decoder",
            description: "Decode a JWT header and payload locally for inspection without verifying the token signature or claims.",
            canonicalPath: "/tool/jwt-decoder",
        },
        capability: ["client-only", "offline"],
        tag: ["jwt", "token", "decode", "json", "developer"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: JwtDecoderTool,
    },
    {
        id: "regex-tester",
        slug: "regex-tester",
        name: "Regex Tester",
        description: "Test JavaScript regular expressions with bounded worker execution.",
        category: "developer",
        seo: {
            title: "Regex Tester",
            description: "Test JavaScript regular-expression matches in an isolated browser worker with a time limit and match details.",
            canonicalPath: "/tool/regex-tester",
        },
        capability: ["client-only", "offline"],
        tag: ["regex", "regular", "expression", "match", "developer"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: RegexTesterTool,
    },
    {
        id: "hash-generator",
        slug: "hash-generator",
        name: "Hash Generator",
        description: "Generate a SHA-256, SHA-384, or SHA-512 digest of text.",
        category: "developer",
        seo: {
            title: "Hash Generator",
            description: "Compute a SHA-256, SHA-384 or SHA-512 digest of UTF-8 text locally in your browser.",
            canonicalPath: "/tool/hash-generator",
        },
        capability: ["client-only", "offline"],
        tag: ["hash", "sha256", "sha384", "sha512", "digest", "developer"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: HashGeneratorTool,
    },
    {
        id: "text-diff",
        slug: "text-diff",
        name: "Text Diff",
        description: "Compare two texts line by line and inspect additions and deletions.",
        category: "text",
        seo: {
            title: "Text Diff Checker",
            description: "Compare two pasted texts locally with a deterministic line diff and clear added and removed line labels.",
            canonicalPath: "/tool/text-diff",
        },
        capability: ["client-only", "offline"],
        tag: ["text", "diff", "compare", "lines", "changes"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: TextDiffTool,
    },
    {
        id: "markdown-to-html",
        slug: "markdown-to-html",
        name: "Markdown / HTML Converter",
        description: "Convert Markdown to HTML or HTML to Markdown locally in your browser.",
        category: "text",
        seo: {
            title: "Markdown and HTML Converter",
            description: "Convert between CommonMark Markdown and HTML source locally in your browser, with bounded worker processing and no live preview.",
            canonicalPath: "/tool/markdown-to-html",
        },
        capability: ["client-only", "offline"],
        tag: ["markdown", "html", "convert", "commonmark", "text"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: MarkdownToHtmlTool,
    },
    {
        id: "timestamp-date-converter",
        slug: "timestamp-date-converter",
        name: "Timestamp / Date Converter",
        description: "Convert Unix seconds or milliseconds to dates and convert dates with explicit UTC offsets back to timestamps.",
        category: "time",
        seo: {
            title: "Unix Timestamp and Date Converter",
            description: "Convert Unix seconds or milliseconds to dates and convert dates with explicit UTC offsets back to timestamps.",
            canonicalPath: "/tool/timestamp-date-converter",
        },
        capability: ["client-only", "offline"],
        // Planner tags UTC and "time zone" in the registry's lowercase hyphenated tag form (search tokens are identical).
        tag: ["unix", "epoch", "timestamp", "seconds", "milliseconds", "date", "utc", "timezone", "time-zone"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: TimestampDateConverterTool,
    },
    {
        id: "age-calculator",
        slug: "age-calculator",
        name: "Age Calculator",
        description: "Calculate calendar age, elapsed days and the next birthday from a birth date and reference date.",
        category: "time",
        seo: {
            title: "Age Calculator by Birth Date",
            description: "Calculate calendar age, elapsed days and the next birthday from a birth date and reference date.",
            canonicalPath: "/tool/age-calculator",
        },
        capability: ["client-only", "offline"],
        // Planner tag "birth date" in the registry's lowercase hyphenated tag form (search tokens are identical).
        tag: ["age", "birthday", "birth-date", "calendar", "years", "months", "days", "weeks"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: AgeCalculatorTool,
    },
    {
        id: "percentage-calculator",
        slug: "percentage-calculator",
        name: "Percentage Calculator",
        description: "Calculate percentages, percentage change, increases, decreases and percentage differences.",
        category: "math",
        seo: {
            title: "Percentage Calculator",
            description: "Calculate percentages, percentage change, increases, decreases and percentage differences.",
            canonicalPath: "/tool/percentage-calculator",
        },
        capability: ["client-only", "offline"],
        tag: ["percentage", "percent", "discount", "increase", "decrease", "change", "difference", "ratio"],
        statePolicy: { persist: "none", shareableQuery: false },
        adsEligible: false,
        Component: PercentageCalculatorTool,
    },
];

export function getToolBySlug(slug: string) {
    return tool_definition_list.find(t => t.slug === slug);
}

export function getToolByCategory(category: string) {
    return tool_definition_list.filter(t => t.category === category);
}

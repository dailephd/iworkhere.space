export interface ToolCategoryChoice {
    /** Registered tool id (equal to its slug). category.test.ts proves it resolves to a tool of the same category. */
    toolId: string;
    when: string;
}

export interface ToolCategoryGuidance {
    task: string;
    choice: ToolCategoryChoice[];
    limitation: string;
}

export interface ToolCategoryDefinition {
    id: string;
    title: string;
    description: string;
    guidance: ToolCategoryGuidance;
}

/*
 * Single runtime owner of canonical category identity.
 * Order is the canonical category order; the registry decides which categories
 * are populated. Guidance is authored visitor-facing prose about the tools that
 * the registry currently holds for the category; it never owns tool identity.
 */
export const tool_category_definition_list = [
    {
        id: "document",
        title: "PDF Tools",
        description: "Merge, split, convert and compress PDF files in your browser.",
        guidance: {
            task: "Choose whether you want a single document, separate files or images of individual pages.",
            choice: [
                { toolId: "merge-pdf", when: "You have 2 to 10 PDFs to join in a chosen order." },
                { toolId: "split-pdf", when: "You need chosen pages of one PDF as separate PDFs." },
                { toolId: "images-to-pdf", when: "You have JPEG or PNG pictures to place one per page." },
                { toolId: "pdf-to-image", when: "You need selected pages as JPG or PNG images." },
                { toolId: "compress-pdf", when: "You want a smaller file without rasterizing or altering the pages." },
            ],
            limitation: "These are not full PDF editors: they do not edit page content, sign documents or convert Office files. Compress PDF is lossless structural compression, so some PDFs do not get smaller and then no download is offered. Encrypted PDFs are unsupported.",
        },
    },
    {
        id: "text",
        title: "Text Tools",
        description: "Create slugs, convert between text and HTML, count text, compare lines, or convert between Markdown and HTML.",
        guidance: {
            task: "Choose the format you need, or compare two versions of a document line by line.",
            choice: [
                { toolId: "slugify", when: "You need a lowercase, hyphenated, ASCII slug for a URL or file name." },
                { toolId: "html-text-extractor", when: "You need to extract readable text from HTML or generate escaped HTML from plain text." },
                { toolId: "word-character-counter", when: "You need word, character, non-whitespace character and line counts." },
                { toolId: "text-diff", when: "You have two passages and want to see which complete lines changed." },
                { toolId: "markdown-to-html", when: "You need to convert CommonMark Markdown to HTML source or convert HTML into Markdown." },
            ],
            limitation: "Text tools do not translate or summarize content. Text Diff compares lines within strict limits; Markdown and HTML conversion is bounded, does not provide a live preview, and cannot preserve every HTML formatting detail. Plain text cannot reconstruct original HTML formatting.",
        },
    },
    {
        id: "math",
        title: "Math Tools",
        description: "Evaluate arithmetic expressions and calculate percentages.",
        guidance: {
            task: "Choose a calculator for arithmetic or percentage calculations.",
            choice: [
                { toolId: "calculator", when: "Evaluate expressions with addition, subtraction, multiplication, division and parentheses." },
                { toolId: "percentage-calculator", when: "Find a percentage, compare two values or apply an increase or decrease." },
            ],
            limitation: "Calculator can show small rounding errors. Percentage Calculator uses exact decimals and rounds only for display. Neither tool solves symbolic equations or handles unlimited precision.",
        },
    },
    {
        id: "converter",
        title: "Converters",
        description: "Convert units of measure and estimate currency conversions using ECB reference rates.",
        guidance: {
            task: "Choose what you are measuring. For example, use Volume for gallons to liters or Fuel Economy for miles per gallon to liters per 100 kilometers. Currency Converter uses European Central Bank reference rates.",
            choice: [
                { toolId: "length-converter", when: "You have a distance or size in m, km, cm, mm, inches, feet, yards or miles." },
                { toolId: "weight-converter", when: "You have a mass in g, kg, lb or oz." },
                { toolId: "temperature-converter", when: "You have a temperature in Celsius, Fahrenheit or Kelvin." },
                { toolId: "volume-converter", when: "You have a volume in mL, L, m³, cm³, or US liquid or Imperial fluid ounces, pints, quarts or gallons." },
                { toolId: "area-converter", when: "You have an area in mm², cm², m², km², hectares, in², ft², yd², international acres or mi²." },
                { toolId: "speed-converter", when: "You have a speed in m/s, km/h, mph, ft/s or knots." },
                { toolId: "data-storage-converter", when: "You have a data storage amount in bits, bytes, decimal kB, MB, GB, TB or PB, or binary KiB, MiB, GiB, TiB or PiB." },
                { toolId: "pressure-converter", when: "You have an absolute pressure in Pa, kPa, MPa, bar, mbar, standard atmospheres, psi or Torr." },
                { toolId: "energy-converter", when: "You have a positive or negative amount of energy in J, kJ, MJ, Wh, kWh, thermochemical calories or kilocalories, or International Table BTU." },
                { toolId: "power-converter", when: "You have a positive or negative power in W, kW, MW, mechanical horsepower or metric horsepower." },
                { toolId: "fuel-economy-converter", when: "You have a positive fuel efficiency in US or Imperial miles per gallon or kilometres per litre, or a fuel consumption in litres per 100 kilometres." },
                { toolId: "angle-converter", when: "You have a positive, negative or multi-turn angle in degrees, radians, gradians, turns, arcminutes or arcseconds." },
                { toolId: "currency-converter", when: "You need an informational estimate using available ECB reference rates." },
            ],
            limitation: "Check the unit labels carefully. US and Imperial gallons differ, and data storage units measure size, not transfer speed. Length and weight results use up to six decimal places. Other unit converters use exact fractions where possible and round repeating decimals to 18 significant digits. Conversions involving radians are approximate except at zero. Fuel economy uses a reciprocal conversion between distance per volume and volume per distance. Currency estimates are for information only.",
        },
    },
    {
        id: "time",
        title: "Time Tools",
        description: "Add or subtract durations, convert Unix timestamps and dates, and calculate calendar age.",
        guidance: {
            task: "Choose a tool for durations, timestamps and dates, or age and birthdays.",
            choice: [
                { toolId: "time-arithmetic", when: "Add or subtract durations in HH:MM." },
                { toolId: "timestamp-date-converter", when: "Convert Unix seconds or milliseconds and calendar dates with an explicit UTC offset." },
                { toolId: "age-calculator", when: "Calculate calendar age and the next birthday on a chosen reference date." },
            ],
            limitation: "Time Arithmetic handles durations only. Choose seconds or milliseconds for timestamps. For dates, enter a UTC offset. Named time zones and leap seconds are unsupported. Age uses Gregorian calendar dates and the stated leap-day convention.",
        },
    },
    {
        id: "image",
        title: "Image Tools",
        description: "Resize, compress and convert images, inspect JPEG metadata, recognize text or remove a background in your browser.",
        guidance: {
            task: "Choose an image tool based on what you need to change. For printed English text, use optical character recognition (OCR).",
            choice: [
                { toolId: "image-resizer", when: "You need to resize, crop or pad an image, or export several sizes from the same source." },
                { toolId: "image-compressor", when: "You want to try a smaller file, set a byte target, compare formats or compress a batch." },
                { toolId: "image-converter", when: "You need to switch formats, trace an SVG or create an ICO." },
                { toolId: "heic-converter", when: "You need JPEG or PNG copies of supported HEIC or HEIF photos, or WebP copies in batch mode." },
                { toolId: "exif-viewer-remover", when: "You want to inspect supported JPEG metadata or remove it before sharing." },
                { toolId: "image-to-text", when: "You want editable printed English text from a JPEG, PNG or WebP image." },
                { toolId: "background-remover", when: "You want a transparent PNG cutout, brush refinement or shared framing for a batch." },
            ],
            limitation: "Enlarging an image does not recover detail the source never contained, and neither compression nor conversion always produces a smaller file. JPEG cannot keep transparency and lossy formats can shift colors. Check the tool's limits for the chosen format and operation before processing. Text recognition is for printed English in images and does not handle handwriting, PDFs or translation. Background separation can miss thin strands or low-contrast edges.",
        },
    },
    {
        id: "media",
        title: "Media",
        description: "Extract audio from a supported MP4 and save it as an MP3.",
        guidance: {
            task: "Create an MP3 from the first audio track of an MP4 containing supported AAC audio.",
            choice: [
                { toolId: "mp4-to-mp3", when: "You want the first AAC audio track as a standalone MP3." },
            ],
            limitation: "The converter handles one supported MP4 at a time and uses the first audio track. The output is 44.1 kHz MP3 at 192 kb/s.",
        },
    },
    {
        id: "developer",
        title: "Developer Tools",
        description: "Format JSON, generate identifiers, encode text, inspect tokens, test patterns, and hash data.",
        guidance: {
            task: "Work with developer data and text: format JSON, generate QR codes, passwords and UUIDs, encode or decode Base64 and URLs, inspect JWT fields, test regular expressions, and compute text hashes.",
            choice: [
                { toolId: "json-formatter", when: "You have JSON text to pretty-print, minify or check for syntax errors." },
                { toolId: "qr-code-generator", when: "You need a downloadable QR code for a piece of text or a URL." },
                { toolId: "password-generator", when: "You need a random password with chosen length and character classes." },
                { toolId: "uuid-generator", when: "You need one or more random version 4 UUIDs." },
                { toolId: "base64-encoder-decoder", when: "You need strict standard or URL-safe Base64 encoding or decoding for UTF-8 text." },
                { toolId: "url-encoder-decoder", when: "You need percent encoding or decoding for a URL component or a complete URI." },
                { toolId: "jwt-decoder", when: "You want to inspect JWT header and payload data without verifying it." },
                { toolId: "regex-tester", when: "You want to see which parts of a text match a JavaScript regular expression." },
                { toolId: "hash-generator", when: "You need a SHA-256, SHA-384 or SHA-512 digest of UTF-8 text." },
            ],
            limitation: "These tools do not run, debug or compile code. JWT decoding does not verify the token or its claims; text hashes are not password-storage protection. Regex processing, text size and generation counts are bounded.",
        },
    },
] as const satisfies readonly ToolCategoryDefinition[];

export type ToolCategory = (typeof tool_category_definition_list)[number]["id"];

export function isToolCategory(value: string): value is ToolCategory {
    return tool_category_definition_list.some((definition) => definition.id === value);
}

export function getToolCategoryDefinition(category: ToolCategory): ToolCategoryDefinition {
    const definition = tool_category_definition_list.find((one) => one.id === category);
    if (!definition) {
        throw new Error(`Unknown tool category: ${category}`);
    }
    return definition;
}

/** The visitor-facing category label is always the canonical definition title. */
export function getToolCategoryLabel(category: ToolCategory): string {
    return getToolCategoryDefinition(category).title;
}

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
            task: "Join, split, convert and shrink PDF files: merge several PDFs into one, split chosen pages into separate PDFs, combine JPEG and PNG images into a PDF, export selected pages as JPG or PNG images, or rewrite a PDF's structure to try to reduce its size.",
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
            task: "Prepare text: make a URL slug, extract readable text from HTML or generate HTML from plain text, count words and characters, compare lines, or convert between Markdown and HTML source.",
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
                { toolId: "percentage-calculator", when: "Calculate a percentage, change, adjustment or difference using explicit inputs." },
            ],
            limitation: "The general Calculator uses JavaScript numbers; Percentage Calculator uses bounded exact decimal arithmetic with rounded display when needed. These tools are not general symbolic or arbitrary-precision calculators.",
        },
    },
    {
        id: "converter",
        title: "Converters",
        description: "Convert units of measure and estimate currency conversions using ECB reference rates.",
        guidance: {
            task: "Convert a measurement between units of the same kind: a length such as miles to kilometers, a weight such as pounds to kilograms, a temperature such as Celsius to Fahrenheit, a volume such as litres to US liquid gallons, an area such as square metres to square feet, a speed such as kilometres per hour to miles per hour, a data storage amount such as gigabytes to gibibytes, a pressure such as psi to kilopascals, an energy amount such as kilowatt-hours to megajoules, a power such as mechanical horsepower to kilowatts, a fuel economy figure such as US miles per gallon to litres per 100 kilometres, or an angle such as degrees to radians. Use the Currency Converter for informational estimates from ECB reference rates.",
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
            limitation: "Only length, weight, temperature, volume, area, speed, data storage, pressure, energy, power, fuel economy and angles are covered alongside ECB reference-rate estimates. Currency estimates are for information only. There are no dry or cup measures, no US survey units, no Mach numbers or pace, no data transfer rates or transfer times, no gauge pressure or millimetres of mercury, no electrical or boiler horsepower, no conversion between power and energy, no trip fuel quantity, fuel cost or emissions calculations, and no electricity cost or food energy calculations; angles are not entered as degrees-minutes-seconds or pi, wrapped to one revolution or used for trigonometry. Length and weight results are rounded to at most six decimal places using ordinary numbers. Temperature, volume, area, speed, data storage, pressure, energy, power and fuel economy conversions, and angle conversions that do not cross between radians and other units, use exact rational arithmetic: a result is shown exactly when its decimal expansion ends and is otherwise rounded to 18 significant digits; a result too long to display is reported as out of range instead. Fuel economy converts distance per volume and volume per distance reciprocally, not by one scale factor. Conversions between radians and other angle units involve pi, which is irrational, so they are approximate results rounded to 18 significant digits, although a zero angle converts to exactly zero. No result establishes the accuracy of a measurement.",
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
            limitation: "Time Arithmetic handles durations only. Timestamp conversion requires explicit units and offsets; named-zone wall-clock input and leap seconds are unsupported. Age uses Gregorian calendar dates and the stated leap-day convention.",
        },
    },
    {
        id: "image",
        title: "Image Tools",
        description: "Resize, compress and convert images, inspect JPEG metadata, recognize text or remove a background in your browser.",
        guidance: {
            task: "Prepare a picture for sharing or upload: set its pixel dimensions, reduce its file size, switch its format, or turn a HEIC photo into a more widely supported format. Inspect JPEG metadata, recognize printed English with OCR or separate a foreground from its background.",
            choice: [
                { toolId: "image-resizer", when: "You need specific pixel dimensions; the file format stays the same." },
                { toolId: "image-compressor", when: "You want a smaller JPEG, PNG or WebP file." },
                { toolId: "image-converter", when: "You need to switch between JPEG, PNG and WebP." },
                { toolId: "heic-converter", when: "You have a HEIC or HEIF photo and need a JPEG or PNG." },
                { toolId: "exif-viewer-remover", when: "You want to inspect supported JPEG metadata or remove it before sharing." },
                { toolId: "image-to-text", when: "You want editable printed English text from a JPEG, PNG or WebP image." },
                { toolId: "background-remover", when: "You want to isolate a foreground subject and save it as a transparent PNG." },
            ],
            limitation: "Enlarging an image does not recover detail the source never contained, and neither compression nor conversion always produces a smaller file. JPEG cannot keep transparency and lossy formats can shift colors. Resize, Compress, Convert and HEIC tools accept up to 25 MiB and 30 megapixels per image, and HEIC is converted one image at a time. Text recognition is for printed English in images and does not handle handwriting, PDFs or translation. Background separation can miss thin strands or low-contrast edges.",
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
                { toolId: "uuid-generator", when: "You need one or several random version 4 UUID identifiers." },
                { toolId: "base64-encoder-decoder", when: "You need strict standard or URL-safe Base64 encoding or decoding for UTF-8 text." },
                { toolId: "url-encoder-decoder", when: "You need percent encoding or decoding for a URL component or a complete URI." },
                { toolId: "jwt-decoder", when: "You want to inspect JWT header and payload data without verifying it." },
                { toolId: "regex-tester", when: "You want to test JavaScript regular-expression matches in a bounded worker." },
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

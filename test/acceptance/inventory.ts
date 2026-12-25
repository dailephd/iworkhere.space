/*
 * v0.6.1 M6 (DEF-16): the independent, hand-written acceptance inventory. It states what the product must
 * contain; nothing here is derived from the registries, sitemap or configuration it is used to judge.
 * script/acceptanceInventory.test.ts compares it with every production owner, and browser specifications
 * import it. Change it only when an approved requirement changes.
 * This is test data, not a product catalog: src/module/tool/registry.ts remains the production identity owner.
 */

/** The 64 canonical public routes, in the sitemap, each with its browser title. */
export const PUBLIC_PAGE_TITLE: Readonly<Record<string, string>> = {
    "/": "Browser Tools for PDFs, Images and Text - iworkhere",
    "/discover": "All Tools - iworkhere",
    "/about": "About - iworkhere",
    "/contact": "Contact Us - iworkhere",
    "/privacy": "Privacy Policy - iworkhere",
    "/category/document": "PDF Tools - iworkhere",
    "/category/image": "Image Tools - iworkhere",
    "/category/text": "Text Tools - iworkhere",
    "/category/math": "Math Tools - iworkhere",
    "/category/converter": "Converters - iworkhere",
    "/category/time": "Time Tools - iworkhere",
    "/category/media": "Media - iworkhere",
    "/category/developer": "Developer Tools - iworkhere",
    "/tool/merge-pdf": "Merge PDF Files Online - iworkhere",
    "/tool/split-pdf": "Split PDF Pages Online - iworkhere",
    "/tool/images-to-pdf": "Images to PDF Converter - iworkhere",
    "/tool/pdf-to-image": "PDF to JPG and PNG Converter - iworkhere",
    "/tool/compress-pdf": "Compress PDF Files Online - iworkhere",
    "/tool/slugify": "Slug Generator - iworkhere",
    "/tool/calculator": "Online Calculator - iworkhere",
    "/tool/length-converter": "Length Converter - iworkhere",
    "/tool/html-text-extractor": "Text and HTML Converter - iworkhere",
    "/tool/weight-converter": "Weight Converter - iworkhere",
    "/tool/time-arithmetic": "Add and Subtract Time - iworkhere",
    "/tool/image-resizer": "Image Resizer - iworkhere",
    "/tool/image-compressor": "Image Compressor - iworkhere",
    "/tool/image-converter": "JPG, PNG and WebP Converter - iworkhere",
    "/tool/heic-converter": "HEIC to JPG and PNG Converter - iworkhere",
    "/tool/json-formatter": "JSON Formatter and Validator - iworkhere",
    "/tool/word-character-counter": "Word and Character Counter - iworkhere",
    "/tool/qr-code-generator": "QR Code Generator - iworkhere",
    "/tool/password-generator": "Password Generator - iworkhere",
    "/tool/uuid-generator": "UUID Generator - iworkhere",
    "/tool/base64-encoder-decoder": "Base64 Encoder and Decoder - iworkhere",
    "/tool/url-encoder-decoder": "URL Encoder and Decoder - iworkhere",
    "/tool/jwt-decoder": "JWT Decoder - iworkhere",
    "/tool/regex-tester": "Regex Tester - iworkhere",
    "/tool/hash-generator": "Hash Generator - iworkhere",
    "/tool/text-diff": "Text Diff Checker - iworkhere",
    "/tool/markdown-to-html": "Markdown and HTML Converter - iworkhere",
    "/tool/timestamp-date-converter": "Unix Timestamp and Date Converter - iworkhere",
    "/tool/age-calculator": "Age Calculator by Birth Date - iworkhere",
    "/tool/percentage-calculator": "Percentage Calculator - iworkhere",
    "/tool/temperature-converter": "Temperature Converter - iworkhere",
    "/tool/volume-converter": "Volume Converter - iworkhere",
    "/tool/area-converter": "Area Converter - iworkhere",
    "/tool/speed-converter": "Speed Converter - iworkhere",
    "/tool/data-storage-converter": "Data Storage Converter - iworkhere",
    "/tool/pressure-converter": "Pressure Converter - iworkhere",
    "/tool/energy-converter": "Energy Converter - iworkhere",
    "/tool/power-converter": "Power Converter - iworkhere",
    "/tool/fuel-economy-converter": "Fuel Economy Converter - iworkhere",
    "/tool/angle-converter": "Angle Converter - iworkhere",
    "/tool/exif-viewer-remover": "EXIF Viewer / Remover - iworkhere",
    "/tool/image-to-text": "Image to Text (OCR) - iworkhere",
    "/tool/background-remover": "Image Background Remover - iworkhere",
    "/tool/mp4-to-mp3": "MP4 to MP3 Converter - iworkhere",
    "/tool/currency-converter": "Currency Converter - iworkhere",
    "/workflows": "Workflows - iworkhere",
    "/workflows/prepare-image-for-upload": "Prepare an Image for Upload - iworkhere",
    "/workflows/heic-photos-to-pdf": "HEIC Photos to PDF - iworkhere",
    "/workflows/assemble-pdf-packet": "Assemble a PDF Packet - iworkhere",
    "/workflows/pdf-pages-for-slides": "PDF Pages for Slides - iworkhere",
    "/guide": "Find the Right Tool or Workflow - iworkhere",
};

export const PUBLIC_PATH: readonly string[] = Object.keys(PUBLIC_PAGE_TITLE);

const slugUnder = (prefix: string) => PUBLIC_PATH.filter(path => path.startsWith(prefix)).map(path => path.slice(prefix.length));

/** Forty-five utilities. */
export const TOOL_SLUG: readonly string[] = slugUnder("/tool/");
/** Eight categories. */
export const CATEGORY_ID: readonly string[] = slugUnder("/category/");
/** Four operational workflows. */
export const WORKFLOW_SLUG: readonly string[] = slugUnder("/workflows/");

export const EXPECTED_COUNT = { publicPath: 64, tool: 45, category: 8, workflow: 4, adIneligibleTool: 27, appearance: 13 } as const;

/** Utilities that process sensitive input and must never render advertising. */
export const AD_INELIGIBLE_TOOL_SLUG: readonly string[] = [
    "html-text-extractor", "password-generator", "base64-encoder-decoder", "url-encoder-decoder", "jwt-decoder", "regex-tester",
    "hash-generator", "text-diff", "markdown-to-html", "timestamp-date-converter", "age-calculator", "percentage-calculator",
    "temperature-converter", "volume-converter", "area-converter", "speed-converter", "data-storage-converter",
    "pressure-converter",
    "energy-converter",
    "power-converter",
    "fuel-economy-converter",
    "angle-converter",
    "exif-viewer-remover", "image-to-text", "background-remover", "mp4-to-mp3", "currency-converter",
];

/** Permanent redirects that must keep working; none of their sources is listed in the sitemap. */
export const LEGACY_REDIRECT: Readonly<Record<string, string>> = {
    "/category/everyday": "/category/converter",
    "/guide/prepare-image-for-upload": "/workflows/prepare-image-for-upload",
    "/guide/heic-photos-to-pdf": "/workflows/heic-photos-to-pdf",
    "/guide/assemble-pdf-packet": "/workflows/assemble-pdf-packet",
    "/guide/pdf-pages-for-slides": "/workflows/pdf-pages-for-slides",
};

/** One representative of each missing-resource family: HTTP 404 with unambiguous noindex and nofollow. */
export const INVALID_ROUTE_FAMILY: readonly string[] = ["/no-such-page", "/tool/xyz", "/category/xyz", "/guide/xyz", "/workflows/xyz"];

/** The Guide finder's first question: its eight branches, in order. */
export const GUIDE_ROOT_CHOICE: readonly string[] = ["image", "pdf", "text", "converter", "media", "developer", "math", "time"];

/** Utilities that publish a reproducible file-value example. */
export const VALUE_EXAMPLE_TOOL_SLUG: readonly string[] = [
    "compress-pdf", "pdf-to-image", "images-to-pdf", "image-resizer", "image-converter", "merge-pdf", "split-pdf", "image-compressor", "heic-converter",
];

/** Thirteen resolved appearances: six palettes in light and dark, plus fixed-dark One Dark. */
export const RESOLVED_APPEARANCE: readonly string[] = [
    ...["mineral", "oxblood", "signal", "cobalt", "amber", "original"].flatMap(palette => [`${palette}-light`, `${palette}-dark`]),
    "onedark-dark",
];

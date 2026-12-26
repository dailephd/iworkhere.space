import type { ToolId } from "@/module/tool/type";
import type { WorkflowSlug } from "@/module/workflow/type";

/* Authored decision graph for the Guide finder. It stores only references (ToolId, WorkflowSlug), questions, choice labels and rationales.
   Names, canonical paths and availability are resolved from the tool and workflow registries by the caller. */

export type GuideTarget =
    | { kind: "tool"; toolId: ToolId }
    | { kind: "workflow"; workflowSlug: WorkflowSlug };

export interface GuideChoice {
    id: string;
    label: string;
    nextNodeId: string;
}

export type GuideNode =
    | { id: string; kind: "question"; prompt: string; choice: readonly GuideChoice[] }
    | { id: string; kind: "recommendation"; target: GuideTarget; rationale: string };

export const GUIDE_ROOT_NODE_ID = "start" as const;

function choice(id: string, label: string, nextNodeId: string): GuideChoice {
    return { id, label, nextNodeId };
}

function question(id: string, prompt: string, choiceList: readonly GuideChoice[]): GuideNode {
    return { id, kind: "question", prompt, choice: choiceList };
}

function toolRecommendation(toolId: ToolId, rationale: string): GuideNode {
    return { id: `recommend-tool-${toolId}`, kind: "recommendation", target: { kind: "tool", toolId }, rationale };
}

function workflowRecommendation(workflowSlug: WorkflowSlug, rationale: string): GuideNode {
    return { id: `recommend-workflow-${workflowSlug}`, kind: "recommendation", target: { kind: "workflow", workflowSlug }, rationale };
}

function freezeNode(node: GuideNode): GuideNode {
    if (node.kind === "question") {
        node.choice.forEach(one => Object.freeze(one));
        Object.freeze(node.choice);
    } else {
        Object.freeze(node.target);
    }
    return Object.freeze(node);
}

const guide_node_list: readonly GuideNode[] = Object.freeze([
    question(GUIDE_ROOT_NODE_ID, "What do you need to do?", [
        choice("image", "Image", "image-task"),
        choice("pdf", "PDF", "pdf-task"),
        choice("text", "Text", "text-task"),
        choice("converter", "Converters", "converter-task"),
        choice("media", "Media", "recommend-tool-mp4-to-mp3"),
        choice("developer", "Developer", "developer-task"),
        choice("math", "Math", "math-task"),
        choice("time", "Time", "time-task"),
    ]),
    question("image-task", "What do you want to do with an image?", [
        choice("change-format", "Change format, trace an SVG or make an icon", "recommend-tool-image-converter"),
        choice("change-dimensions", "Resize, crop, pad or make size variants", "recommend-tool-image-resizer"),
        choice("reduce-bytes", "Reduce file size, try a byte target or compress a batch", "recommend-tool-image-compressor"),
        choice("convert-heic", "Convert HEIC or HEIF photos", "recommend-tool-heic-converter"),
        choice("meet-upload-rules", "Meet format, dimensions and maximum-byte rules", "recommend-workflow-prepare-image-for-upload"),
        choice("heic-photos-pdf", "Combine HEIC photos into one PDF", "recommend-workflow-heic-photos-to-pdf"),
        choice("jpeg-metadata", "Inspect or remove JPEG metadata", "recommend-tool-exif-viewer-remover"),
        choice("recognize-text", "Extract printed English text", "recommend-tool-image-to-text"),
        choice("remove-background", "Remove backgrounds or refine a cutout", "recommend-tool-background-remover"),
    ]),
    question("pdf-task", "What do you want to do with a PDF?", [
        choice("join-whole-pdfs", "Join entire PDF documents", "recommend-tool-merge-pdf"),
        choice("extract-pages", "Extract selected pages into separate PDFs", "recommend-tool-split-pdf"),
        choice("export-page-images", "Turn PDF pages into JPG or PNG images", "recommend-tool-pdf-to-image"),
        choice("images-into-pdf", "Make a PDF from JPEG or PNG images", "recommend-tool-images-to-pdf"),
        choice("shrink-pdf", "Try lossless PDF size reduction", "recommend-tool-compress-pdf"),
        choice("assemble-pages", "Assemble selected PDF pages and images in a chosen order", "recommend-workflow-assemble-pdf-packet"),
        choice("slides", "Prepare PDF pages as images for slides", "recommend-workflow-pdf-pages-for-slides"),
    ]),
    question("text-task", "What text task do you need?", [
        choice("url-slug", "Make URL-safe text", "recommend-tool-slugify"),
        choice("html-text", "Convert between plain text and HTML", "recommend-tool-html-text-extractor"),
        choice("count-text", "Count words and characters", "recommend-tool-word-character-counter"),
        choice("diff", "Compare two texts", "recommend-tool-text-diff"),
        choice("markdown", "Convert between Markdown and HTML", "recommend-tool-markdown-to-html"),
    ]),
    question("converter-task", "What do you want to convert?", [
        choice("length", "Length or distance", "recommend-tool-length-converter"),
        choice("weight", "Weight or mass", "recommend-tool-weight-converter"),
        choice("temperature", "Temperature", "recommend-tool-temperature-converter"),
        choice("volume", "Volume or liquid capacity", "recommend-tool-volume-converter"),
        choice("area", "Area", "recommend-tool-area-converter"),
        choice("speed", "Speed", "recommend-tool-speed-converter"),
        choice("data-storage", "Data storage", "recommend-tool-data-storage-converter"),
        choice("pressure", "Pressure", "recommend-tool-pressure-converter"),
        choice("energy", "Energy", "recommend-tool-energy-converter"),
        choice("power", "Power", "recommend-tool-power-converter"),
        choice("fuel-economy", "Fuel economy or consumption", "recommend-tool-fuel-economy-converter"),
        choice("angle", "Angle", "recommend-tool-angle-converter"),
        choice("currency", "Currency using reference rates", "recommend-tool-currency-converter"),
    ]),
    question("developer-task", "Which developer task?", [
        choice("json", "Format or validate JSON", "recommend-tool-json-formatter"),
        choice("qr", "Generate a QR code", "recommend-tool-qr-code-generator"),
        choice("password", "Generate a password", "recommend-tool-password-generator"),
        choice("uuid", "Generate UUID identifiers", "recommend-tool-uuid-generator"),
        choice("base64", "Encode or decode Base64", "recommend-tool-base64-encoder-decoder"),
        choice("url-codec", "Encode or decode URL text", "recommend-tool-url-encoder-decoder"),
        choice("jwt", "Inspect a JWT", "recommend-tool-jwt-decoder"),
        choice("regex", "Test a regular expression", "recommend-tool-regex-tester"),
        choice("hash", "Compute a text hash", "recommend-tool-hash-generator"),
    ]),
    question("time-task", "What time or date task do you need?", [
        choice("duration", "Add or subtract durations", "recommend-tool-time-arithmetic"),
        choice("timestamp", "Convert Unix timestamps and dates", "recommend-tool-timestamp-date-converter"),
        choice("age", "Calculate an age or birthday", "recommend-tool-age-calculator"),
    ]),
    question("math-task", "Which calculation do you need?", [
        choice("arithmetic", "Evaluate an arithmetic expression", "recommend-tool-calculator"),
        choice("percentage", "Calculate percentages", "recommend-tool-percentage-calculator"),
    ]),
    toolRecommendation("image-converter", "Converts between JPEG, PNG and WebP and offers source-dependent SVG, ICO, BMP and AVIF conversions."),
    toolRecommendation("image-resizer", "Resizes, crops or pads an image and can export several sizes from the same source."),
    toolRecommendation("image-compressor", "Adjusts quality, tries a byte target, compares formats or compresses a batch without guaranteeing a specific file size."),
    toolRecommendation("heic-converter", "Converts supported HEIC or HEIF photos to JPEG or PNG and offers WebP in batch mode."),
    toolRecommendation("exif-viewer-remover", "Shows supported JPEG metadata and creates a copy with removable metadata stripped."),
    toolRecommendation("image-to-text", "Recognizes printed English text in JPEG, PNG and WebP images."),
    toolRecommendation("background-remover", "Creates transparent PNGs with options to refine a mask or frame a batch of cutouts."),
    toolRecommendation("mp4-to-mp3", "Extracts the first AAC audio track of a supported MP4 as MP3."),
    toolRecommendation("currency-converter", "Estimates conversions using available ECB reference rates for information only."),
    workflowRecommendation("prepare-image-for-upload", "Checks the format, the maximum dimensions and the byte cap you set, and reports honestly which requirement is still unmet."),
    workflowRecommendation("heic-photos-to-pdf", "Processes your selected HEIC photos in the order you choose and builds them into one PDF."),
    toolRecommendation("merge-pdf", "Joins entire PDF documents into one PDF in the order you choose."),
    toolRecommendation("split-pdf", "Writes the page groups you choose as separate PDF outputs."),
    toolRecommendation("pdf-to-image", "Turns the selected PDF pages into JPEG or PNG images, within the supported resolution limits."),
    toolRecommendation("images-to-pdf", "Turns JPEG or PNG images into the pages of one PDF."),
    toolRecommendation("compress-pdf", "Applies structural lossless optimization, which may not make a given file smaller."),
    workflowRecommendation("assemble-pdf-packet", "Interleaves the PDF pages and images you choose into one ordered PDF and checks the result."),
    workflowRecommendation("pdf-pages-for-slides", "Renders chosen PDF pages as one or more verified slide-ready images, within the supported format, resolution and optional size limits."),
    toolRecommendation("slugify", "Produces lowercase, hyphenated ASCII slugs; transliteration of non-Latin text is not guaranteed."),
    toolRecommendation("html-text-extractor", "Extracts readable text from HTML or converts plain text into escaped HTML source, with configurable options and local file handling."),
    toolRecommendation("word-character-counter", "Counts words, characters and lines in your text without interpreting the document."),
    toolRecommendation("length-converter", "Compare distances or dimensions in metric units, inches, feet, yards or miles."),
    toolRecommendation("weight-converter", "Convert grams and kilograms to pounds and ounces, or the other way round."),
    toolRecommendation("temperature-converter", "Converts temperature readings between Celsius, Fahrenheit and Kelvin, not temperature differences."),
    toolRecommendation("volume-converter", "Converts metric volumes and US liquid or Imperial measures, which differ in size, using exact defining factors; dry and cup measures are not included."),
    toolRecommendation("area-converter", "Converts metric and customary areas, including hectares and international acres, using exact defining factors; US survey units are not included."),
    toolRecommendation("speed-converter", "Converts speeds between metres per second, kilometres per hour, miles per hour, feet per second and knots using exact defining factors; Mach numbers, pace and fuel economy are not included."),
    toolRecommendation("data-storage-converter", "Converts bits, bytes and decimal (kB, MB, GB) or binary (KiB, MiB, GiB) storage units exactly, keeping 1000-based and 1024-based prefixes distinct; transfer rates and times are not included."),
    toolRecommendation("pressure-converter", "Converts absolute pressures between pascals, kilopascals, megapascals, bar, millibar, standard atmospheres, psi and Torr using exact defining factors; gauge pressure, millimetres of mercury and altitude or weather corrections are not included."),
    toolRecommendation("energy-converter", "Converts positive or negative energy amounts between joules, kilojoules, megajoules, watt-hours, kilowatt-hours, thermochemical calories and International Table BTU using exact defining factors; power, electricity cost, duration and nutrition calculations are not included."),
    toolRecommendation("power-converter", "Converts positive or negative power between watts, kilowatts, megawatts, mechanical horsepower and metric horsepower using exact defining factors, keeping the two horsepower units distinct; energy, duration, torque, efficiency and electricity cost calculations are not included."),
    toolRecommendation("fuel-economy-converter", "Use Fuel Economy Converter to compare US or Imperial miles per gallon, kilometres per litre and litres per 100 kilometres."),
    toolRecommendation("angle-converter", "Use Angle Converter to convert signed angles between degrees, radians, gradians, turns, arcminutes and arcseconds without normalizing multiple revolutions."),
    toolRecommendation("json-formatter", "Formats, minifies and validates strict JSON and never executes any of it."),
    toolRecommendation("qr-code-generator", "Encodes the text or URL you enter as a QR code and does not verify where it leads."),
    toolRecommendation("calculator", "Add, subtract, multiply or divide, using parentheses to group parts of a calculation."),
    toolRecommendation("percentage-calculator", "Find a percentage, apply a discount or compare the change between two amounts."),
    toolRecommendation("time-arithmetic", "Adds and subtracts HH:MM durations; it does not handle time zones or dates."),
    toolRecommendation("timestamp-date-converter", "Converts Unix timestamps and explicitly offset dates, with UTC and browser-local output."),
    toolRecommendation("age-calculator", "Calculates Gregorian calendar age, completed periods and the next birthday from two dates."),
    toolRecommendation("password-generator", "Creates a random password from selected character classes without saving it."),
    toolRecommendation("uuid-generator", "Generates random version 4 UUID identifiers in one action."),
    toolRecommendation("base64-encoder-decoder", "Encodes and decodes strict UTF-8 Base64 text, which is not encryption."),
    toolRecommendation("url-encoder-decoder", "Percent-encodes or decodes URL text without opening the destination."),
    toolRecommendation("jwt-decoder", "Displays a token header and payload without checking trust or claims."),
    toolRecommendation("regex-tester", "Check which parts of a sample match your JavaScript regular expression."),
    toolRecommendation("hash-generator", "Computes a SHA digest of text without encrypting or protecting passwords."),
    toolRecommendation("text-diff", "Compares whole lines and labels additions and deletions."),
    toolRecommendation("markdown-to-html", "Converts CommonMark Markdown to HTML source or HTML structure to Markdown without rendering a live preview."),
].map(freezeNode));

export function getAllGuideNode(): readonly GuideNode[] {
    return guide_node_list;
}

export function getGuideNode(nodeId: string): GuideNode | undefined {
    return guide_node_list.find(node => node.id === nodeId);
}

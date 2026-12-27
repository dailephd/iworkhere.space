import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ToolPageTemplate } from "@/component/tool/ToolPageTemplate";
import { getToolGuide, type ToolGuide } from "./guide";
import { getAllTool, getToolBreadcrumb, getToolByIdList } from "./metadata";
import { getImageCapability, type ExtendedFormat } from "./image/imageFormatCapabilities";
import { HEIC_OUTPUT, isHeicPhotoOptions } from "./image/heicConverter";

const INTEGRATED_GUIDE: Record<string, { instruction: string[]; heading: string[]; related: string[] }> = {
    "password-generator": {
        instruction: [
            "Choose a password length from 8 to 128 and at least one character class.",
            "Select Generate password; the result is initially masked.",
            "Use Show to inspect it or Copy password to copy the current result.",
            "Select Reset to discard the result from this tool's interface.",
        ],
        heading: ["Secure generation", "Privacy and limits"],
        related: ["uuid-generator", "hash-generator"],
    },
    "uuid-generator": {
        instruction: [
            "Choose how many UUID identifiers to make, from 1 to 100.",
            "Select Generate UUIDs.",
            "Read the version 4 identifiers and select Copy all when needed.",
        ],
        heading: ["Version and format", "Local operation"],
        related: ["password-generator", "hash-generator"],
    },
    "base64-encoder-decoder": {
        instruction: [
            "Paste UTF-8 text to encode or Base64 text to decode.",
            "Choose Standard or URL-safe Base64.",
            "Select Encode or Decode and review the result or validation error.",
            "Select Copy result to copy a successful output.",
        ],
        heading: ["Two strict formats", "Encoding is not secrecy"],
        related: ["url-encoder-decoder", "jwt-decoder"],
    },
    "url-encoder-decoder": {
        instruction: [
            "Paste text in the input area.",
            "Choose Component for a URL part or Whole URI to preserve URI separators.",
            "Select Encode or Decode.",
            "Read or copy the text result without navigating to any destination.",
        ],
        heading: ["Percent encoding", "Invalid input"],
        related: ["base64-encoder-decoder", "slugify"],
    },
    "jwt-decoder": {
        instruction: [
            "Paste a compact three-segment JWT without a Bearer prefix.",
            "Select Decode token.",
            "Read the decoded JSON header and payload and the unverified status.",
            "Select Reset to clear the input and decoded fields.",
        ],
        heading: ["Decoding is not verification", "Supported format and privacy"],
        related: ["base64-encoder-decoder", "json-formatter"],
    },
    "regex-tester": {
        instruction: [
            "Enter a JavaScript regular-expression pattern and choose supported flags.",
            "Paste the text to test and select Run test.",
            "Check where each match starts and which groups it captures.",
            "Changing the pattern or text cancels the current test. Select Run test again to see the new matches.",
        ],
        heading: ["JavaScript semantics", "Safety limits"],
        related: ["text-diff", "json-formatter"],
    },
    "hash-generator": {
        instruction: [
            "Paste text into the input field.",
            "Select SHA-256, SHA-384 or SHA-512.",
            "Select Generate hash and wait for the result.",
            "Read or copy the lowercase hexadecimal digest.",
        ],
        heading: ["Cryptographic digests", "Not encryption or password storage"],
        related: ["password-generator", "uuid-generator"],
    },
    "text-diff": {
        instruction: [
            "Paste the original passage and the revised passage into the two inputs.",
            "Select Compare lines.",
            "Review unchanged, removed and added lines with line numbers.",
            "Select Reset to clear both passages and the comparison.",
        ],
        heading: ["Line comparison", "Text limits and change labels"],
        related: ["word-character-counter", "regex-tester"],
    },
    "markdown-to-html": {
        instruction: [
            "Choose Markdown to HTML or HTML to Markdown.",
            "Paste the source text into the input.",
            "Select the conversion action and review the generated source.",
            "Copy the result when needed or select Reset.",
        ],
        heading: ["Markdown and HTML conversion", "Local processing and limits"],
        related: ["html-text-extractor", "text-diff"],
    },
    "timestamp-date-converter": {
        instruction: [
            "Choose Timestamp to date or Date to timestamp in Conversion mode.",
            "For a timestamp, enter the Unix timestamp and choose Seconds or Milliseconds in Timestamp unit.",
            "For a date, enter Date as YYYY-MM-DD, Time as HH:mm (seconds and milliseconds are optional) and UTC offset as Z or a signed offset such as +08:00.",
            "Select Convert or press Enter, or select Use now to convert the current moment from this device's clock.",
            "Read the UTC, browser-local, Unix seconds and Unix milliseconds results, and use Copy next to the value you need.",
        ],
        heading: [
            "Convert a Unix timestamp to a date",
            "Convert a date and offset to a timestamp",
            "Negative values and millisecond precision",
            "UTC and browser-local results",
            "Use now, Copy and the supported range",
            "Input format and privacy",
        ],
        // B2 adds the one planned reciprocal link to the Age Calculator after the unchanged Time Arithmetic link.
        related: ["time-arithmetic", "age-calculator"],
    },
    "age-calculator": {
        instruction: [
            "Enter Date of birth as YYYY-MM-DD, such as 1990-06-15.",
            "Check Age on, which starts as today's date on this device. Enter another YYYY-MM-DD date, or select Use today to set it to today again.",
            "Select Calculate age or press Enter.",
            "Read the years, months and days, then the completed months, completed weeks, elapsed days and next birthday.",
            "Select Copy summary to copy the results as plain text, or Reset to clear the date of birth and start again.",
        ],
        heading: [
            "Date of birth and the Age on date",
            "Years, months and days",
            "Month ends and February 29",
            "Completed weeks and elapsed days",
            "Next birthday and countdown",
            "Supported dates and validation",
            "Copy summary, privacy and limits",
        ],
        related: ["timestamp-date-converter", "time-arithmetic"],
    },
    "temperature-converter": {
        instruction: [
            "Enter a temperature in Value as a plain decimal number, such as 25, -40 or 98.6.",
            "Choose the unit of that temperature in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        heading: [
            "Convert a temperature",
            "Absolute zero",
            "Temperatures are not temperature differences",
            "Defining relationships and source",
            "Exact arithmetic and rounding",
            "Input format and privacy",
        ],
        related: ["length-converter", "weight-converter"],
    },
    "volume-converter": {
        instruction: [
            "Enter a volume in Value as a plain decimal number, such as 2, 0.5 or 1250.",
            "Choose the unit of that volume in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        heading: [
            "Convert a volume",
            "US liquid and Imperial units are different",
            "Defining factors and sources",
            "Supported volumes and limits",
            "Exact arithmetic and rounding",
            "Input format and privacy",
        ],
        related: ["area-converter", "length-converter"],
    },
    "area-converter": {
        instruction: [
            "Enter an area in Value as a plain decimal number, such as 2, 0.5 or 1250.",
            "Choose the unit of that area in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        heading: [
            "Convert an area",
            "Square units are squared lengths",
            "Defining factors and sources",
            "Supported areas and limits",
            "Exact arithmetic and rounding",
            "Input format and privacy",
        ],
        related: ["length-converter", "volume-converter"],
    },
    "speed-converter": {
        instruction: [
            "Enter a speed in Value as a plain decimal number, such as 2, 0.5 or 1250.",
            "Choose the unit of that speed in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        heading: [
            "Convert a speed",
            "Defining factors and sources",
            "Supported speeds and limits",
            "Exact arithmetic and rounding",
            "Input format and privacy",
        ],
        related: ["length-converter", "time-arithmetic", "fuel-economy-converter"],
    },
    "data-storage-converter": {
        instruction: [
            "Enter a data storage amount in Value as a plain decimal number, such as 2, 0.5 or 1250.",
            "Choose the unit of that amount in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the exact result, written out in full.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        heading: [
            "Convert a data storage amount",
            "Bits, bytes and the two kinds of prefix",
            "Fractions and what the tool does not cover",
            "Exact arithmetic and large values",
            "Input format and privacy",
        ],
        related: ["base64-encoder-decoder", "percentage-calculator"],
    },
    "pressure-converter": {
        instruction: [
            "Enter an absolute pressure in Value as a plain decimal number, such as 2, 0.5 or 1250.",
            "Choose the unit of that pressure in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        heading: [
            "Convert a pressure",
            "Absolute pressure, not gauge pressure",
            "Defining factors and sources",
            "Exact arithmetic and rounding",
            "Input format and privacy",
        ],
        related: ["weight-converter", "area-converter"],
    },
    "energy-converter": {
        instruction: [
            "Enter an energy amount in Value as a plain decimal number, such as -2, 0.5 or 1250; a minus sign is allowed.",
            "Choose the unit of that amount in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        heading: [
            "Convert an energy amount",
            "Positive, negative and zero amounts",
            "Energy, not power",
            "Calorie and BTU variants, defining factors and sources",
            "Exact arithmetic and rounding",
            "Input format and privacy",
        ],
        related: ["percentage-calculator", "power-converter"],
    },
    "power-converter": {
        instruction: [
            "Enter a power in Value as a plain decimal number, such as -2, 0.5 or 1250; a minus sign is allowed.",
            "Choose the unit of that power in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        heading: [
            "Convert a power",
            "Positive, negative and zero values",
            "Mechanical and metric horsepower",
            "Power, not energy",
            "Exact arithmetic and rounding",
            "Input format and privacy",
        ],
        related: ["energy-converter", "percentage-calculator"],
    },
    "fuel-economy-converter": {
        instruction: [
            "Enter a fuel economy figure in Value as a plain decimal number greater than zero, such as 2, 0.5 or 1250.",
            "Choose the unit of that figure in From, picking US or Imperial miles per gallon to match the gallon it was measured in, and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        heading: [
            "Convert a fuel economy figure",
            "Efficiency and consumption",
            "US and Imperial gallons, defining factors and sources",
            "Values greater than zero",
            "Exact arithmetic and rounding",
            "Input format and privacy",
        ],
        related: ["speed-converter", "volume-converter"],
    },
    "angle-converter": {
        instruction: [
            "Enter an angle in Value as a plain decimal number, such as -90, 0.5 or 360; a minus sign is allowed.",
            "Choose the unit of that angle in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding or approximation notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        heading: [
            "Enter and convert an angle",
            "Supported units and defining relationships",
            "Signed and multi-turn angles",
            "Exact rational conversion and rounding",
            "Radian approximation and the certified pi interval",
            "Input limits and privacy",
        ],
        related: ["area-converter", "calculator"],
    },
    "percentage-calculator": {
        instruction: [
            "Choose the calculation in Calculation type; the two value labels change to match it.",
            "Enter both values as plain decimal numbers, such as 15, -2.5 or .75. For Increase or decrease by a percentage, also choose Increase or Decrease in Adjustment direction.",
            "Select Calculate or press Enter.",
            "Read the result, the formula used and, where shown, the Increase, Decrease or No change label and the rounding notice.",
            "Select Copy result to copy the displayed value, or Reset to clear the values and return to Percentage of a number.",
        ],
        heading: [
            "Five calculation types",
            "Difference versus change",
            "Negative values, zero and decreases beyond 100%",
            "Exact arithmetic and rounding",
            "Input format and limits",
            "Copy, Reset and privacy",
        ],
        // B3: the one planned related link; the Calculator's own related list is unchanged.
        related: ["calculator"],
    },
};

function guidanceIssues(tool: ReturnType<typeof getAllTool>[number], guide: ToolGuide | undefined) {
    if (!guide?.instruction.length || !guide.section.length) return ["missing guidance"];
    const issue = guide.relatedToolId.filter(id => id === tool.id || getToolByIdList([id]).length !== 1);
    const covered = guide.section.flatMap(section => section.operationId ?? []);
    if (tool.publicOperations.length > 1) {
        for (const operation of tool.publicOperations) {
            if (!covered.includes(operation.id)) issue.push(`missing operation: ${operation.id}`);
        }
    }
    return issue;
}

it("detects missing guidance, unknown recommendations and undocumented new image operations", () => {
    const tool = getAllTool().find(item => item.id === "image-converter")!;
    const guide = getToolGuide(tool.id)!;
    expect(guidanceIssues(tool, undefined)).toEqual(["missing guidance"]);
    expect(guidanceIssues(tool, { ...guide, relatedToolId: ["unknown-tool"] })).toEqual(["unknown-tool"]);
    const [first, ...rest] = tool.publicOperations;
    expect(guidanceIssues({ ...tool, publicOperations: [first, ...rest, { ...first, id: "new-operation" }] }, guide)).toEqual(["missing operation: new-operation"]);
});

it("limits raster tracing to the formats accepted by the runtime capability matrix", () => {
    const formats: ExtendedFormat[] = ["jpeg", "png", "webp", "svg", "ico", "bmp", "avif"];
    const supported = formats.filter(source => getImageCapability({
        operation: "converter-trace", source, target: "svg", kind: "still-raster", selectedItem: false,
    }) === "allowed-by-contract");
    function claimed(text: string) {
        return [...(text.match(/Trace a still (.*?) to SVG/i)?.[1].toLowerCase().match(/[a-z]+/g) ?? [])]
            .filter(word => word !== "or" && word !== "and");
    }
    const guide = getToolGuide("image-converter")!;
    const trace = guide.section.find(section => section.operationId?.includes("trace"))!;
    expect(claimed(trace.text)).toEqual(supported);
    expect(claimed(trace.text.replace("JPEG or PNG", "JPEG, PNG or WebP"))).not.toEqual(supported);
});

it("keeps HEIC outputs and batch guidance within the supported contract", () => {
    const guide = getToolGuide("heic-converter")!;
    const tool = getAllTool().find(item => item.id === "heic-converter")!;
    const format = ["jpeg", "png", "webp", "avif"];
    const batchOutput = format.filter(target => isHeicPhotoOptions(target === "png" ? { target } : { target, quality: 90 }));
    const outputMention = (text: string) => [...new Set(text.toLowerCase().match(/\b(?:jpeg|png|webp|avif)\b/g))];
    const batch = guide.section.find(section => section.operationId?.includes("batch"))!;
    expect(outputMention(guide.instruction[1])).toEqual(HEIC_OUTPUT);
    expect(outputMention(batch.text)).toEqual(batchOutput);
    expect(outputMention(tool.publicOperations.find(item => item.id === "single")!.condition!)).toEqual(HEIC_OUTPUT);
    expect(outputMention(tool.publicOperations.find(item => item.id === "batch")!.condition!)).toEqual(batchOutput);
    expect(outputMention(guide.instruction[1] + " or WebP")).not.toEqual(HEIC_OUTPUT);
    expect(batch.text).toMatch(/up to 20 sources totaling 25 MiB/);
});

it("describes compression targets as conditional and distinguishes batch from Quality mode", () => {
    const guide = getToolGuide("image-compressor")!;
    const target = guide.section.find(section => section.operationId?.includes("target"))!;
    const batch = guide.section.find(section => section.operationId?.includes("batch"))!;
    const hasTargetCaveat = (text: string) => /can miss the target/i.test(text) && !/always meets|no target/i.test(text);
    const hasBatchBound = (text: string) => /up to 20 sources/i.test(text) && !/only one|unlimited/i.test(text);
    expect(hasTargetCaveat(target.text)).toBe(true);
    expect(hasTargetCaveat(target.text + " It always meets the target.")).toBe(false);
    expect(hasBatchBound(batch.text)).toBe(true);
    expect(hasBatchBound(batch.text.replace("up to 20 sources", "unlimited sources"))).toBe(false);
});

describe("server guide and breadcrumb composition", () => {
    for (const tool of getAllTool()) {
        it(`renders truthful page content for ${tool.id}`, () => {
            const guide = getToolGuide(tool.id);
            expect(guidanceIssues(tool, guide)).toEqual([]);
            const related = getToolByIdList(guide?.relatedToolId ?? []);
            const html = renderToStaticMarkup(<ToolPageTemplate tool={tool} toolUi={<div>Interactive workspace</div>} breadcrumb={getToolBreadcrumb(tool)} guide={guide} relatedTool={related} />);
            expect(html).toContain('aria-label="Breadcrumb"');
            expect(html).toContain('href="/"');
            expect(html).toContain(`href="/category/${tool.category}"`);
            expect(html).toContain('aria-current="page"');
            if (tool.category === "document") {
                expect(guide).toBeDefined();
                expect(html).toContain("Related tools");
                if (tool.id === "images-to-pdf") {
                    expect(html).toContain("25 MiB"); expect(html).toContain("30 megapixels");
                    expect(html).toContain("the images are not uploaded"); expect(html).toContain("PDF points");
                    expect(html).toContain("PNG alpha"); expect(related).toHaveLength(3);
                    expect(html).toContain('href="/tool/pdf-to-image"');
                } else {
                    expect(html).toContain("10 MiB"); expect(html).toContain("100 pages");
                    expect(html).toContain("Your PDF is processed in this browser"); expect(related).toHaveLength(tool.id === "compress-pdf" ? 4 : tool.id === "pdf-to-image" ? 3 : 1);
                    if (tool.id === "compress-pdf") for (const text of ["What this compression does", "No reduction is normal", "NO REDUCTION ACHIEVED", "Supported PDFs and limits", "What to check before sharing", "Local processing", "lossless compression"]) expect(html).toContain(text);
                    if (tool.id === "pdf-to-image") {
                        for (const text of ["Page selection", "PNG vs JPG", "4096-pixel", "16 MP", "lower DPI", "150 DPI", "0.85", "20 output images", "Convert pages"]) expect(html).toContain(text);
                    }
                }
                expect(html).toContain("Site analytics and diagnostics never receive");
                for (const item of related) expect(html).toContain(`href="${item.seo.canonicalPath}"`);
                expect(html).not.toContain("Related image tools");
                return;
            }
            if (tool.id === "json-formatter") {
                expect(tool.id).toBe("json-formatter");
                expect(guide).toBeDefined();
                for (const text of ["Strict JSON", "RFC 8259", "Your values are not changed", "1 MiB", "is processed in this browser and is not uploaded"]) expect(html).toContain(text);
                expect(related.map(item => item.id)).toEqual(["html-text-extractor", "slugify"]);
                for (const item of related) expect(html).toContain(`href="${item.seo.canonicalPath}"`);
                expect(html).not.toContain("Related image tools");
                expect(html).not.toContain("Related document tools");
                return;
            }
            if (tool.id === "word-character-counter") {
                expect(tool.category).toBe("text");
                expect(guide).toBeDefined();
                for (const text of ["Word counting", "Character counting", "Whitespace and lines", "Limits and local processing", "grapheme clusters", "Intl.Segmenter", "White_Space", "U+200B", "CRLF, CR or LF", "1 MiB", "not uploaded, saved or placed in the page address"]) expect(html).toContain(text);
                expect(related.map(item => item.id)).toEqual(["slugify", "html-text-extractor"]);
                expect(related.every(item => item.category === "text")).toBe(true);
                for (const item of related) expect(html).toContain(`href="${item.seo.canonicalPath}"`);
                expect(html).toContain("Related tools");
                expect(html).not.toContain("Related text tools");
                return;
            }
            if (tool.id === "qr-code-generator") {
                expect(tool.category).toBe("developer");
                expect(guide).toBeDefined();
                for (const text of ["Text and URLs", "encoded exactly as you enter it", "does not fetch, open or check URLs", "Fixed QR settings", "error correction level M", "512 × 512", "quiet zone", "Payload limit", "2048 UTF-8 bytes", "denser QR symbols", "Not every camera or scanner", "Local processing", "Your text is not uploaded, saved or placed in the page address"]) expect(html).toContain(text);
                expect(related.map(item => item.id)).toEqual(["json-formatter", "slugify"]);
                expect(new Set(related.map(item => item.category)).size).toBe(2);
                for (const item of related) expect(html).toContain(`href="${item.seo.canonicalPath}"`);
                expect(html).toContain("Related tools");
                expect(html).not.toContain("Related converter tools");
                return;
            }
            if (["slugify", "length-converter", "weight-converter", "html-text-extractor", "calculator", "time-arithmetic"].includes(tool.id)) {
                expect(guide).toBeDefined();
                expect(html).toContain("How to use");
                expect(html).toContain("Interactive workspace");
                for (const section of guide!.section) expect(html).toContain(section.heading);
                expect(new Set(guide!.relatedToolId).size).toBe(guide!.relatedToolId.length);
                expect(guide!.relatedToolId).not.toContain(tool.id);
                expect(related.map(item => item.id)).toEqual(guide!.relatedToolId);
                for (const item of related) expect(html).toContain(`href="${item.seo.canonicalPath}"`);
                return;
            }
            const integrated = INTEGRATED_GUIDE[tool.id];
            if (integrated) {
                expect(guide?.instruction).toEqual(integrated.instruction);
                expect(guide?.section.map(section => section.heading)).toEqual(integrated.heading);
                expect(guide?.relatedToolId).toEqual(integrated.related);
                expect(new Set(integrated.related).size).toBe(integrated.related.length);
                expect(integrated.related).not.toContain(tool.id);
                expect(related.map(item => item.id)).toEqual(integrated.related);
                for (const instruction of integrated.instruction) expect(html).toContain(instruction.replaceAll("'", "&#x27;"));
                for (const heading of integrated.heading) expect(html).toContain(heading);
                for (const item of related) expect(html).toContain(`href="${item.seo.canonicalPath}"`);
                return;
            }
            const advancedGuide: Record<string, readonly string[]> = {
                "exif-viewer-remover": ["minimal non-default orientation", "validated ICC color profile", "exifr 7.1.3"],
                "image-to-text": ["printed English", "2,500 pixels", "Handwriting, PDF input and translation"],
                "background-remover": ["source alpha", "Thin strands", "transparent preview"],
                "mp4-to-mp3": ["first audio track", "44.1 kHz, 192 kb/s MP3"],
                "currency-converter": ["European Central Bank", "information only", "reference date and the time"],
            };
            if (advancedGuide[tool.id]) {
                expect(guide).toBeDefined();
                expect(html).toContain("How to use");
                for (const text of advancedGuide[tool.id]) expect(html).toContain(text);
                return;
            }
            if (tool.category !== "image") {
                expect(guide).toBeUndefined();
                expect(html).not.toContain("Supported images and limits");
                expect(html).not.toContain("25 MiB");
                return;
            }
            expect(guide).toBeDefined();
            expect(html).toContain("Related tools");
            expect(html).not.toContain("Related image tools");
            expect(Object.keys(guide!).sort()).toEqual(["instruction", "relatedToolId", "section"]);
            expect(html).toContain("25 MiB");
            expect(html).toContain("30 megapixels");
            expect(html).toContain("Site analytics and diagnostics never receive");
            expect(related).toHaveLength(3);
            for (const item of related) expect(html).toContain(`href="${item.seo.canonicalPath}"`);
        });
    }
    it("handles unknown IDs without treating object prototype keys as guides", () => {
        expect(getToolGuide("unknown")).toBeUndefined();
        expect(getToolGuide("toString")).toBeUndefined();
        expect(getToolByIdList(["unknown", "image-resizer", "image-resizer", "heic-converter"]).map(tool => tool.id)).toEqual(["image-resizer", "heic-converter"]);
    });
    it("keeps every document guide connected only to distinct registered siblings", () => {
        const documents = getAllTool().filter(tool => tool.category === "document");
        expect(documents).toHaveLength(5);
        for (const tool of documents) {
            const ids = getToolGuide(tool.id)!.relatedToolId;
            expect(ids.length).toBeGreaterThan(0);
            expect(new Set(ids).size).toBe(ids.length);
            expect(ids).not.toContain(tool.id);
            expect(getToolByIdList(ids).map(sibling => sibling.id)).toEqual(ids);
            expect(getToolByIdList(ids).every(sibling => sibling.category === "document")).toBe(true);
        }
    });
});

describe("calculator and time arithmetic guides", () => {
    const expected = {
        "calculator": {
            h1: "Calculator",
            headings: ["Basic arithmetic", "Operator precedence and parentheses", "Negative numbers", "Invalid expressions and numeric limits", "Sharing expressions and privacy"],
            instruction: ["on-screen keypad", "Press Enter or =", "Result area", "Select C to clear"],
            related: ["time-arithmetic", "length-converter", "weight-converter"],
            text: ["2 + 3 * 4 gives 14", "(2 + 3) * 4 gives 20", "7 / 2 gives 3.5", "2 * -3 gives -6", "1--2 gives 3", "Enter an expression to calculate.", "Result is not finite.", "Anyone with the link", "sensitive information"],
        },
        "time-arithmetic": {
            h1: "Time Arithmetic",
            headings: ["Adding durations", "Subtracting durations", "Input format and validation", "Durations versus clock times", "Local input and limitations"],
            instruction: ["Time A", "Operation", "Time B", "Result"],
            related: ["calculator", "length-converter"],
            text: ["01:50 + 00:20 gives 02:10", "50:00 + 50:00 gives 100:00", "02:00 - 00:45 gives 01:15", "01:30 - 01:30 is 00:00", "25:00 means 25 hours", "01:5 and 01:60 are invalid", "120:05 is a valid duration"],
        },
    };
    for (const [id, want] of Object.entries(expected)) {
        it(`server-renders the ${id} guide through the page template`, () => {
            const tool = getAllTool().find(entry => entry.id === id)!;
            const guide = getToolGuide(tool.id)!;
            expect(Object.keys(guide).sort()).toEqual(["instruction", "relatedToolId", "section"]);
            expect(guide.relatedToolId).toEqual(want.related);
            expect(guide.relatedToolId).not.toContain(tool.id);
            const related = getToolByIdList(guide.relatedToolId);
            expect(related.map(entry => entry.id)).toEqual(want.related);
            const html = renderToStaticMarkup(<ToolPageTemplate tool={tool} toolUi={<div>Interactive workspace</div>} breadcrumb={getToolBreadcrumb(tool)} guide={guide} relatedTool={related} />);
            expect(html.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1]).toBe(want.h1);
            expect(html).toContain("Interactive workspace");
            expect(html.split(">How to use</h2>")).toHaveLength(2);
            expect(guide.section.map(section => section.heading)).toEqual(want.headings);
            for (const heading of want.headings) expect(html.split(`>${heading}</h3>`)).toHaveLength(2);
            for (const text of want.instruction) expect(guide.instruction.join(" ")).toContain(text);
            for (const text of want.text) expect(html).toContain(text);
            for (const entry of related) expect(html).toContain(`href="${entry.seo.canonicalPath}"`);
            expect(html).not.toContain("adsbygoogle");
            expect(html).not.toContain("<script");
        });
    }
});

describe("related-tools heading truthfulness", () => {
    function renderGuided(toolId: string, relatedId?: string[]) {
        const tool = getAllTool().find(entry => entry.id === toolId)!;
        const guide = getToolGuide(tool.id)!;
        const related = getToolByIdList(relatedId ?? guide.relatedToolId);
        const html = renderToStaticMarkup(<ToolPageTemplate tool={tool} toolUi={<div>Interactive workspace</div>} breadcrumb={getToolBreadcrumb(tool)} guide={guide} relatedTool={related} />);
        return { html, related, heading: html.match(/<h2[^>]*>(Related[^<]*)<\/h2>/)?.[1] };
    }

    it("uses the exact neutral heading 'Related tools' for every guided tool, whatever its category", () => {
        const guided = getAllTool().filter(tool => getToolGuide(tool.id));
        expect(guided.length).toBeGreaterThanOrEqual(12);
        for (const tool of guided) {
            const { html, related, heading } = renderGuided(tool.id);
            if (tool.id === "mp4-to-mp3") {
                expect(related).toEqual([]);
                expect(heading).toBeUndefined();
            } else {
                expect(related.length, tool.id).toBeGreaterThan(0);
                expect(heading, tool.id).toBe("Related tools");
            }
            expect(html, tool.id).not.toMatch(/Related (text|developer|image|document|converter|math|time|media) tools/);
        }
    });

    it("does not call the JSON Formatter related set 'text tools' or 'developer tools'", () => {
        const { html, related, heading } = renderGuided("json-formatter");
        expect(related.map(entry => entry.id)).toEqual(["html-text-extractor", "slugify"]);
        expect(heading).toBe("Related tools");
        expect(html).not.toContain("Related text tools");
        expect(html).not.toContain("Related developer tools");
        for (const entry of related) expect(html).toContain(`href="${entry.seo.canonicalPath}"`);
    });

    it("keeps the neutral heading for mixed-category related sets", () => {
        const { html, related, heading } = renderGuided("json-formatter", ["slugify", "json-formatter"]);
        expect(related.map(entry => entry.category)).toEqual(["text", "developer"]);
        expect(heading).toBe("Related tools");
        expect(html).not.toContain("Related text tools");
        expect(html).not.toContain("Related developer tools");
    });

    it("omits the empty related section when a guide has no resolvable related tools", () => {
        const { heading } = renderGuided("json-formatter", []);
        expect(heading).toBeUndefined();
    });
});

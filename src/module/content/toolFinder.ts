import type { ToolId } from "@/module/tool/type";
import type { WorkflowSlug } from "@/module/workflow/type";

/* Authored decision graph for the Guide finder. It stores registry references, questions, choices and practical guidance.
   Names, canonical paths and availability are resolved from the tool and workflow registries by the caller. */

export type GuideTarget =
    | { kind: "tool"; toolId: ToolId }
    | { kind: "workflow"; workflowSlug: WorkflowSlug };

export interface GuideChoice {
    id: string;
    label: string;
    nextNodeId: string;
}

export const GUIDE_TOPIC = {
    formats: "Image formats and conversion",
    animation: "Animation and frame operations",
    multipage: "Multipage TIFF images",
    media: "MP4 audio or GIF output",
} as const;

export interface GuidePracticalGuidance {
    topic: keyof typeof GUIDE_TOPIC;
    title: string;
    mode?: string;
    step: readonly string[];
    example: string;
    check: string;
    limit: string;
}

export type GuideNode =
    | { id: string; kind: "question"; prompt: string; choice: readonly GuideChoice[] }
    | { id: string; kind: "recommendation"; target: GuideTarget; rationale: string; guidance?: GuidePracticalGuidance };

export const GUIDE_ROOT_NODE_ID = "start" as const;

function choice(id: string, label: string, nextNodeId: string): GuideChoice {
    return { id, label, nextNodeId };
}

function question(id: string, prompt: string, choiceList: readonly GuideChoice[]): GuideNode {
    return { id, kind: "question", prompt, choice: choiceList };
}

function toolRecommendation(toolId: ToolId, rationale: string, guidance?: GuidePracticalGuidance, operation?: string): GuideNode {
    const id = operation ? `recommend-tool-${toolId}-${operation}` : `recommend-tool-${toolId}`;
    return { id, kind: "recommendation", target: { kind: "tool", toolId }, rationale, guidance };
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
        if (node.guidance) {
            Object.freeze(node.guidance.step);
            Object.freeze(node.guidance);
        }
    }
    return Object.freeze(node);
}

const guide_node_list: readonly GuideNode[] = Object.freeze([
    question(GUIDE_ROOT_NODE_ID, "What do you need to do?", [
        choice("image", "Image", "image-task"),
        choice("pdf", "PDF", "pdf-task"),
        choice("text", "Text", "text-task"),
        choice("converter", "Converters", "converter-task"),
        choice("media", "Media", "media-task"),
        choice("developer", "Developer", "developer-task"),
        choice("math", "Math", "math-task"),
        choice("time", "Time", "time-task"),
    ]),
    question("image-task", "What do you want to do with an image?", [
        choice("change-format", "Convert images, work with animations or TIFF pages, or make a GIF from MP4", "image-conversion-task"),
        choice("change-dimensions", "Resize, crop, pad or make size variants", "recommend-tool-image-resizer"),
        choice("reduce-bytes", "Reduce file size, try a byte target or compress a batch", "recommend-tool-image-compressor"),
        choice("convert-heic", "Convert HEIC or HEIF photos", "recommend-tool-heic-converter"),
        choice("meet-upload-rules", "Meet format, dimensions and maximum-byte rules", "recommend-workflow-prepare-image-for-upload"),
        choice("heic-photos-pdf", "Combine HEIC photos into one PDF", "recommend-workflow-heic-photos-to-pdf"),
        choice("jpeg-metadata", "Inspect or remove JPEG metadata", "recommend-tool-exif-viewer-remover"),
        choice("recognize-text", "Extract printed English text", "recommend-tool-image-to-text"),
        choice("remove-background", "Remove backgrounds or refine a cutout", "recommend-tool-background-remover"),
    ]),
    question("image-conversion-task", "Which image conversion or operation do you need?", [
        choice("convert-still-image", "Convert between ordinary JPG, PNG and WebP still images", "recommend-tool-image-converter"),
        choice("convert-extended-format", "Use extended formats, rasterize SVG, trace an image or make an icon", "recommend-tool-image-converter-extended-formats"),
        choice("extract-animation-frames", "Inspect an animation or extract its frames", "recommend-tool-image-converter-extract-animation-frames"),
        choice("create-animation", "Create an animation from ordered still images", "recommend-tool-image-converter-create-animation"),
        choice("convert-animation", "Convert among GIF, APNG and animated WebP", "recommend-tool-image-converter-convert-animation"),
        choice("edit-animation", "Edit animation timing, loops, geometry or quality", "recommend-tool-image-converter-edit-animation"),
        choice("mp4-to-gif", "Create an animated GIF from an MP4 clip", "recommend-tool-image-converter-mp4-to-gif"),
        choice("extract-tiff-pages", "Inspect or extract pages from a TIFF", "recommend-tool-image-converter-extract-tiff-pages"),
        choice("create-tiff", "Create a TIFF from ordered still images", "recommend-tool-image-converter-create-tiff"),
    ]),
    question("media-task", "What output do you want from your MP4?", [
        choice("mp4-to-mp3", "Extract MP3 audio from MP4", "recommend-tool-mp4-to-mp3"),
        choice("mp4-to-gif", "Create an animated GIF from an MP4 clip", "recommend-tool-image-converter-mp4-to-gif"),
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
    toolRecommendation("image-converter", "Converts one still image to another common format at the same dimensions.", {
        topic: "formats",
        title: "Convert ordinary still images",
        mode: "Basic conversion",
        step: ["Open the converter in its default Basic conversion mode and choose a still JPEG, PNG or WebP.", "Choose a different Output format, adjust Quality if available, then convert and download."],
        example: "Choose a JPEG and convert it to PNG.",
        check: "Compare the preview with the original and confirm the output format and dimensions.",
        limit: "Up to 25 MiB and 30 megapixels. JPEG fills transparency with white. Source metadata may be lost.",
    }),
    toolRecommendation("image-converter", "Offers supported still-image conversions, static SVG rasterization, tracing and PNG-backed icon creation.", {
        topic: "formats",
        title: "Work with SVG, ICO and other extended formats",
        mode: "Extended formats",
        step: ["Select Extended formats and choose a source. For an ICO source, select the frame to convert.", "Choose an available Output format. Set raster dimensions for SVG, choose icon sizes for ICO, or choose SVG to trace a supported PNG or JPEG. Select Convert image."],
        example: "Open a static SVG made of simple shapes and export a 256 × 256 PNG.",
        check: "Check the converted preview, dimensions and format before downloading. Compare traced edges and colors with the source.",
        limit: "SVG support is limited to static markup without fonts, external assets or filters. Tracing approximates shapes and accepts up to 262,144 pixels. ICO input requires supported PNG frames. AVIF choices depend on browser support.",
    }, "extended-formats"),
    toolRecommendation("image-converter", "Shows composited animation frames and exports them as still PNGs.", {
        topic: "animation",
        title: "Inspect and extract animation frames",
        mode: "Animation",
        step: ["Select Animation, then Inspect / extract animation. Choose a supported GIF, APNG or animated WebP.", "Set Displayed frame and Export selection. Export one PNG or choose an inclusive range and export a PNG ZIP."],
        example: "Display frame 2 of a short GIF and export it as a PNG.",
        check: "Match the downloaded PNG to the displayed frame. For a range, check the first and last PNGs and the number of files.",
        limit: "Exported PNGs are still images. A separate APNG poster is outside the frame list. APNG and animated WebP require a compatible browser image decoder. Source size, canvas and frame limits apply.",
    }, "extract-animation-frames"),
    toolRecommendation("image-converter", "Combines supported still images into an animation with an editable timeline.", {
        topic: "animation",
        title: "Create an animation from still images",
        mode: "Animation",
        step: ["Select Animation, then Create or edit animation. Add files through Ordered still images.", "Check the Frame timeline and move frames into order. Set delays, choose an output format and export. Set a common output size for mixed dimensions."],
        example: "Add two same-size PNGs, give each a 500 ms delay and export an animated GIF.",
        check: "Play the exported preview and confirm the frame order, duration and dimensions before downloading.",
        limit: "Use 2–20 still JPEG, PNG or WebP files totaling up to 25 MiB. GIF can reduce colors and transparency. Playback controls only affect the preview.",
    }, "create-animation"),
    toolRecommendation("image-converter", "Re-encodes the displayed frames of supported animations as GIF, APNG or animated WebP.", {
        topic: "animation",
        title: "Convert between animated formats",
        mode: "Animation",
        step: ["Select Animation, then Create or edit animation. Load the source through Animation to edit (GIF, APNG or WebP).", "Set Animation output format. Review and confirm timing changes if prompted, then export."],
        example: "Load a short supported GIF and export APNG.",
        check: "Compare frame count, order, loop behavior and duration with the original. Check the download in the intended viewer.",
        limit: "GIF rounds delays to hundredths of a second and uses palette colors and binary transparency. APNG retains normalized RGBA, while browser WebP encoding can change colors even at high quality. Output is capped at 25 MiB.",
    }, "convert-animation"),
    toolRecommendation("image-converter", "Edits the exported animation’s frame timing, loop, framing and encoding settings.", {
        topic: "animation",
        title: "Edit animation timing, loops or appearance",
        mode: "Animation",
        step: ["Select Animation, then Create or edit animation. Load an Animation to edit and select the frame to change.", "Edit its delay, set Loop playback and adjust Geometry if needed. GIF offers palette settings and WebP offers Quality. Export the result."],
        example: "Give the first frame a 500 ms delay and set Loop playback to Play once before exporting.",
        check: "Check the exported delay, loop, dimensions and preview. Very short encoded delays can play differently in different viewers.",
        limit: "Geometry resamples or reframes pixels. Palette reduction and lossy encoding can change the image. Play and Pause control the preview only.",
    }, "edit-animation"),
    toolRecommendation("image-converter", "Samples the picture from a supported MP4 clip and exports it as an animated GIF.", {
        topic: "media",
        title: "Create an animated GIF from MP4",
        mode: "Animation",
        step: ["Select Animation, then MP4 clip to GIF, and choose the MP4 video.", "Set Clip start, Clip end and the sampling rate. Select Prepare clip, review the frames, then select Export GIF."],
        example: "From a compatible clip, sample 0.00–2.00 seconds at 5 fps for 10 frames.",
        check: "Review the sample order, duration and size in the exported preview, then play the downloaded GIF. GIF output is silent.",
        limit: "Requires browser worker WebCodecs with H.264 decoding and a supported unencrypted, nonfragmented MP4 with one progressive square-pixel SDR H.264 video track. Up to 25 MiB and 120 seconds for the source, 30 seconds and 2–120 frames per clip, with additional pixel and decoding limits.",
    }, "mp4-to-gif"),
    toolRecommendation("image-converter", "Previews pages of a supported TIFF and exports selected pages as separate still images.", {
        topic: "multipage",
        title: "Inspect and extract TIFF pages",
        mode: "Multipage images",
        step: ["Select Multipage images, then Inspect / extract TIFF. Choose a TIFF and preview its numbered pages.", "Include the pages you need, set their export order with Move up or Move down, choose Output format, and select Extract selected pages."],
        example: "Select page 3 of a scan and extract it as PNG.",
        check: "Confirm the download shows the intended page, orientation and dimensions. The filename uses the original page number.",
        limit: "Up to 25 MiB and 20 pages. Supported classic TIFFs use 8-bit grayscale or RGB strips, with supported straight alpha and uncompressed, PackBits, LZW or Deflate data. BigTIFF, tiled and RAW layouts are outside this subset.",
    }, "extract-tiff-pages"),
    toolRecommendation("image-converter", "Writes one TIFF containing the still image pages you arrange, with each page keeping its normalized dimensions.", {
        topic: "multipage",
        title: "Create a single-page or multipage TIFF",
        mode: "Multipage images",
        step: ["Select Multipage images, then Create single-page TIFF for one still image or Create multipage TIFF for 2–20.", "Use Add images to load still JPEG, PNG or WebP files. Arrange the pages, choose Uncompressed or Deflate (lossless), and select Create TIFF."],
        example: "Add two PNGs, move the cover to the first position, and create an Uncompressed TIFF.",
        check: "Check the verified page previews, order and dimensions, then download the TIFF.",
        limit: "Inputs combined and output are each capped at 25 MiB, with additional page and pixel limits. Deflate requires browser compression support. Lossless compression preserves normalized pixels, and source metadata is omitted.",
    }, "create-tiff"),
    toolRecommendation("image-resizer", "Resizes, crops or pads an image and can export several sizes from the same source."),
    toolRecommendation("image-compressor", "Adjusts quality, tries a byte target, compares formats or compresses a batch without guaranteeing a specific file size."),
    toolRecommendation("heic-converter", "Converts supported HEIC or HEIF photos to JPEG or PNG and offers WebP in batch mode."),
    toolRecommendation("exif-viewer-remover", "Shows supported JPEG metadata and creates a copy with removable metadata stripped."),
    toolRecommendation("image-to-text", "Recognizes printed English text in JPEG, PNG and WebP images."),
    toolRecommendation("background-remover", "Creates transparent PNGs with options to refine a mask or frame a batch of cutouts."),
    toolRecommendation("mp4-to-mp3", "Extracts the first AAC audio track of a supported MP4 as MP3.", {
        topic: "media",
        title: "Extract MP3 audio from MP4",
        step: ["Use Choose MP4 file to open a local MP4 with an AAC audio track.", "Select Convert, then Download MP3 when it is ready."],
        example: "Extract a short spoken recording from an MP4 with one AAC audio track.",
        check: "Play the downloaded MP3 and verify it contains the intended audio from beginning to end.",
        limit: "Up to 25 MiB and 20 minutes of audio. The first audio stream must be AAC and decodable by your browser. The MP3 contains audio only.",
    }),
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

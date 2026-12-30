/*
 * v0.6.1 M6 (DEF-16, DEF-20): which lane executes what. Hand-written; script/ciContract.test.ts compares it with
 * the specifications, the lane table and the workflows, so coverage cannot be dropped without a visible edit here.
 */

/** Lanes besides the configured ones in script/e2eLane.ts. */
export const OTHER_LANE = [
    "ordinary", "transition", "support-database", "diagnostic",
    "v090-desktop-resources", "v090-loopback-faults", "v090-enabled-telemetry",
] as const;

/** Specifications the ordinary suite does not run, with the lane that does. Every other specification is ordinary. */
export const SPEC_OUTSIDE_ORDINARY: Readonly<Record<string, string>> = {
    "support-report": "support-database",
    "service-worker-transition": "transition",
    // Records M3 measurements on request; it asserts no acceptance responsibility.
    "m3-measure": "diagnostic",
};

/**
 * Every accepted skip reason and the lanes that execute the skipped scenario instead. A skip whose reason is
 * not listed fails the contract. Viewport skips are separate: the desktop-chromium project executes them.
 */
export const SKIP_OWNER: Readonly<Record<string, readonly string[]>> = {
    "This scenario needs the enabled AdSense loader and its document navigation policy.": ["adsense"],
    "This scenario runs only in a lane where no advertising provider renders.": ["ordinary"],
    "This scenario runs with NEXT_PUBLIC_ADSENSE_ENABLED=true and a non-production VERCEL_ENV in both build and runtime.": ["preview"],
    "This scenario runs with the controlled AdSense-only production build.": ["adsense"],
    "Requires a lane in which AdSense does not render (same-document App Router navigation)": ["ordinary"],
    "Requires a lane in which AdSense does not render on tools": ["ordinary"],
    "Needs a lane that renders AdSense on eligible tools.": ["adsense"],
    "Requires a support-enabled build with AdSense requested": ["support-providers"],
    "Skipped so a test never sends through a configured provider or a remote deployment.": ["ordinary"],
    "The report trigger exists only in a support-enabled build.": ["support-only", "support-providers"],
    "This scenario runs in a lane where AdSense does not render.": ["ordinary"],
    "The ads-enabled lane is run against its dedicated, intercepted production server.": ["discovery-enabled"],
    "The controlled production telemetry lane uses the configured test endpoint.": ["discovery-enabled"],
    "Set M3_MEASURE_DIR to record a measurement": ["diagnostic"],
    "Requires the dedicated Windows OS sampler": ["v090-desktop-resources"],
    "Requires the dedicated desktop process sampler": ["v090-desktop-resources"],
    "Requires the isolated same-origin partial-body fixture": ["v090-loopback-faults"],
    "Requires the task-owned streamed loopback fixture.": ["v090-loopback-faults"],
    "Requires the retained enabled telemetry build": ["v090-enabled-telemetry"],
    "Requires the enabled OCR diagnostic transport": ["discovery-enabled"],
    "Only AdSense builds carry 'strict-dynamic'": ["adsense"],
    "'strict-dynamic' (AdSense builds) trusts scripts created by running script; covered by the injected-markup control and the recorded residual": ["ordinary"],
    "AdSense builds allow https: connections; the loopback control is http and stays blocked, but the lane is not representative": ["ordinary"],
};

/** The specification that drives each utility's own controls in a browser. */
export const TOOL_JOURNEY: Readonly<Record<string, string>> = {
    "merge-pdf": "pdf-page-copy", "split-pdf": "pdf-page-copy", "images-to-pdf": "images-to-pdf", "pdf-to-image": "pdf-to-image",
    "compress-pdf": "compress-pdf", "slugify": "tool-content-accessibility", "length-converter": "tool-content-accessibility",
    "weight-converter": "tool-content-accessibility", "html-text-extractor": "tool-content-accessibility", "calculator": "calculator-offline",
    "time-arithmetic": "calculator-time-guides", "image-resizer": "image-resizer", "image-compressor": "image-compressor",
    "image-converter": "image-converter", "heic-converter": "heic-converter", "json-formatter": "json-formatter",
    "word-character-counter": "word-character-counter", "qr-code-generator": "qr-code-generator", "password-generator": "v050-developer-text-tools",
    "uuid-generator": "v050-developer-text-tools", "base64-encoder-decoder": "v050-developer-text-tools", "url-encoder-decoder": "v050-developer-text-tools",
    "jwt-decoder": "v050-developer-text-tools", "regex-tester": "v050-worker-runtime", "hash-generator": "v050-developer-text-tools",
    "text-diff": "v050-developer-text-tools", "markdown-to-html": "v050-developer-text-tools", "timestamp-date-converter": "v060-timestamp-date-converter",
    "age-calculator": "v060-age-calculator", "percentage-calculator": "v060-percentage-calculator",
    "temperature-converter": "v070-temperature-converter", "volume-converter": "v070-volume-converter", "area-converter": "v070-area-converter", "speed-converter": "v070-speed-converter", "data-storage-converter": "v070-data-storage-converter",
    "pressure-converter": "v080-pressure-converter",
    "energy-converter": "v080-energy-converter",
    "power-converter": "v080-power-converter",
    "fuel-economy-converter": "v080-fuel-economy-converter",
    "angle-converter": "v080-angle-converter",
    "exif-viewer-remover": "v090-exif-metadata",
    "image-to-text": "v090-image-ocr",
    "background-remover": "v0110-background-removal",
    "mp4-to-mp3": "v090-mp4-to-mp3",
    "currency-converter": "v090-currency-converter",
};

/** Existing cases in the ordinary browser lane, keyed by public operation. */
export const OPERATION_JOURNEY: Readonly<Record<string, Readonly<Record<string, string>>>> = {
    "merge-pdf": { "combine": "Merge: real ordered local PDFs, keyboard controls, verified download and lifecycle" },
    "split-pdf": { "split": "Split: multiple ordered groups, overlap, verified individual downloads and invalidation" },
    "images-to-pdf": { "assemble": "Images to PDF: ordered local sources, real worker, independent rendered download and cleanup" },
    "pdf-to-image": { "render": "PDF to image: reordered PNG downloads, independent visible page identity, local lifecycle and service worker" },
    "compress-pdf": { "compress": "Compress PDF: equal/larger candidates have honest no-reduction state without download" },
    "slugify": { "slug": ": server guide, related links and working controls fit the viewport" },
    "length-converter": { "length": ": server guide, related links and working controls fit the viewport" },
    "weight-converter": { "mass": ": server guide, related links and working controls fit the viewport" },
    "html-text-extractor": { "extract": ": server guide, related links and working controls fit the viewport" },
    "calculator": { "arithmetic": "warmed controlled Calculator edits, evaluates, clears and recovers offline without navigation" },
    "time-arithmetic": { "duration": "time-arithmetic: documented examples and validation match the running tool" },
    "json-formatter": { "format": "formats, minifies, rejects invalid JSON, copies and resets locally" },
    "word-character-counter": { "count": "counts live, resets, stays local and fits the viewport" },
    "qr-code-generator": { "generate": "starts disabled, generates a visible preview, resets and fits the viewport" },
    "password-generator": { "generate": "password controls invalidate output and copy only on request" },
    "uuid-generator": { "generate": "UUID generates canonical v4 identifiers in single and batch mode" },
    "base64-encoder-decoder": { "encode-decode": "Base64 preserves UTF-8 and a leading BOM in both alphabets" },
    "url-encoder-decoder": { "encode-decode": "URL conversion keeps literal plus and never navigates to submitted URLs" },
    "jwt-decoder": { "inspect": "JWT inspects token-preserving JSON and rejects encrypted format and over-limit parts" },
    "regex-tester": { "match": "the production Regex worker returns offsets and captures" },
    "hash-generator": { "digest": "hashing verifies all three SHA digests and invalidates on algorithm change" },
    "text-diff": { "compare": "Text Diff renders a populated comparison with accessible change labels" },
    "markdown-to-html": { "convert": "Markdown and HTML conversion switches direction, copies source, and recovers from errors" },
    "timestamp-date-converter": { "convert": "converts the documented examples in both directions and both units" },
    "age-calculator": { "age": "calculates the documented examples, completed periods and the next birthday" },
    "percentage-calculator": { "percentage": "calculates the documented example for every calculation type with its formula" },
    "temperature-converter": { "temperature": "converts exact values and discloses rounding only for repeating results" },
    "volume-converter": { "volume": "converts exact values, keeps US liquid and Imperial apart and discloses rounding only for repeating results" },
    "area-converter": { "area": "converts exact values by squared length factors and discloses rounding only for repeating results" },
    "speed-converter": { "speed": "converts the defining reference values exactly and discloses rounding only for repeating results" },
    "data-storage-converter": { "storage": "converts decimal, binary, fractional and very large values exactly and never shows a rounding notice" },
    "pressure-converter": { "pressure": "converts the defining reference values exactly and discloses rounding only for repeating results" },
    "energy-converter": { "energy": "converts positive, negative and zero values exactly and discloses rounding only for repeating results" },
    "power-converter": { "power": "converts positive, negative and zero values exactly and discloses rounding only for repeating results" },
    "fuel-economy-converter": { "economy": "converts through the reciprocal and linear paths, exactly where the expansion ends and rounded otherwise" },
    "angle-converter": { "angle": "shows exact rational results in full, with no notice and no approximation marker" },
    "exif-viewer-remover": { "inspect-remove": "A-I01 A-I03 A-E2E02 reads known camera and GPS values using the packaged worker and serves the exact notice" },
    "image-to-text": { "recognize": "B-E2E02 independently scores B01/B02 and reports B03/B04/B05/B08 individually" },
    "mp4-to-mp3": { "extract": " native selected audio, verified download and worker cleanup" },
    "currency-converter": { "exchange": "B4-R3 Currency held defaults and delayed native clipboard completion" },
    "image-resizer": {
        frame: "I09-T01/T02 checks padding alpha, constrained geometry and centimeters at 300 DPI",
        variants: "I09-T01/T03 advanced PNG geometry and verified ordered ZIP match individual downloads",
    },
    "image-compressor": {
        quality: " native encoding reduces actual bytes and preserves dimensions",
        target: "I10-T02 verified byte target keeps dimensions locked until smaller dimensions are allowed",
        compare: "I10-T03 compares JPEG, WebP and AVIF with actual signatures, dimensions and alpha",
        batch: "I10-T04 batches duplicate names and a corrupt image, then verifies successful-only ZIP contents",
    },
    "image-converter": {
        common: ": native MIME, dimensions, transparency and download",
        trace: "I08a extended ",
        svg: "I08a extended ",
        ico: "I08a extended ",
        bmp: "I08a extended ",
        avif: "I08b cancels the active AVIF worker and releases URLs on reset and exit",
        "gif-frames": "I08c animated GIF uses a worker and downloads verified ordered PNG frames",
        "gif-animated": "I08d creates an animated GIF from ordered still images",
        "gif-static": "I08d creates and downloads a one-frame static GIF",
        "animation-interchange": " publishes an independently verified download",
        "tiff-pages": "B5 T81 T83 T86 extracts independently verified TIFF pages and ordered ZIP",
        "tiff-single": "B6 T105 creates single-page TIFF downloads from JPEG and transparent PNG",
        "tiff-multipage": "B6 T105 downloads reordered mixed TIFF and reopens it for exact PNG extraction",
        "animation-frames": " preserves original frame numbering and ordered PNG ZIP pixels",
        "video-clip-gif": "B7 T121 renders and downloads a near-limit 720p clip",
    },
    "heic-converter": {
        single: " inspection, conversion, download and containment",
        batch: "HEIC batch verifies WebP downloads and ordered ZIP members across a corrupt source",
    },
    "background-remover": {
        cutout: "editable inference, keyboard edit, undo and framing export reuse one actual model run",
        mask: "editable inference, keyboard edit, undo and framing export reuse one actual model run",
        batch: "automatic framed batch packages selected verified results from two different sources",
    },
};

/** Commands a hosted workflow must run. `${{ matrix.lane }}` covers the configured lanes in the provider matrix. */
export const REQUIRED_HOSTED_COMMAND: readonly string[] = [
    "npm run typecheck", "npm run lint", "npm run test --if-present", "npm run test:security", "npm run build", "npm run test:e2e", "npm run test:e2e:telemetry",
    "npm run test:e2e:lane -- support-only", "npm run test:e2e:lane -- ${{ matrix.lane }}", "npm run test:e2e:transition",
    "npm run test:support-db", "npm run test:support-e2e", "npm run test:observability-db", "npm run test:container",
    "npm --prefix dashboard run verify", "npm --prefix dashboard run test:runtime", "npm --prefix dashboard run test:visual",
    "npm --prefix reporting run verify", "npm --prefix reporting run test:runtime", "npm --prefix reporting run test:permissions",
];

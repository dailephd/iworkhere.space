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
    "This scenario needs the enabled AdSense loader and its document navigation policy.": ["adsense", "coexist"],
    "This scenario runs only in a lane where no advertising provider renders.": ["ordinary"],
    "This scenario runs with NEXT_PUBLIC_ADSENSE_ENABLED=true and a non-production VERCEL_ENV in both build and runtime.": ["preview"],
    "This scenario runs with the controlled AdSense-only production build.": ["adsense"],
    "TinyAdz renders its own advertising areas on the catalog routes this scenario visits.": ["ordinary"],
    "Requires a lane in which AdSense does not render (same-document App Router navigation)": ["ordinary"],
    "Requires a lane in which AdSense does not render on tools": ["ordinary"],
    "Needs a lane that renders AdSense on eligible tools.": ["adsense"],
    "Requires a lane in which TinyAdz does not render": ["ordinary"],
    "Requires a support-enabled build with both advertising providers requested": ["support-providers"],
    "Requires a loopback production build with both providers requested": ["coexist"],
    "Requires a loopback production build with TINYADZ_MODE=demo": ["tinyadz-demo"],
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
    "Requires the controlled TinyAdz demo build": ["tinyadz-demo"],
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
    "background-remover": "v090-background-removal",
    "mp4-to-mp3": "v090-mp4-to-mp3",
    "currency-converter": "v090-currency-converter",
};

/** Commands a hosted workflow must run. `${{ matrix.lane }}` covers the configured lanes in the provider matrix. */
export const REQUIRED_HOSTED_COMMAND: readonly string[] = [
    "npm run typecheck", "npm run lint", "npm run test --if-present", "npm run build", "npm run test:e2e", "npm run test:e2e:telemetry",
    "npm run test:e2e:lane -- support-only", "npm run test:e2e:lane -- ${{ matrix.lane }}", "npm run test:e2e:transition",
    "npm run test:support-db", "npm run test:support-e2e", "npm run test:observability-db", "npm run test:container",
    "npm --prefix dashboard run verify", "npm --prefix dashboard run test:runtime", "npm --prefix dashboard run test:visual",
    "npm --prefix reporting run verify", "npm --prefix reporting run test:runtime", "npm --prefix reporting run test:permissions",
];

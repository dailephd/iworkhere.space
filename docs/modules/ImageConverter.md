# Image Converter

Extended formats belong to the [v0.11.0 release](../project-status.md#v0110-image-conversion-and-photo-preparation). Still AVIF decode uses the browser. Encoding uses the pinned single-thread `@jsquash/avif 2.1.1` worker with output verification. Animated AVIF and unqualified container variants are refused.

Catalog search and public guidance distinguish common still-image conversion from SVG tracing and rasterization, ICO creation and frame extraction, BMP conversion, and qualified AVIF conversion. The tool registry owns the operation names and availability conditions. The guide companion explains the source-dependent choices.

## Extended formats

Basic conversion remains the default. Extended formats uses local, signature-based
inspection for still JPEG, PNG, WebP, static SVG, PNG-backed ICO and two BMP layouts.
Choose an ICO frame explicitly. BMP supports padded RGB24 and sRGB BITMAPV4
RGBA32 with explicit masks. RGB24 and JPEG take an opaque background. ICO output
uses selected PNG frame sizes with transparent padding. SVG sources render each ICO
size independently and take explicit pixel dimensions for ordinary raster output.

The static SVG subset accepts geometric shapes, groups and literal presentation
attributes. It excludes executable content, external references, CSS, fonts,
embedded images, filters and animation. PNG and JPEG tracing uses local
ImageTracerJS on a short-lived worker. It produces an approximation with real
geometric paths. Color count sets the palette size. Noise and smoothing affect
geometry and transparency can be approximated. The historical R7 browser evidence below predates AVIF.

Extended mode uses the 25 MiB source and 30 MP raster limits. It accepts at
most 20 ICO entries and verifies supported PNG frames independently. SVG input
also has a markup complexity limit. Tracing accepts up to 262,144 source pixels
and displays a resource error if a source exceeds that envelope. A seeded
512 × 512 trace and a separate 40,000-shape SVG parser case were exercised in
headless Chromium. Larger raster dimensions remain subject to native allocation.

The isolated desktop and mobile browser suites verify all 18 extended pairs by
reading actual downloads. The fixtures cover ICO frame order and selection,
RGB24 rows, explicit V4 alpha masks, and independently rendered SVG geometry.
The original six Basic conversion pairs remain covered by the same suites.

## Contract

JPG / PNG / WebP Converter is a client-only, offline image tool registered at
`/tool/image-converter`. It accepts one local JPEG, PNG or WebP, using actual
encoded signatures rather than the filename or declared MIME. Source validation,
inspection, decoding, metadata labels, byte formatting and basename extraction
reuse `imageFile.ts` and `imageFile.client.ts` unchanged. Limits are 25 MiB and
30 megapixels. Files and file metadata never enter query state, storage, logs,
analytics or application requests.

## Pure rules: imageConverter.ts

Output options follow JPEG, PNG, WebP order after removing the source format.
Defaults are JPEG → PNG, PNG → JPEG, WebP → JPEG. All six distinct pairs are
accepted; same-format pairs are rejected with a request to select another format.
JPEG and WebP target Quality is an integer from 10 to 100 in steps of 5,
default 90, passed to the browser as quality / 100. PNG has no quality requirement
or control. JPEG requires white flattening; PNG and WebP retain alpha.
Filenames use the shared basename plus `-converted` and canonical jpg/png/webp
extension, with the shared `image` fallback.

## Browser encoder: imageConverter.client.ts

Validate the source size, encoded source format, pair and applicable Quality.
Decode through ImageFile, validate decoded dimensions, allocate an off-DOM
same-size canvas, acquire a 2D context, fill the full canvas solid white
`#ffffff` for JPEG, then draw the bitmap. Encode with the exact target MIME;
PNG receives no quality argument. Reject null, empty or MIME-mismatched output.
Always close the bitmap and release the canvas backing memory in finally.
No resizing or metadata transfer is performed. Metadata preservation is not
guaranteed.

## Local UI: ImageConverterTool.tsx

States are idle, selected, processing, success, validation failure and processing
failure. Source information and preview precede Conversion settings. Show only
the other two output formats and conditional Quality. Convert image requires an
explicit action; duplicate active submissions are prevented. Results show source
and output format, dimensions, byte sizes, preview and Download converted image.
Byte differences are not compression savings. The existing semantic surfaces,
tokens and natural document flow are retained.

New selection clears errors/results, resets Quality to 90, detects the source
and establishes its deterministic default. Output changes retain Quality;
output/quality changes clear and revoke results without reconversion. Reset
clears the native input and selection. Generation tokens invalidate work on
replacement, Reset and unmount; stale completions never adopt results or emit
telemetry. The tool owns at most one source URL and one result URL, revoking
them on replacement, Reset and unmount and revoking results on settings changes.
Each current successful conversion emits exactly one tool_executed event with
only toolId and slug image-converter. Opening telemetry remains in ToolClientFrame.

## Operation feedback

Same-format conversion asks for a different output format. Canvas failure
identifies conversion. Null, empty or MIME-mismatched output is rejected with
the requested target format and Reset/other-format/current-browser actions.
Unknown errors identify reading/converting. Shared source feedback follows
ImageFileProcessing; cancellation and stale work show no alert.

## Validation and acceptance

Pure tests cover options, defaults, all six pairs, same-format rejection,
Quality, transparency policy and filenames. Component tests cover safe telemetry,
failure, stale completion and settings invalidation. Real desktop/mobile Chromium
tests decode all six outputs, verify exact MIME, dimensions and downloaded bytes,
prove alpha preservation and near-white JPEG flattening, MIME fallback failure,
resource errors, URL cleanup, privacy and stale bitmap cleanup. The actual completed
mobile workflow must exceed 844px, use document scrolling, keep main/workspace
overflow untrapped, and reach the footer by window scrolling. Both viewports must
have no horizontal overflow. Observer protects the accepted Compressor structure;
no supplementary Observer scroll gate applies. Resizer, Compressor, discovery
and all inherited validation remain required.

No HEIC, dependency, server conversion, batch processing or generic image framework.

## Delivery 2 presentation contract

Reuse the approved Resizer grammar: 280–320px source/settings track beside a flexible preview/result stage at desktop; mobile source, preview, settings, and result actions stack logically. Local source/result previews preserve actual aspect ratio. Existing semantic palette/material classes provide the six-palette Light/Dark/System modes and fixed-dark One Dark; no new shared processing/state owner. Errors, limits, quality/transparency behavior, downloads, cancellation and URL/worker lifecycle remain unchanged. HEIC source composition remains local.

## AVIF in Extended formats (R8)

AVIF input is available for the qualified still-image layout and decodes in
the browser to normalized 8-bit sRGB RGBA. It can be converted to PNG, JPEG,
or WebP at the original dimensions. PNG is the default. JPEG uses the
selected opaque background. The input preview is generated from decoded
pixels. AVIF sequences, collections, transforms, crop, embedded profiles, and
unqualified color or bit-depth metadata are refused before decoding. Source
metadata is discarded. AVIF input is limited to 25 MiB and 30 megapixels.

AVIF output uses a dedicated local encoder worker where available. JPEG, PNG,
and WebP retain their existing default targets. AVIF quality is an
encoder-specific setting from 10 to 100 in steps of 5, with a default of 90.
The encoder uses 8-bit RGB-normalized input, 4:4:4 chroma, and separate
full-quality alpha encoding. Compare quality within the same encoder.
Encoding is limited to 2,073,600 pixels and 1,920 pixels on either axis.
The download becomes available only after container and independent browser
pixel readback. The preview uses verified PNG bytes. Basic conversion and
other tools retain their existing format lists.

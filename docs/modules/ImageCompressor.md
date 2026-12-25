# Image Compressor

Advanced modes belong to the [v0.11.0 release](../project-status.md#v0110-image-conversion-and-photo-preparation). The lossless PNG fallback is qualified. Lossy palette optimization remains deferred.

Batch 4 preserves this behavior and delegates identical source presentation to
`component/tool/image/ImageSourcePanel.tsx` (see `ImageSourcePanel.md`). The
Compressor still owns selection, state, URLs, generations, controls, results,
telemetry and its encoder. The independent Batch 3 extraction evidence below
remains historical source-file evidence.

Image Compressor is a browser-only, offline tool at `/tool/image-compressor`. Its registered state policy is `persist: none`, `shareableQuery: false`. It accepts JPEG, PNG and WebP by encoded signature, independently of filename or declared MIME. JPEG uses SOI bytes, PNG its eight-byte signature, and WebP RIFF plus WEBP markers.

## Advanced modes

**Quality** opens the existing single-file compressor. **Target size** checks
verified browser encodings against a maximum number of bytes. It keeps the
chosen format throughout the search. Dimensions are locked by default. When
smaller dimensions are allowed, the tool tries the original size first, then
75%, 50%, 35% and 25% of the source dimensions. Within each size it tries quality
100 down to the selected minimum in steps of five for JPEG and WebP. PNG starts
with a native encoding at each size. An over-target native PNG can be followed
by the optional lossless optimization at the same dimensions. A target failure reports the smallest
verified attempt from this search and offers no download.

**Compare formats** processes the same still image as native JPEG and WebP.
Both use the selected nominal quality and retain the source dimensions. The
results show actual bytes and dimensions. JPEG flattens transparency onto
white. JPEG and WebP quality values are encoder settings, and equal values do
not establish equal visual fidelity. R8 adds the AVIF comparison described below.

**Batch** accepts up to 20 local files and 25 MiB of combined input data.
Choose one target format and either Quality or Target size for the batch.
Files are processed in selection order. The batch retains at most 25 MiB of
verified outputs. In Batch Quality, equal or larger encodings show a
no-reduction result and are excluded from downloads. A Target size result
can be downloaded when it meets the target, even if it is larger than the
original. The verified ZIP contains the eligible outputs in order. Confirm
the successful-only download when a batch is partial or cancelled.

Advanced modes require a verified still JPEG, PNG or WebP and re-encode from
normalized source pixels. File details and outputs stay local. Changing the
mode, file selection or settings invalidates results. Explicit cancellation
keeps already verified eligible results for the current batch.

## Source and processing in Quality mode

Reject empty files and files exceeding 26,214,400 bytes (25 MiB). Decode with `createImageBitmap`, validate positive integer dimensions and at most 30,000,000 pixels before allocating a canvas. Close every bitmap after inspection or processing. Use an off-DOM 2D canvas at exactly the source dimensions, draw the source, and encode the detected original format. Release the canvas backing memory after encoding. No decoder, PNG codec, worker, server or upload is involved. Metadata preservation is not guaranteed.

JPEG and WebP expose Quality from 10 to 100 in steps of 5, initially 80. Encoding uses quality / 100. Lower quality usually reduces bytes but may reduce fidelity. PNG has no quality control or encoder quality parameter: it uses lossless native browser re-encoding, which cannot reduce every PNG.

## Outcomes

Compare actual source File bytes and encoded Blob bytes. Only outputBytes < inputBytes is a reduced result. Calculate bytesSaved = inputBytes - outputBytes and percentSaved = bytesSaved / inputBytes * 100. Show unchanged dimensions, detected format, source/output sizes, actual savings, a preview and `Download compressed image`, headed `Compressed image ready`.

An equal or larger candidate is a successful encoding with reduced = false, not a processing error. Show source and candidate sizes and a clear no-reduction message. Retain no candidate Blob URL and offer no download. Suggest lower quality for JPEG/WebP; explain native PNG limitations for PNG.

Download names are `<basename>-compressed.<extension>`, stripping only the final source extension and using `image` when the trimmed basename is empty. Canonical extensions are jpg, png and webp. Preview and download share the same output URL.

## Quality-mode lifecycle and shared privacy

The component owns selection, controls, previews, errors and the idle/selected/processing/success/validation failure/processing failure state family. It owns at most one source URL and one reduced-result URL. Revoke lost ownership on replacement, Quality changes invalidating output, Reset and unmount. Quality changes never automatically encode. Duplicate active submissions are blocked.

New selection invalidates async generations, clears/revokes previous state, restores Quality 80, validates and establishes source information and preview. Reset additionally clears the native file input. Unmount invalidates async work. An obsolete generation cannot adopt a selection/result or emit successful execution telemetry; processing still closes its temporary resources.

Filename and other source information appear only in local UI. Never use query state, storage, logging, analytics metadata or network requests for file information. Display: `Processed locally in your browser. Your image is not uploaded.`

ToolClientFrame owns opening telemetry. Each current valid completed encoding, including no reduction, emits exactly one `tool_executed` through trackEvent with only toolId and slug: image-compressor. Validation, decode and processing failures emit no successful execution event.

Advanced operations report one attempt and at most one outcome per submission.
An eligible verified output counts as success. Cancellation leaves the accepted
current results available without reporting execution success. Editing or
replacing an input revokes its result URLs, and native work drains before a new
advanced operation begins.

### Lossless PNG optimization

Target size and Batch Target size offer **Try lossless PNG optimization**
when PNG is selected. The option starts checked and can be disabled to retry
with native PNG alone. A qualifying native PNG ends the search before the
optimizer starts. Each optimizer invocation encodes one frame in a dedicated
worker using UPNG's exact-pixel mode. Its output must pass browser PNG
readback and exact comparison of all normalized 8-bit sRGB RGBA values at
the same dimensions. Canvas normalization can change fully transparent RGB
or RGB precision at low alpha. The output preserves the normalized pixels.
Source metadata, color profiles and original compressed bytes are outside
that guarantee.

The worker receives an owned pixel buffer. Cancellation terminates the worker
and prevents publication. If the fallback cannot be encoded or verified,
the tool reports an operation failure and offers a native-only retry through
the checkbox. An over-target candidate contributes its actual size to the
smallest verified attempt. Only explicitly enabled resize choices can change
dimensions. Quality and Compare formats retain their existing encoders.

## Errors and accessibility

Recoverable UI feedback covers empty/oversized/unsupported/corrupt sources, invalid dimensions or pixel area, invalid quality, missing canvas context, failed encoding and wrong output MIME. Canvas failures identify compression; encoding failures name the detected
format. Quality feedback states 10–100 in steps of 5. Unknown failures identify
reading/compressing and suggest Reset. No reduction remains a successful outcome,
not an error. See ImageFileProcessing for shared source feedback. Never expose
raw exceptions or send file metadata to logs. Expected failures stay in the tool; unexpected React failures remain owned by ToolErrorBoundary.

Label file and Quality inputs, Compress image and Reset buttons, previews and download. Blocking feedback uses role=alert. Use existing semantic surfaces/tokens and natural document scrolling, with contained previews and reachable actions/footer at desktop and mobile sizes.

## Evidence and sharing boundary

Pure tests cover signatures, size/dimension boundaries, quality, savings and filenames. Real Chromium tests prove JPEG/WebP quality-60 reduction, native PNG reduction and transparency, unchanged dimensions, no reduction, downloads, quality invalidation, stale operations, URL cleanup, privacy and responsive behavior. Existing Resizer and application regressions remain required.

Advanced tests cover exact byte targets, locked and reduced dimensions, real
JPEG and WebP alpha behavior, ordered batch archives, and cancellation during
compression and ZIP preparation. Desktop and mobile Chromium decode downloaded
files and compare archived members with their individual downloads.

Lossless PNG acceptance compared the complete downloaded raster with an
independent decoder for the four-color, opaque-detail and continuous-alpha
fixtures, including low alpha. A 6,000-byte target accepted the 5,979-byte
four-color result, and 5,000 bytes produced no download at locked dimensions.
The browser checks also exercised a 30-megapixel fixture, worker transfer and
termination, and retention of completed batch outputs on cancellation.

Implement the Compressor independently before comparing it with Resizer. Only proven equivalent source-file primitives may move to imageFile.ts and imageFile.client.ts after a separate ImageFile specification. UI, state, URL ownership, tokens, telemetry, actions and operation-specific canvas encoding remain local. Converter and HEIC are excluded.

The passing independent implementations confirmed all ten authorized source
concerns equivalent. They now use [ImageFile](ImageFile.md); imageCompressor.ts
retains quality, savings and filename rules, and imageCompressor.client.ts
retains the operation-specific same-size encoder. Lifecycle, operation controls
and result UI remain in ImageCompressorTool.tsx. Only identical source
presentation delegates to the presentation-only ImageSourcePanel.

## Delivery 2 presentation contract

Reuse the approved Resizer grammar: 280–320px source/settings track beside a flexible preview/result stage at desktop; mobile source, preview, settings, and result actions stack logically. Local source/result previews preserve actual aspect ratio. Existing semantic palette/material classes provide the six-palette Light/Dark/System modes and fixed-dark One Dark; no new shared processing/state owner. Errors, limits, quality/transparency behavior, downloads, cancellation and URL/worker lifecycle remain unchanged. HEIC source composition remains local.

## AVIF comparison (R8)

Compare formats can encode a third candidate, AVIF, after JPEG and WebP.
All three use the original dimensions and selected nominal quality. AVIF uses
the isolated encoder and browser readback shared with Extended Converter.
AVIF preserves qualified alpha and reports output bytes and savings from the
verified download. If AVIF is unavailable for the current runtime or image
size, the JPEG and WebP downloads remain available. AVIF encoding is limited
to 2,073,600 pixels and 1,920 pixels on either axis. Target size, Batch, and
legacy compression keep their existing format controls.

# Image Converter

Extended formats belong to the [v0.11.0 release](../project-status.md#v0110-image-conversion-and-photo-preparation). Still AVIF decode uses the browser. Encoding uses the pinned single-thread `@jsquash/avif 2.1.1` worker with output verification. Animated AVIF and unqualified container variants are refused.

Catalog search and public guidance distinguish common still-image conversion from SVG tracing and rasterization, ICO creation and frame extraction, BMP conversion, and qualified AVIF conversion. The tool registry owns the operation names and availability conditions. The guide companion explains the source-dependent choices.

Animation and Multipage images are part of the unreleased v0.12.0 implementation.
The published application baseline is v0.11.1.

## Animation

Choose Animation, then Inspect / extract animation to open a local GIF, APNG or animated WebP. The source panel shows the logical canvas, frame count and one-cycle duration. Select a numbered frame to
see the full composed canvas, its encoded delay, and the loop mode. Export the
displayed frame as `<basename>-frame-0001.png`, or choose an inclusive range
and download an ordered PNG ZIP such as `<basename>-frames-0001-0020.zip`.

Animation accepts signature-identified GIF87a and GIF89a with at least two
image frames, square pixels, and valid color tables. Each LZW stream starts with
a clear code, expands to the exact frame area, and ends with an end code.
The GIF trailer ends the file.
Frames can use global or local palettes, transparency, and interlacing.
Disposal 0 and 1 retain the display, disposal 2 restores the frame rectangle
to the logical background, and disposal 3 restores the pre-frame canvas.
The logical background comes from the global palette. It is transparent when
there is no global palette, or when a frame using that palette marks the
background index as transparent. This rule uses the first frame for canvas
initialization and the disposing frame for disposal 2.

Delays are kept in centiseconds and displayed as exact milliseconds, including
zero. A GIF with no loop extension plays once. A NETSCAPE2.0 value of zero
means infinite looping. Positive values count repeats after the initial play.
The extractor rejects unsupported rendering and application extensions,
invalid palette references, and incomplete containers.

Limits are 25 MiB of source data, 1,920 pixels per axis, 2,073,600 canvas
pixels, 120 frames, 30,000,000 cumulative displayed pixels, and 120,000 ms
per encoded cycle. ZIP export accepts up to 20 frames with 25 MiB of retained PNG
member bytes. Frames are composed and exported sequentially in a local browser
worker and raster pipeline. PNG verification reads the emitted format, dimensions,
and visible RGBA pixels. ZIP verification checks member names, order, byte
lengths, and digests. The tool publishes a download after the entire result
passes verification. Reset, replacement and mode changes release the previous
preview and download.

APNG accepts noninterlaced RGB8 or RGBA8, with untagged data interpreted as sRGB
or an explicit sRGB chunk. Other ancillary chunks and profiles are outside
the admitted subset. Admission checks chunk CRCs, frame sequence and placement,
and the inflated scanline extent and filter bytes before decoding. The default
PNG may be the first animation frame or a separate poster. A separate poster
stays outside the animation. The canvas starts transparent black. SOURCE and
OVER blending and NONE, BACKGROUND and PREVIOUS disposal are supported. See the [PNG Specification](https://www.w3.org/TR/png/).

Animated WebP accepts VP8 lossy or VP8L lossless frames, with VP8 ALPH or VP8L
embedded alpha. It supports offset rectangles, blending and overwrite, retain
and background disposal. The admitted animation background is transparent
black. Embedded profiles and extra metadata chunks are outside the admitted
subset. Both formats need at least two animation frames and native
`ImageDecoder` with animation tracks in module workers. APNG also needs native
deflate decompression. Still-image operations accept single-image sources. See the [WebP RIFF container](https://www.rfc-editor.org/rfc/rfc9649.html) and [WebCodecs image decoder](https://www.w3.org/TR/webcodecs/#imagedecoder).

Choose Create or edit animation to select 2–20 still JPEG, PNG or WebP files
in order, or edit an admitted animation with up to 120 source frames. Select
Animated GIF, APNG or Animated WebP for output. All pairwise conversions
between those formats are available for admitted inputs.
Still inputs must fit within 25 MiB combined. For different source dimensions,
choose explicit geometry that resolves every frame to the same output size.
The editable timeline preserves the original source frame inventory and extraction numbering.
Choose Create static GIF to encode exactly one still image as a GIF with no
loop extension or editable timing.

Use the timeline to select, move or remove a frame. New still-image frames
start at 100 ms. The editor retains the source’s exact centiseconds,
milliseconds, or APNG delay fraction until a frame is edited. An APNG
denominator of zero represents 100. GIF edits use 10 ms steps. APNG and WebP
edits use whole milliseconds. Export rounds GIF and WebP to the nearest unit,
with half cases rounded up. APNG uses the exact reduced fraction when it fits
and otherwise chooses the closest fraction using denominators 1000, 100, 10 or
1. If conversion changes timing, the editor shows the source and target cycles
and the maximum and total absolute frame delay changes. Export requires
confirmation of those changes. Both cycles must fit 120,000 ms.

Choose one play, a finite number of total plays or an infinite loop. GIF
stores positive repeats as total plays minus one, with at most 65,536 total
plays. WebP stores at most 65,535 total plays, and APNG stores at most
4,294,967,295. A loop value outside the target format’s range blocks export.
Preview shows each frame for at least 100 ms. Slow decoding can extend
preview timing. Export uses the encoded target delays.

Original preserves the geometry of equal-size sources. Resize sets exact
pixel dimensions and can link width and height for frames with a common aspect
ratio. Fit preserves each aspect ratio inside a bounding box. If the resulting
sizes differ, choose Resize, Crop or Pad instead. Crop fills the requested
canvas around a shared focal position. Pad fits each frame into the requested
canvas and fills the margins with transparency or a selected RGB color.
Prevent upscaling caps the fitted image size in Fit and Pad and rejects Resize
or Crop dimensions that require enlargement.

Imported animations are composited at their original logical size before geometry is
applied. Original preview and Transformed preview use the same frame order and
timing. Transformed preview shows the raster before encoding.
Original PNG and ZIP extraction uses the original composited frames.

Maximum colors sets a per-frame palette limit of 16, 32, 64, 128 or 256 entries.
The default is 256. Transparent frames reserve one entry. After geometry, alpha
below 128 becomes transparent and alpha of 128 or above becomes opaque. Colors
that fit the available palette remain exact. The completed result reports
dimensions, actual encoded bytes, largest encoded color table, whether
quantization occurred, measured RGB loss due to palette mapping, and any
binary-alpha changes. A lower palette limit can change visual detail and file
size. File size also depends on image content and compression.

Source and output must each meet the animation canvas and cumulative pixel
limits. Frames are transformed and encoded sequentially. A second decoder
checks the encoded structure, dimensions, frame order, timing, loop policy,
palette and displayed pixels before the exported GIF is available to preview or
download.

APNG output uses native deflate compression to encode full-canvas sRGB RGBA8
with the first frame as the default PNG, SOURCE blending and NONE disposal.
The emitted `.apng` uses `image/apng`. It retains all alpha levels and the
normalized RGBA values. Fully transparent pixels are compared without their
irrelevant RGB components. Native decoding and geometry can normalize source
color and alpha before encoding.

Animated WebP uses the browser’s native WebP encoder at quality 10–100, in
steps of five, with 90 as the default. It assembles validated frame image
chunks as full-canvas overwrite frames without disposal. The emitted `.webp`
uses `image/webp`. Each still-frame encode is independently decoded and
compared with its assembled animation frame. The result reports RGB encoding
loss against the transformed source separately from assembly fidelity. Browsers
can use lossy WebP at quality 100. Alpha is verified in both steps.

All animation outputs are capped at 25 MiB. Export creates a new container
from displayed frames with new timing and composition metadata.

The Graphics Interchange Format and GIF service mark are the property of
CompuServe Incorporated.

### Convert an MP4 clip to GIF

In **Animation**, choose **MP4 clip to GIF** and open a local video. Enter the
start and end in seconds with two decimal places. The start is included and the
end is excluded. Choose 2, 5, 10 or 20 frames per second. The default is 5 fps and
the first available interval of up to three seconds within the limits. **Prepare
clip** decodes the needed pictures and opens the existing timeline and playback.
Choose geometry, a GIF palette limit from 16 to 256 colors, and one play, a
finite total or an infinite loop. **Export GIF** verifies the file before offering
a preview and download. The default GIF loops indefinitely.

The supported subset is a nonfragmented, unencrypted ISO Base Media MP4 with one
`avc1` video track, one AVC configuration with IDR sync pictures, an identity
track transform and square pixels. The decoder path uses progressive 8-bit
4:2:0 limited-range BT.709 video. AVC primaries and transfer may be signaled as
BT.709 or unspecified when the browser reports BT.709 for the decoded pictures.
The original media stays local. An accompanying self-contained AAC track can be
present. GIF contains no audio. The browser needs worker WebCodecs with native
H.264 decoding. The app supplies the container parser and uses the browser’s
decoder.

Constant and variable rates and reordered pictures are supported within the
subset. Movie time maps directly to media time or through one rate-1 edit into
a valid media interval. Sampling picks the picture displayed at each requested
time. Repeated pictures retain separate output positions. The final frame uses
the remaining clip time, so the unedited GIF delays add up to the selected
interval. Reordering or removing frames or changing delays can change the
original timing or order. The preview uses a 100 ms minimum display time.
Individual GIF viewers can handle very short encoded delays differently.

Source limits are 25 MiB, 120 seconds, 7,200 video pictures, 1,920 pixels per
coded or displayed axis and 2,073,600 pixels per coded or displayed canvas. A
clip can span up to 30 seconds and must retain 2 to 120 output frames with at
most 30 million sampled pixels. Decoding can require up to 600 pictures and 240
million coded pixels, including pictures outside the clip needed to decode
selected pictures. Shorten the clip or choose a different interval if decoding
exceeds that limit. Lower the sampling rate or shorten the clip to reduce the
sampled area. Output geometry has its own canvas and cumulative area limits.
GIF output is capped at 25 MiB.

Sampling changes motion detail, geometry can change the size and framing, and
the GIF palette can reduce the available colors. Browser video decoding and
canvas normalization produce sRGB samples. The decoder worker closes after each
operation. The prepared clip retains bounded, verified-on-read PNG snapshots of
the sampled pictures for editing, playback and export. Reset, source replacement
and mode changes retire the clip and its preview and download URLs.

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

## Basic conversion UI

`ImageConverterTool.tsx` coordinates Basic, Extended, Animation and Multipage
images. This section describes Basic conversion. Mode changes unmount the old
workspace and wait for its pending work to retire before new processing starts.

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

## Multipage images

### Create TIFF

Choose **Create single-page TIFF** for exactly one still JPEG, PNG or WebP. Choose **Create multipage TIFF** to put 2–20 still images in one file. Preview sources, move pages up or down, and remove any you do not want. Each page keeps its normalized dimensions and aspect ratio. Animated PNG and WebP require still images to be exported first.

**Uncompressed** is the default. **Deflate (lossless)** uses zlib-compressed row-aligned strips with horizontal Predictor 2. The browser must support native compression and decompression streams for Deflate. Both options require browser raster decoding and module workers.

The output is little-endian classic TIFF with orientation 1 and unitless square pixels. All-opaque grayscale pages use BlackIsZero Gray8. Other opaque pages use RGB8. Pages with transparency use straight-alpha RGBA8. The writer preserves every normalized sample, including RGB values behind zero alpha when present in the normalized raster. Browser decoding, color conversion and canvas readback can change source samples, including RGB behind zero alpha in a source PNG. The output omits source metadata such as EXIF, ICC profiles and physical DPI.

The tool reads the TIFF back before making it available and verifies the actual page order, dimensions, sample format, compression and pixels. Preview the verified pages and download the TIFF. A single-page output uses the source basename with `-converted.tiff`. Multipage output uses `images-multipage.tiff`.

Inputs can total up to 25 MiB and the TIFF can be up to 25 MiB, including its directories, strip metadata and padding. The other limits are 8,192 pixels per axis, 12 million pixels per page, 30 million pixels across the document, 256 directory entries per page and 65,536 strips across the document. Files stay in your browser.

### Inspect and extract TIFF

Choose **Multipage images** to inspect a single-page or multipage classic TIFF. Click a numbered thumbnail to preview that page. Include one or more pages, then use **Move up** and **Move down** to set the export order. The first page is selected by default. Individual filenames use the original one-based page number, for example `scan-page-0003.png`. The ZIP, `scan-pages.zip`, follows the chosen order and contains those same filenames.

Supported TIFFs use version 42, either byte order, top-level page directories, and chunky strips. Samples are unsigned 8-bit BlackIsZero or WhiteIsZero grayscale, RGB, or RGB with one explicitly unassociated alpha channel. The converter accepts uncompressed strips, PackBits, TIFF LZW, and zlib-wrapped Deflate (compression 8). LZW and Deflate also accept horizontal Predictor 2. TIFF orientations 1–8 are applied as pixel permutations. Page sizes may differ. Unprofiled samples are interpreted as sRGB.

BigTIFF, tiled and separate-planar layouts, profiles, unrecognized or image-affecting tags, auxiliary directories, RAW variants, associated alpha and other compression or color interpretations are outside this subset. Compression 32946 is outside the admitted subset. The converter checks page directories and rejects overlapping storage and metadata extents before listing pages. It decodes strip contents when it reads a page.

PNG retains normalized RGBA samples, including straight alpha, and reads them back before publishing a download. JPEG is lossy and composites transparency onto the selected opaque background. WebP preserves alpha in browsers with compatible encoding, and color can change at any quality. JPEG and WebP quality ranges from 10 to 100 in steps of 5 and defaults to 90. TIFF metadata is omitted.

Source limits are 25 MiB, 20 pages, 8,192 pixels per axis, 12 million pixels per page and 30 million pixels across the document. A page can contain up to 256 IFD entries and the source can contain up to 65,536 strips. A set of extracts can retain up to 25 MiB of member bytes and a ZIP can contain up to 20 members. TIFF is inspected and decoded in a local worker. PNG and Deflate use browser compression streams. JPEG and WebP use browser raster codecs. Files and output stay in the browser.

# Image Resizer

The Advanced variant controls below belong to the [v0.11.0 release](../project-status.md#v0110-image-conversion-and-photo-preparation). Basic remains the default.

## Ownership and scope

Batch 4 delegates only identical source presentation to the presentation-only
`component/tool/image/ImageSourcePanel.tsx` (see `ImageSourcePanel.md`). The
Resizer keeps all selection/state, URL ownership, generations, controls,
results, telemetry and operation logic below.

`src/module/tool/image/ImageResizerTool.tsx` owns local React state, selection,
previews, actions, recoverable feedback and object URLs. `imageResizer.ts` owns
target-dimension, ratio and filename rules. `imageResizer.client.ts`
owns operation-specific off-DOM canvas resizing. Proven common source signatures,
limits, formatting, decode and inspection are owned by `imageFile.ts` and
`imageFile.client.ts`, specified in [ImageFile](ImageFile.md). The existing
registry, server tool/category routes, ToolClientFrame and ToolErrorBoundary
remain the routing, lifecycle and unexpected React failure owners.

This tool resizes one local JPEG, PNG or WebP in Basic resize or creates multiple
versions in optional Advanced resize. Both modes keep the identified source format.
The functional canvas stays off-DOM. Processing uses the browser's built-in image APIs.

## Pilot presentation

The visual pilot keeps source selection and settings in a compact desktop column
beside a flexible preview/result stage. The stage shows an instruction when idle,
the selected source while selected or processing, and the actual resized output
after success. Result metrics and download remain actual output data. On mobile,
source selection, preview, settings/action and result information stack in that
order. `ImageSourcePanel` receives `showPreview={false}` only to avoid duplicating
its small preview; the Resizer locally presents the same owned URL in its stage.
This Delivery 1 presentation is visually approved by the user on 2026-10-03 and does not change processing or
lifecycle contracts.

## Validation and processing

Actual initial bytes are authoritative: JPEG SOI, PNG's eight-byte signature,
or RIFF plus WEBP. Names, extensions and declared MIME (including image/jpg) do
not override detected encoding. Selection clears previous selection/result and
invalidates asynchronous work before validating a nonempty file, at most
26,214,400 bytes (25 MiB), supported signature, browser decodability, positive
integer dimensions and at most 30,000,000 source pixels.

Native `createImageBitmap()` decodes the image. Selection retains only the File
and dimensions, never an idle bitmap. Resize validates positive, finite integer
target width and height and a target area no larger than 30,000,000 pixels before
allocating a canvas. It decodes again, enables high-quality smoothing, draws at
exact target dimensions and encodes a Blob. Every bitmap is closed in a finally
path, and temporary canvas backing memory is released after encoding.

Output preserves detected format: JPEG/image/jpeg/.jpg, PNG/image/png/.png and
WebP/image/webp/.webp. JPEG and WebP use fixed encoding quality 0.92; PNG receives
no lossy quality parameter. There are no compression claims. Metadata preservation
(EXIF, ICC profiles, comments or other ancillary metadata) is not guaranteed.

## Interaction and local state

### Advanced resize

Choose **Advanced resize** to configure up to 20 variants of the selected image.
Resize uses exact independent axes, Fit uses a bounding box, Crop fills the
target box around the selected focal point, and Pad creates the exact box with
transparent or solid margins. Solid padding affects the margins only. JPEG
output flattens transparency onto white. **Prevent upscaling** constrains each
operation. Inches and centimeters use DPI to calculate pixels. The DPI setting
does not write print-resolution metadata.

The plan shows actual output dimensions and any crop rectangle or padding.
Advanced processing validates the source container as a single image and
decodes one normalized frame for the batch. Animated or ambiguous inputs
can still use the existing Basic resize behavior. Variants run in order, using
one transformed frame at a time. Each output is independently decoded to verify
its format and dimensions. Metadata preservation is not guaranteed.

Use **Download variant N** for a verified individual result, or select successful
variants and use **Download ZIP**. The ZIP uses uncompressed STORE entries with
verified names, contents and order. A failed or cancelled batch keeps previously
verified individual results. Confirm **Download successful variants only** before
packaging a partial or cancelled batch. The batch retains at most 25 MiB of
verified member bytes. The ZIP can also contain its checked directory overhead.

Editing settings, switching modes, choosing a different source, or resetting
invalidates the previous advanced results and revokes their URLs. Explicit
cancellation keeps the current source and already verified items. Download
preparation stays local and may finish a native call before observing cancellation.

### Basic resize

The local state family is idle, selected, processing, success, validation failure
and processing failure. Valid selection displays filename, size, original
dimensions and an accessible source preview. Width and Height start at the source
dimensions; Preserve aspect ratio starts enabled. A width edit derives height as
max(1, round(width * originalHeight / originalWidth)); a height edit derives width
from the original ratio. Unlocked dimensions are independent.

Resize image clears the previous result and revalidates dimensions. During resize
its label is Resizing… and duplicate submissions are blocked. Success displays
output dimensions, size, format, preview and Download resized image. The filename
is `<basename>-<width>x<height>.<canonical-extension>`: strip only the final source
extension and use image when the basename is unusable.

A generation token invalidates outstanding work on new selection, Reset and
unmount. Asynchronous results are adopted only for the current generation. Reset
also clears the native file input, dimensions, errors and previews, restores the
aspect lock and returns to idle. New selection always restores original dimensions
and the aspect lock. No stale operation may replace newer state.

## Resources, privacy and feedback

The component owns one source preview URL, one Basic result URL or a bounded
set of verified Advanced result URLs, and an optional verified ZIP URL. A result
URL serves both preview and download.
Replacement, Reset and unmount revoke lost ownership. Pending stale operations
do not create owned preview URLs. URLs remain live while their consumers use them.

File contents, filename, dimensions, size, MIME, Blobs and URLs stay in local
browser/component state. They never enter queries, storage, analytics, logs or
external requests. The UI states: Processed locally in your browser. Your image
is not uploaded. Exactly one successful execution event goes through trackEvent
with only toolId and slug: image-resizer. Opening telemetry belongs to
ToolClientFrame; the tool does not call setQuery.

Expected failures stay inside the tool with role=alert: empty/oversized file,
unsupported signature, undecodable/corrupt image, source area over 30 MP, invalid
width/height, target area over 30 MP, missing canvas context and encoding failure.
Raw browser exceptions are not shown or logged; file metadata remains local.
Source and requested-area limits show actual dimensions/pixels. Canvas failures
identify resizing; encoding failures name the detected output format. Unknown
failures identify reading/resizing and suggest Reset. See ImageFileProcessing
for the shared source-feedback policy. Unexpected
React failures remain owned by ToolErrorBoundary.

All controls have labels, previews have meaningful alt text, actions support
keyboard use, and bounded solid surfaces use existing semantic tokens. The
workspace uses natural document scrolling at desktop and mobile sizes.

## Validation evidence

Pure unit tests cover signatures, exact resource boundaries, invalid dimensions,
original-ratio calculations and canonical filenames. Registry/metadata/category
tests protect registration and SEO. Committed 80x60 generated JPEG, transparent
PNG and WebP fixtures have provenance and SHA-256 records. Both Chromium projects
prove actual resize dimensions, MIME, downloads, PNG alpha, aspect unlocking,
recoverable errors, limits, stale results, URL cleanup, privacy and responsive
flow. The complete existing browser suite protects prior behavior. Frontend
Observer captures protected routes before edits and the resizer's source/result
state afterward. Build and browser resource measurements compare with Batch 1.

Advanced resize coverage uses asymmetric PNG fixtures to check downloaded
fit, crop and pad pixels, physical-size conversion, and local rejection of
APNG in both the desktop and mobile Chromium projects. The route tests compare
archive members with individual downloads, verify the partial-download
acknowledgment, and exercise cancellation and Reset. Component tests cover
stale work and URL release on replacement, settings edits and unmount.


### Component-color correction (Delivery 1 visually approved 2026-10-03)

Settings use panel-bg/border and input-bg/border. Preview uses inset preview roles; successful output switches to result-bg/border and a success heading with metrics/download. Reset uses secondary-action roles. Errors use danger-soft, danger boundary and existing actionable copy. Processing and geometry are unchanged.

The local-processing notice uses the secondary blue informational accent; configuration heading uses the image category cyan. Neither changes processing or state semantics.


### Island/material candidate

One Dark settings and Reset use restrained paired shadows; primary actions use solid accent with hover/pressed states. Preview/result use structural glass with opaque fallback and unchanged image rendering. Light/Dark remain solid.

# HEIC → JPG / PNG Converter

Batch 5 uses a verified synthetic MIT positive fixture within the frozen limits. Technical acceptance covers real worker inspection and JPEG/PNG conversion. Distribution requires verification of the applicable license conditions and explicit owner authorization.

The admitted public application exposes `/tool/heic-converter` as a client-only, offline, local single-image HEIC/HEIF utility. No server processing, persistence, shareable query, metadata migration, sequence extraction, resize, or HEIC output is supported.

## Private v0.11.0 candidate

The candidate uses `heic-to 1.5.2-rebuild.2` through the same CSP worker boundary. Batch conversion supports JPEG, PNG and WebP from decoder-default photos or explicitly selected eligible top-level HEVC images. It excludes auxiliaries and rejects unsupported sequences and invalid selections. Single-image JPEG/PNG and HEIC Photos to PDF remain compatible.

The batch accepts up to 20 sources or selected jobs, with 25 MiB of source data and up to 25 MiB of retained verified output. The 30 MP decoded-image limit applies before canvas allocation. Individual downloads and explicit ZIP use verified outputs in job order. Cancellation stops active work and prevents stale downloads while preserving earlier verified results.

See [successor notices](../../THIRD_PARTY_NOTICES.md#heic-selected-item-successor-for-v0110) and [distribution admission](../DEPLOYMENT.md#v0110-image-tool-distribution).

## Runtime boundary

`HeicConverterTool.tsx` owns local UI state, asynchronous generation invalidation and at most one source-preview URL and one result URL. `heicConverter.ts` owns pure output, quality, filename and preview-dimension contracts. `heicConverter.workerType.ts` defines narrow request/terminal-response identities and bounded errors. `heicConverter.client.ts` creates one dedicated module Worker per inspect or convert operation using the bundler-supported `new Worker(new URL("./heicConverter.worker.ts", import.meta.url), { type: "module" })` boundary.

Only `heicConverter.worker.ts` imports the exact derived production dependency `heic-to@1.5.2-rebuild.1`, through its `heic-to/csp` entry (v0.6.1 M2-R1, DEF-02). Unlike `heic-to/next`, that entry creates no functions from strings, so the worker runs under a policy without `'unsafe-eval'`. For the bitmap decode the worker uses, both entries take the same nested-worker path. Neither the root nor `next` entry is used. No worker is constructed at module import, route render or initial page load. A selected file must pass shared non-empty and 25 MiB (26,214,400-byte) validation before worker construction. The normal route graph must never load decoder assets. Runtime resource measurements protect six unrelated routes and the initial HEIC route; unrelated transferred-JS growth must remain at most 25 KiB.

## Inspection and conversion

The worker calls `isHeic(file)` regardless of filename or MIME hints, then `heicTo({ blob: file, type: "bitmap" })` with package orientation behavior. Decoded dimensions must be positive integers with area at most 30,000,000 pixels before allocating a preview/output canvas. Every decoded ImageBitmap is closed in a finally block.

Inspection draws onto a transparent OffscreenCanvas, never upscaling and preserving aspect ratio with maximum edge 512 px. It encodes and verifies a PNG preview and returns source width/height plus preview Blob. Main-thread presentation uses only the generated PNG URL, never the original HEIC URL.

Conversion decodes again, uses an OffscreenCanvas at exact decoded source dimensions and draws the bitmap. JPEG first fills the entire canvas `#ffffff`; PNG does not prefill, retaining alpha where exposed by the decoder. JPEG is the default; Quality is 10–100, step 5, default 90, encoded as quality/100. PNG has no Quality control and receives no quality option. The final output uses canvas `convertToBlob`, not the package's direct JPEG/PNG path. Returned MIME must equal `image/jpeg` or `image/png` exactly and the Blob must be non-empty. Filenames use shared `imageFileBasename` plus `-converted.jpg` or `-converted.png`.

Metadata preservation is not guaranteed, including EXIF, GPS, camera information, color profiles, depth, thumbnails and auxiliary items. Complex HEIF failures are recoverable; only single-image acceptance is in scope. No universal HEIC alpha preservation claim is made. Real-alpha evidence depends on the fixture and is unavailable unless a known alpha region is established.

## Ownership, failure and privacy

Batch 6 distinguishes worker creation/start failure, runtime failure and invalid
response. Error responses remain bounded: only the source-dimension-limit
category may additionally carry positive integer sourceWidth/sourceHeight for
an actual area over 30 MP. Invalid dimensions use the bounded category without
dimension fields. The client validates this exact category-specific shape and
uses its own request target for encoding feedback; no arbitrary diagnostics are
transferred. Alerts describe detection/decode/canvas/encoding stages and useful
recovery. Cancelled or stale operations never show an alert.

Each worker terminates on its first terminal response or browser error, and immediately on cancellation, source replacement, Reset or unmount. Cancellation settles its pending promise; generation checks prevent late responses adopting state or emitting telemetry. The tool states are idle, selected, processing, success, validation failure and processing failure. Safe error categories describe unsupported content, decode failure, source dimension limits, missing canvas, encode failure, worker-start failure, worker-runtime failure or invalid response; no raw Error, stack or metadata is posted.

Source-preview URLs are revoked on replacement, Reset and unmount. Results are revoked on output/Quality changes, conversion replacement, source replacement, Reset and unmount. Downloads reuse the owned result URL. Shared image-file primitives remain narrow and ImageSourcePanel is unchanged; the materially different HEIC source UI is local.

Only current successful conversion emits one `tool_executed` event with `{ toolId, slug: "heic-converter" }`. Inspection emits none; ToolClientFrame owns tool_opened. Files, filenames, dimensions, MIME, Blobs and image contents never enter URL, storage, logging, application APIs or analytics metadata. Worker transfer is local. Decoder assets are served from the application origin without CDN or external processing requests.

## Fixture and assurance

The only primary real fixture is `test/fixtures/images/heic-source.heic`, the synthetic MIT `asym-base.heic` from su-engineering/heic-web at commit `3261b10a31625dcb395b82081b3e9f7d10c9fc2c`. Its Git blob is `c6da5cea205f31fe2eab42c704583ee35f1dd27f`; size 3,554 bytes; local SHA-256 `b8cc78079ada0b88066eb6e406735946064b51f5690389eebd556614a1133119`. Pinned generation/contribution policy and verbatim MIT license establish provenance; see the fixture README. Actual inspection/output dimensions are 480 x 320 (153,600 pixels). The previous 45,441,024-pixel fixture demonstrated correct 30 MP rejection; historical evidence remains in `.my-dev-kit-context/reports/batch-5-corrected/final-report.md`, without committing its large binary. Neither superseded fixture is used for positive acceptance.

Pure/unit contracts complement real browser inspection, JPEG/PNG conversion, downloads, misleading filename detection, invalid payload rejection, cheap oversize rejection, worker termination, stale messages, URL cleanup, privacy and responsive tests. Browser instrumentation does not require production test hooks. Existing image-tool and application regressions remain mandatory. Observer protects existing Image Converter structure through executable acceptance; a HEIC inspected-state observation is supplementary.

## Production dependency license gate

The [derived decoder notices](../../public/licenses/heic-to-1.5.2-rebuild.1/NOTICE.txt) link to the exact replacement source and recipient materials. The separate corresponding-source obligation for the previously distributed decoder remains open.

The historical and derived decoders both bundle libheif 1.22.2 and libde265 1.0.16; heic-to package metadata is LGPL-3.0, and the bundled libraries' upstream license files identify LGPLv3. The owner reviewed the evidence and approved the production-license gate for v0.2.0. `HEIC_RELEASE_LICENSE_APPROVAL = APPROVED_BY_OWNER`; `HEIC_RELEASE_READY = YES`. Approval records the human release decision; it does not state a general legal conclusion. npm audit does not independently establish embedded native/libheif security.

## Delivery 2 presentation contract

Reuse the approved Resizer grammar: 280–320px source/settings track beside a flexible preview/result stage at desktop; mobile source, preview, settings, and result actions stack logically. Local source/result previews preserve actual aspect ratio. Existing semantic palette/material classes provide the six-palette Light/Dark/System modes and fixed-dark One Dark; no new shared processing/state owner. Errors, limits, quality/transparency behavior, downloads, cancellation and URL/worker lifecycle remain unchanged. HEIC source composition remains local.

## Output and limit evidence (v0.4.4 Batch 6)

The real-conversion tests in `test/e2e/heic-converter.spec.ts` decode the downloaded JPEG and PNG (container header, native decode, pixel comparison with the decoded source, mirror control). The 30,000,000-pixel limit is covered at its exact boundary by unit tests in `imageFeedback.test.ts`. The retained over-limit fixture also exercises rejection through the real decoder.

## R9 advanced conversion

Advanced conversion uses a separate `heic-photo-r9` worker message for the decoder-default photo. It binds the original file and inspected dimensions to the conversion request. JPEG, PNG and WebP outputs require independent native type and dimension readback before delivery. The legacy single-image and HEIC Photos to PDF requests retain their JPEG and PNG contract.

Batch conversion processes up to 20 files and 25 MiB of aggregate source data sequentially, with at most 25 MiB of verified outputs retained. Individual files can fail independently. Cancellation keeps earlier verified outputs. Settings changes and Reset discard the batch results. Creating a ZIP is a separate action. The archive uses the verified outputs in selection order and is offered for download only after independent verification. The decoder returns one default photo per file. Other images and auxiliary items are not extracted.

The published recipient archive reproduces the previously admitted application wrapper. The advanced application sources differ from that snapshot. Public distribution of the advanced path requires review and verification of the corresponding application and recombination materials for the release candidate.

## Selected-item distribution candidate

The private `heic-to 1.5.2-rebuild.2` candidate offers opt-in inspection of actual
top-level images before conversion. The choices identify the primary image and
show dimensions. It independently verifies the selected outputs and exposes
individual downloads and a verified ZIP in source and item order. Default-photo
conversion remains available.

Independent reproduction established the exact decoder package and a runnable
recombined application. The LGPL grants commercial use and conditional
redistribution. Deliver the matching source, original recipient archive and
application integration supplement with the worker and prominent license links.
Verify correspondence after production packaging. Production admission also
requires a scoped HEVC applicability determination and artifact-specific owner
authorization. The separate historical decoder correspondence issue remains
open. [Distribution and delivery](../DEPLOYMENT.md#v0110-image-tool-distribution).

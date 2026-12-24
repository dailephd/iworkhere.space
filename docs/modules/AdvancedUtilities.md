# Advanced file utilities

These contracts describe released advanced utilities and explicitly identified private candidate extensions. [Image-to-Text](ImageOcr.md) and [Currency Converter](CurrencyConverter.md) have their own module documentation.

## EXIF Viewer / Remover

`ExifMetadataTool`, `exifMetadata.client.ts` and `exifMetadata.worker.ts` own selection, bounded browser-local execution and lifecycle. The worker uses exifr 7.1.3 for inspection. The project-owned `exifMetadata.ts` walker accepts the qualified 8-bit baseline, single-scan JPEG subset with one or three components, up to 25 MiB and 30 megapixels. Removal verifies the rewritten JPEG before offering it for download, preserving structural and compressed scan bytes, orientation-only EXIF where required, and validated ICC information. Supported embedded thumbnail structures are removed. The output is a nonempty JPEG up to 25 MiB. The worker deadline is 30 seconds.

Ambiguous structures are refused. A nonzero trailer yields `trailing-data`, MPF alone yields `mpf`, and MPF plus a nonzero trailer yields `trailing-data`. Progressive and restart-marker JPEGs, CMYK and other formats are outside the qualified subset. Orientation, color profiles and identifying information visible in the pixels can remain. Files and metadata remain local to the operation.

## Background Remover

The private v0.11.0 editable worker path transfers source RGBA and a quantized automatic mask after inference cleanup. Basic uses the existing source-size PNG path. Both use the same model, runtime, and worker capacity.

The Advanced editor keeps one decoded source and an automatic and editable mask. Brushes erase, restore the automatic value, or restore foreground up to the original source alpha. Undo retains complete mask patches within a 12 MiB budget. Editing, feathering and export reuse the session without another inference. The editor preview is bounded to a 1,024-pixel longest side. PNG export uses the requested output dimensions and can composite onto a solid color or a local JPEG, PNG or WebP background.

Batch framing processes at most 20 sources and 25 MiB of source data with up to 25 MiB of retained verified PNGs. It can pause for editing each mask and releases the session before moving to the next source. Explicit ZIP creation uses selected verified results in source order. Cancelled or failed archive creation leaves the individual PNGs available.

`BackgroundRemovalTool` selects JPEG, PNG or WebP up to 25 MiB encoded, 12 megapixels and 8192 pixels per side. `backgroundRemoval.client.ts` owns the native same-origin module worker boundary. The versioned U2NETP model runs in ONNX Runtime Web 1.31.1 with single-thread WASM. The worker uses a 320-square model input, validates finite mask values, and reports no object for insufficient raw maximum or dynamic range. Model scores are normalized, the mask is interpolated to source size, and its alpha is multiplied with the original alpha. Visible source colors are retained. The output validator checks a source-size, 8-bit RGBA PNG up to 50 MiB. No-object and failure outcomes provide no download.

Cancellation cooperates at interruptible stages and can hard-stop the worker. The document guard waits for cleanup before reuse. The 120-second operation deadline protects the caller and a fresh worker can recover after termination. Fine hair, translucent edges and challenging photographic backgrounds can produce imperfect masks. Inputs, masks and results stay local. [Build and local preparation](../DEPLOYMENT.md#v090-worker-preparation-and-distribution).

## MP4-to-MP3

`Mp4ToMp3Tool`, `mp4ToMp3.client.ts`, `mp4ToMp3.worker.ts` and `mp4ToMp3.ts` own the local operation. The first audio stream must meet the admitted AAC profile. The input is a complete, unfragmented qualified MP4 up to 25 MiB. The validator checks box structure and sample coverage before invoking the reduced FFmpeg 5.1.11 / encoder-only LAME 3.100 engine. The fixed local invocation selects `0:a:0`, excludes video, subtitle and data streams, strips source metadata and chapters, and encodes 44.1 kHz CBR at 192 kb/s. Mono remains mono, stereo remains stereo and admitted six-channel input is downmixed to stereo.

The selected stream is limited to 20 minutes and the output to 32 MiB, with a 180-second deadline. The result validator checks the MP3 frame sequence, encoding and selected-audio duration within 100 ms using the padding-adjusted sample count. Only complete verified output is downloadable. Cancellation, replacement and terminal failure release worker resources and discard partial output. User files and results stay local. The reduced WASM is 1,334,764 bytes. [Third-party notices](../../THIRD_PARTY_NOTICES.md).

# Image-to-Text / OCR

This unpublished v0.9.0 image utility recognizes printed English in local JPEG, PNG and
WebP files. It accepts up to 25 MiB and 30 megapixels. Browser image intake
validates and decodes the source. Preparation scales down to at most 2,500 pixels
on the longest side and composites transparency on white. It uses browser
orientation handling and enables recognition-time automatic rotation.

The tool starts a native classic worker for each recognition attempt after
input validation and preparation. The worker uses pinned Tesseract.js 6.0.1,
the embedded SIMD-LSTM core 6.1.2 and raw English tessdata_fast 4.1.0. The
versioned same-origin assets are fixed. Initialization shares a 120-second
deadline and recognition has a separate 120-second deadline. Completion,
failure or cancellation terminates the worker and invalidates late responses.

Successful results preserve meaningful line breaks, with a distinct no-text
state. Nonempty text supports copy through the existing clipboard hook and a
local UTF-8 text download. Original images and recognized text stay local to
the operation. Native Chromium acceptance authenticated the three versioned paths and exact bytes in the [OCR manifest](../../public/vendor/npm/tesseract.js@6.0.1/manifest.json). The project-owned client implements the native worker packet protocol and terminates on failure, cancellation, replacement, Reset and unmount. Synthetic clean fixtures B01/B02 measured zero character errors. B03 measured 0.010753 CER and B04 0.049080. These figures describe the named fixtures. Handwriting, complex layouts and photographic quality vary, and non-Chromium support remains unverified. Focused desktop Chromium checks observed the actual recognition deadline while the native engine was paused and the initialization deadline after partial delivery of the same-origin core script. Both operations terminated their worker and recovered on a fresh attempt. Separate native embedded-WASM corruption and vendor-diagnostic canary observations remain unverified.

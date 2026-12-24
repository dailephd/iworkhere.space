# Image to Text third-party notices

This software is based in part on the work of the Independent JPEG Group.

The browser downloads the Tesseract.js 6.0.1 classic worker, the Tesseract.js-core
6.1.2 embedded SIMD-LSTM core and the tessdata_fast 4.1.0 English recognition
data. The runtime assets retain their upstream bytes. The site provides its own
worker client and serves the three assets from the same origin.

## OCR and compiled libraries

| Component | License text and upstream source |
| --- | --- |
| Tesseract.js 6.0.1 | [Apache-2.0](upstream/tesseract.js-6.0.1-LICENSE.md) · [source](https://github.com/naptha/tesseract.js/tree/v6.0.1) |
| Tesseract.js-core 6.1.2 | [Apache-2.0](upstream/tesseract.js-core-6.1.2-LICENSE) · [source and build scripts](https://github.com/naptha/tesseract.js-core/tree/v6.1.2) |
| tessdata_fast 4.1.0 | [Apache-2.0](upstream/tessdata_fast-4.1.0-LICENSE) · [source](https://github.com/tesseract-ocr/tessdata_fast/tree/4.1.0) |
| Tesseract fork `5a21eeb` | [Apache-2.0](upstream/tesseract-fork-5a21eeb-LICENSE) |
| Leptonica `4af068b` | [License](upstream/leptonica-4af068b-license.txt) |
| libpng `a37d483` | [License](upstream/libpng-a37d483-LICENSE) |
| zlib `21767c6` | [README and license](upstream/zlib-21767c6-README) |
| Independent JPEG Group libjpeg `6c0fcb8` | [README and license](upstream/libjpeg-6c0fcb8-README) |
| giflib `fa37672` | [License](upstream/giflib-fa37672-COPYING) |
| libtiff `b51bb15` | [Copyright and license](upstream/libtiff-b51bb15-COPYRIGHT) |
| libwebp `20ef03e` | [License](upstream/libwebp-20ef03e-COPYING) · [Patent grant](upstream/libwebp-20ef03e-PATENTS) |
| OpenLibm `ae2d916` | [License](upstream/openlibm-ae2d916-LICENSE.md) |

## JavaScript worker dependencies

The worker ships with the [upstream bundle license banner](upstream/tesseract.js-6.0.1-worker.LICENSE.txt)
and includes the dependencies below.

| Component | License text |
| --- | --- |
| base64-js 1.5.1 | [MIT](upstream/base64-js-1.5.1-LICENSE.txt) |
| bmp-js 0.1.0 | [MIT](upstream/bmp-js-0.1.0-LICENSE.txt) |
| buffer 6.0.3 | [MIT](upstream/buffer-6.0.3-LICENSE.txt) |
| idb-keyval 6.2.1 | [Apache-2.0](upstream/idb-keyval-6.2.1-LICENSE.txt) |
| ieee754 1.2.1 | [BSD-3-Clause](upstream/ieee754-1.2.1-LICENSE.txt) |
| is-url 1.2.4 | [MIT](upstream/is-url-1.2.4-LICENSE.txt) |
| regenerator-runtime 0.13.11 | [MIT](upstream/regenerator-runtime-0.13.11-LICENSE.txt) |
| wasm-feature-detect 1.8.0 | [Apache-2.0](upstream/wasm-feature-detect-1.8.0-LICENSE.txt) |
| zlibjs 0.3.1 | [MIT](upstream/zlibjs-0.3.1-LICENSE.txt) |

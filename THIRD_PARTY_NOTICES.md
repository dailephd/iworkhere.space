# Third-party notices

## heic-to 1.5.2

Upstream: https://github.com/hoppergee/heic-to

The previously distributed package was heic-to 1.5.2. npm package license metadata is
`LGPL-3.0`. Its upstream README identifies bundled libheif version 1.22.2.
The historical package license is preserved at
`public/licenses/heic-to-LICENSE.txt`.

## libheif 1.22.2

Upstream: https://github.com/strukturag/libheif

Upstream distributes the library under the GNU Lesser General Public License.
The exact root COPYING from tag v1.22.2, including its license texts, is
preserved at `public/licenses/libheif-COPYING.txt`.
Source: https://github.com/strukturag/libheif/blob/v1.22.2/COPYING

These engineering notice and license-copy artifacts do not establish that the
application's final distribution satisfies every LGPL obligation. The owner
reviewed the production-license evidence and approved the HEIC release gate for
v0.2.0: `HEIC_RELEASE_LICENSE_APPROVAL = APPROVED_BY_OWNER`;
`HEIC_RELEASE_READY = YES`.

The separate MIT synthetic image fixture license is recorded in
`test/fixtures/images/README.md`; it does not resolve the decoder release gate.

## heic-to 1.5.2-rebuild.1

HEIC Converter uses a project-built CSP decoder derived from heic-to 1.5.2,
libheif 1.22.2 and libde265 1.0.16. See the [decoder notices](public/licenses/heic-to-1.5.2-rebuild.1/NOTICE.txt),
[corresponding source](public/licenses/heic-to-1.5.2-rebuild.1/corresponding-source.tar.gz),
[recipient materials](public/licenses/heic-to-1.5.2-rebuild.1/recipient-materials.tar.gz) and
[rebuild instructions](public/licenses/heic-to-1.5.2-rebuild.1/REBUILD.txt).

Recipients may modify the library portions of the combined work and reverse
engineer it to debug those modifications. The source and recipient package
cover the derived decoder. The historical heic-to 1.5.2 and libheif notice
paths remain valid.

## PDF foundation

PDF.js 6.4.299 (Apache-2.0) is distributed with its native worker and the
standard-font files exercised by the fourteen-font fixture. Exact upstream
license texts, including Foxit and Liberation font terms, are preserved under
`public/licenses/pdfjs-6.4.299/`. pdf-lib 1.17.1 is MIT; its license is preserved
at `public/licenses/pdf-lib-1.17.1-LICENSE.md`. Its installed dependencies are
@pdf-lib/standard-fonts 1.0.0 (MIT), @pdf-lib/upng 1.0.1 (MIT), pako 1.0.11
(MIT AND Zlib) and tslib 1.14.1 (0BSD). Their unmodified license texts and pako
zlib-source notices are preserved in `public/licenses/pdf-lib-1.17.1/`.

Project-owned QPDF 12.4.2 WASM uses the exact pinned Emscripten 4.0.15 recipe
and native crypto. `public/licenses/qpdf-12.4.2/NOTICE.md` maps distributed
components to retained source notices, including QPDF Apache-2.0, sphlib MIT/
native AES attribution, RSA MD5, zlib, IJG libjpeg, Emscripten, musl, LLVM
C++/ABI/unwinding/compiler runtime and dlmalloc. This software is based in part
on the work of the Independent JPEG Group. Native MD5 derives from the RSA
Data Security, Inc. MD5 Message-Digest Algorithm.

Versioned runtime manifests record purpose, source version, byte identity and
notice ownership. `script/qpdf/README.md` documents controlled rebuilds.
These records describe factual source correspondence and do not claim legal
approval. No QuickJS, scripting runtime or remote runtime code is distributed.

## QR Code Generator

### uqr 0.1.3 (production)

Upstream: https://github.com/unjs/uqr (npm package metadata
`git+https://github.com/unjs/uqr.git`).

The exact installed package version is 0.1.3. npm package license metadata is
`MIT`. It is the QR encoder used by the QR Code Generator tool and is bundled
into the client JavaScript for that tool; it has no runtime dependencies and
makes no network requests. The unmodified installed `node_modules/uqr/LICENSE`
(Project Nayuki and Anthony Fu copyright notices) is preserved at
`public/licenses/uqr-0.1.3-LICENSE.txt`.

### jsQR 1.4.0 (test only)

Upstream: https://github.com/cozmo/jsQR (npm package metadata
`git+https://github.com/cozmo/jsQR.git`).

The exact installed package version is 1.4.0. npm package license metadata is
`Apache-2.0`. It is a devDependency used only by unit and browser tests to decode
project-rendered and downloaded QR pixels independently of the encoder. It is
not imported by production code and is not distributed with the application.

These records describe factual package, license and distribution state and make
no legal-compliance claim.

## Markdown to HTML worker

The Markdown worker uses micromark 4.0.3 and its bundled MIT-licensed dependencies. The copied upstream license texts and their package versions and hashes are listed in [Markdown worker notices](public/licenses/micromark-4.0.3/NOTICE.md).

## HTML to Markdown worker

The reverse conversion in the Markdown / HTML Converter uses
hast-util-from-html 2.0.3, hast-util-to-mdast 10.1.2 and
mdast-util-to-markdown 2.1.2. The [HTML to Markdown worker notices](public/licenses/html-to-markdown/NOTICE.md)
index identifies packages in the production client output and links to
unmodified upstream license texts.

The Text / HTML Converter also uses the retained hast-util-from-html 2.0.3 parser in its dedicated production worker. Its parser dependency notices are included in the same index.
## EXIF Viewer / Remover

EXIF inspection uses [exifr 7.1.3](https://github.com/MikeKovarik/exifr/tree/v7.1.3) under the MIT License. The full [license text](public/licenses/exifr-7.1.3-LICENSE.txt) accompanies the application.

## Image to Text

Image to Text distributes the Tesseract.js 6.0.1 worker, Tesseract.js-core 6.1.2 SIMD-LSTM core and tessdata_fast 4.1.0 English data. The [Tesseract notice index](public/licenses/tesseract-6.0.1/NOTICE.md) identifies bundled software, upstream source and license texts. This software is based in part on the work of the Independent JPEG Group.

## Currency Converter

Conversions are calculated from European Central Bank (ECB) euro foreign exchange reference rates for information only. The ECB strongly discourages use of these rates for transactions. [ECB euro foreign exchange reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html)

## Background Remover

Background Remover uses U2NETP weights released by Xuebin Qin and the U-2-Net
authors, in the ONNX conversion distributed by rembg, and ONNX Runtime Web
1.31.1. The [U2NETP and ONNX Runtime notices](public/licenses/u2netp/NOTICE.txt)
include the citation, exact model identity, Apache License 2.0, MIT license and
bundled runtime notices.

## MP4 to MP3

MP4 to MP3 uses reduced FFmpeg 5.1.11 and the LAME 3.100 MP3 encoder. See the
[FFmpeg and LAME notices](public/licenses/ffmpeg-lame-5.1.11-3.100/NOTICE.txt),
[corresponding source](public/licenses/ffmpeg-lame-5.1.11-3.100/corresponding-source.tar.gz),
[relinking inputs](public/licenses/ffmpeg-lame-5.1.11-3.100/relink-inputs.tar.gz)
and [rebuild instructions](public/licenses/ffmpeg-lame-5.1.11-3.100/REBUILD.txt).
Recipients may modify the linked work for their own use and reverse-engineer it
to debug those modifications. The covered components are available under their
respective licenses.

## v0.9.0 distribution decisions

The project owner authorized distribution of the identified artifacts
after verification of the applicable license conditions.

- **Background Remover.** The upstream author's Apache-2.0 grant covers the
  released U2NETP weights. The ONNX export retains the qualified weight
  identities and the delivery includes upstream credit, the license, the model
  conversion notice, and the ONNX Runtime license and notices. The historical
  exporter and exact command remain unknown. The review identified no concrete
  restriction applying to redistribution of these trained weights. Dataset and
  conversion provenance retain residual uncertainty.
- **FFmpeg and LAME.** The delivery uses LGPL 2.1 §6(a) and §6(d). The
  same-origin engine, corresponding source, complete license texts, relinking
  objects and rebuild instructions support an independently demonstrated LAME
  modification and relink. The notice grants modification and debugging
  reverse-engineering rights. The final link inventory includes the reduced
  FFmpeg libraries, encoder-only LAME and the documented Emscripten runtime.
- **HEIC Converter.** The derived decoder uses LGPLv3 §4(d)(0) with equivalent
  network access under GPLv3 §6(d). The corresponding source reproduces the
  exact package. The recipient archive supplies the application code,
  recombination instructions and permissions used to run a modified library.
  The website conveys the browser worker without transferring possession or
  use of a User Product in a transaction covered by GPLv3 §6. LGPLv3 §4(e)
  requires no additional installation information for this delivery. The
  recipient instructions document local execution without service credentials
  or signing keys.

The previously distributed heic-to 1.5.2 decoder has a separate, open
corresponding-source and recipient-materials obligation. The existing license
URLs and past release approvals are preserved. The source and recipient
archives above apply to the derived decoder. Recipients of historical
versions can use the [site contact page](https://iworkhere.space/contact) to
ask about historical source correspondence. Include the release or deployment
identifier if known.

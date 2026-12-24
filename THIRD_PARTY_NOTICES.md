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

## HEIC selected-item successor for v0.11.0

The sealed private candidate includes the matching decoder source, original recipient materials, application integration supplement and production application archive. Local delivery was verified. Equivalent public-origin access and explicit artifact-specific admission remain required. See [distribution admission](docs/DEPLOYMENT.md#v0110-image-tool-distribution).

The applicable software licenses permit commercial use and redistribution of
the identified implementation, subject to the documented license conditions.
The candidate is `heic-to 1.5.2-rebuild.2`, based on Hopper Gee's wrapper,
libheif 1.22.2, libde265 1.0.16 and Emscripten 4.0.15. Its package SHA256 is
`d04e4f0e84a051806da5b5077a445c01c59039b37b41e55849f7a8e4d6c1dada`.

The retained matching source and recipient materials reproduce the package
and allow recipients to modify the covered libraries, recombine the application,
run the modified work, and reverse engineer it to debug those modifications.
LGPLv3 §4 and GPLv3 §6(d) govern the planned network delivery. The deployed
worker must be accompanied by prominent notices, applicable LGPL and GPL
texts, and equivalent access to the exact source and recipient materials.
The private selected-item candidate has prominent links to the matching source,
recipient materials, and an application integration supplement. Both recipient
archives are needed to reproduce and modify the connected application. The
production worker and its release-specific materials require delivery verification
and artifact-specific owner admission before public distribution.
The earlier decoder and its historical source-correspondence obligation have
their own records. [Deployment requirements](docs/DEPLOYMENT.md#v0110-image-tool-distribution).

GPLv3 §11 provides a limited contributor patent grant. The HEVC Advance
program discusses downloadable HEVC software, including free downloads.
Its published terms leave coverage and any fee for this site's browser-local
still-image decoder unconfirmed. [HEVC Advance FAQ](https://accessadvance.com/faq/).

## PDF foundation

PDF.js 6.4.299 (Apache-2.0) is distributed with its native worker and the
standard-font files exercised by the fourteen-font fixture. Exact upstream
license texts, including Foxit and Liberation font terms, are preserved under
`public/licenses/pdfjs-6.4.299/`. pdf-lib 1.17.1 is MIT; its license is preserved
at `public/licenses/pdf-lib-1.17.1-LICENSE.md`. Its installed dependencies are
@pdf-lib/standard-fonts 1.0.0 (MIT), @pdf-lib/upng 1.0.1 (MIT), pako 1.0.11
(MIT AND Zlib) and tslib 1.14.1 (0BSD). Their unmodified license texts and pako
zlib-source notices are preserved in `public/licenses/pdf-lib-1.17.1/`.
Image Compressor's lossless PNG worker reuses the same @pdf-lib/upng 1.0.1
(MIT) and pako 1.0.11 (MIT AND Zlib) packages and the same license texts
and zlib-source notices.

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
hast-util-from-html 2.1.0 (parse5 8.1.1), hast-util-to-mdast 10.1.2 and
mdast-util-to-markdown 2.1.2. The [HTML to Markdown worker notices](public/licenses/html-to-markdown/NOTICE.md)
index identifies packages in the production client output and links to
unmodified upstream license texts.

The Text / HTML Converter also uses the retained hast-util-from-html 2.1.0 (parse5 8.1.1) parser in its dedicated production worker. Its parser dependency notices are included in the same index.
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

The v0.11.0 editor reuses these exact model and runtime bytes. The applicable
software licenses permit commercial use and redistribution of the identified
implementation, subject to the documented license conditions. The upstream
grant covers the released weights. The site conveys the converted weights,
and the training images and annotations are outside the delivery. The
historical export command and training-data provenance remain uncertain.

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

## ImageTracerJS 1.2.6

The extended Image Converter's SVG trace worker uses the raw ImageData entry
point from [ImageTracerJS](https://github.com/jankovicsandras/imagetracerjs).
András Jankovics's exact npm package declares the Unlicense, with express
commercial use and redistribution permission, and includes the
[upstream license text](public/licenses/imagetracerjs-LICENSE.txt). The
application uses the package's raw ImageData tracing API in its local worker.

## AVIF encoder candidate for v0.11.0

The local candidate uses only the single-thread encoder module and its WASM
from @jsquash/avif 2.1.1, bound to upstream revision
b7fa9ac9ec02f224847ad23d19d115f9e296a368. That recipe links libavif 1.0.1,
libaom 3.7.0 and libwebp SharpYUV at
e2c85878f6a33f29948b43d3492d9cdaf801aa54 with Emscripten 3.1.57.
AVIF decoding uses the installed browser. The worker imports neither the
package decoder nor the multithreaded wrapper. The locked wrapper dependency
wasm-feature-detect 1.2.11 is outside the worker import path.

- [Apache-2.0 wrapper license](public/licenses/jsquash-avif-LICENSE.txt)
- [Third-party notices](public/licenses/jsquash-avif-THIRD-PARTY-NOTICES.txt)
- [Patent notices](public/licenses/jsquash-avif-PATENTS.txt)
- [Exact encoder and SDK notices](public/licenses/jsquash-avif-2.1.1/NOTICE.md)
- [Browser-readable license index](public/licenses/jsquash-avif-2.1.1/NOTICE.html)
- [Original libaom 3.7.0 patent license](public/licenses/jsquash-avif-2.1.1/AOMedia-PATENTS.txt)
- [Original SharpYUV patent grant](public/licenses/jsquash-avif-2.1.1/SharpYUV-PATENTS.txt)

The applicable software licenses permit commercial use and redistribution of
the identified implementation, subject to the documented license conditions.
The AOM patent license covers its licensors' defined Necessary Claims and
requires notice reproduction and reciprocity. The listed third-party programs
do not establish a separate paid license requirement for this browser-local
still-image offer. Claims outside the grants remain a separate consideration.
Exact notice and encoder bytes were checked together in private candidate
delivery. The Global Planner found no known publisher-controlled Necessary
Claims and no known litigation triggering defensive termination. The license
terms remain applicable. For the HEVC decoder, the planner established
software redistribution rights, identified no demonstrated additional paid
license requirement for this offering, and recorded residual patent
uncertainty. The owner authorized v0.11.0 with AVIF and HEIC. Exact artifact
verification and matching delivery of LGPL source, notices and recipient
materials remain required.

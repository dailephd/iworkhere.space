# Existing Tool Upgrade Review

Reviewed 2026-12-17 against the published [v0.9.0 release](https://github.com/dailephd/iworkhere.space/releases/tag/v0.9.0).

This is a product review of all **45 existing tools and four operational workflows**. The proposed upgrades are planned work. [ROADMAP.md](ROADMAP.md#existing-tool-upgrade-program) owns their version assignment, dependencies and release acceptance. This document explains the user tasks, observed gaps and competitive evidence. It is not an implementation plan or a claim that the proposed features have shipped.

## Product direction

Make the existing tools useful at the point where a basic conversion stops helping: choosing the correct image frame, meeting an upload requirement, making printable pages, finding an invisible text difference, checking a downloaded file, or processing a table of measurements without retyping every row.

The strongest next investment is **Image Format and Export**, followed by document preparation and practical data workflows. The order reflects the owner's SVG/ICO problem, gaps in the released tools, reuse of existing processing, and qualification cost. It is a product judgment, not a search-volume forecast or a promise of traffic. Existing aggregate telemetry is too limited to establish a reliable ranking of demand; an absent event does not establish absent use.

The intended reasons to return are:

- A file leaves with the required format, dimensions, frame selection and verified byte size, with any quality loss visible.
- A document leaves in the chosen page order and physical layout, with all outputs obtainable together.
- Data survives inspection and export without silent numeric rounding, text normalization or discarded rows.
- A calculation states its units, reference system, rounding and assumptions, and can process a useful list.
- Ordinary processing stays in the browser, with no account required. Files, text, tokens, dates and results stay out of URLs, telemetry and server requests except an explicitly reviewed sharing action. Currency acquires reference data; entered amounts remain local.

These benefits are a combined product proposition to validate. Individual features and local processing are already available elsewhere.

## Preserve what already works

The released [tool registry](../src/module/tool/registry.ts), [usage guide](../src/module/tool/guide.ts) and [workflow registry](../src/module/workflow/registry.ts) are the baseline for this review.

| Existing capability | What the upgrade must build on |
| --- | --- |
| Prepare an Image for Upload | Already converts JPEG/PNG/WebP, resizes, compresses toward the user's byte limit and verifies the result. Extend format coverage and control; do not introduce a second upload-preparation engine. |
| HEIC Photos to PDF | Already processes up to 20 ordered HEIC photos into one PDF. Batch HEIC **image downloads** are a different proposed output. |
| Assemble a PDF Packet | Already combines selected PDF pages and images in an explicit order, including repeated pages and optional lossless compression. Scan interleaving and visual planning are refinements. |
| PDF Pages for Slides | Already exports selected pages as PNG/JPEG at 72, 150 or 300 DPI, with an optional maximum byte size per output. ZIP export and exact pixel-size selection are new proposals. |
| JSON Formatter | Already preserves number tokens, large integers, duplicate members, ordering and escape spelling. Add diagnosis and comparison without losing that behavior. |
| Text and Markdown converters | Both already convert in both directions. Expand supported structures and disclose losses. |
| Counter, UUID and Regex | Grapheme counting, UUID v4 batches and terminable bounded regex execution already exist. They are not new roadmap features. |

Link the relevant existing workflow from each tool page when that workflow already solves the task. Keep the simple single-operation path available. Improvements should extend current tool identities; this review does not assign new categories, format-pair landing pages or a replacement workflow framework.

## Competitive evidence

Official pages were reviewed on 2026-12-17. This is a bounded comparison, not an exhaustive audit of every utility website or plan tier. A feature absent from a reviewed page is not proof that a competitor lacks it.

| Observed precedent | What it establishes | Consequence for this project |
| --- | --- | --- |
| [iLoveIMG conversion](https://www.iloveimg.com/convert-to-jpg) and [Photopea formats](https://github.com/photopea/photopea) | Broad image conversion, including less common inputs, already exists. | SVG support is necessary coverage. Frame-aware ICO handling, explicit output constraints and a simple local asset package make the proposed task more complete. |
| [Squoosh](https://github.com/GoogleChromeLabs/squoosh) | Image compression can already run locally in a browser. | Privacy alone is insufficient differentiation. Reuse our existing upload workflow and make constraints, quality tradeoffs and accepted outputs clear. |
| [RealFaviconGenerator](https://realfavicongenerator.net/) | Icon packages, platform previews and setup markup are established tasks. | Offer a focused logo/icon export mode with verified sizes and clear filenames; do not claim to have invented favicon generation. |
| [iLovePDF documentation](https://www.ilovepdf.com/help/documentation) and [Sejda alternate/mix](https://www.sejda.com/alternate-mix-pdf) | Page selection, ZIP output, paper-layout controls and front/back scan interleaving solve established document tasks. | Close these practical gaps while preserving local processing and explicit fidelity limits. |
| [DevToys](https://devtoys.app/) | Offline Base64, JWT, diff and hashing tools are established. | Favor a direct task such as verifying a checksum manifest or inspecting exact JSON differences over a larger menu of generic codecs. |
| [Diffchecker](https://www.diffchecker.com/) | Word/character precision and comparison controls already exist. | Add useful local exports and visible Unicode/whitespace diagnosis, without unsupported claims about competitors uploading all text. |
| [CalculatorSoup feet/inches](https://www.calculatorsoup.com/calculators/construction/feetandinches.php) and [timeanddate](https://www.timeanddate.com/worldclock/converter.html) | Mixed measurement input and time-zone conversion are established. | Combine these tasks with explicit interpretation, row errors and export, rather than adding obscure units for catalog size. |

## Review of every existing tool

Each tool appears once below. Version numbers refer to planned upgrades, not changes to the released baseline. The acceptance examples describe user-visible outcomes; exact implementation contracts and resource limits are frozen when each version starts.

### Image and media tools — 8

| Tool and planned version | Released scope | Upgrade and reason to use it | Acceptance boundary |
| --- | --- | --- | --- |
| **Image Converter** (`image-converter`) — v0.10.0 | JPEG, PNG and WebP conversion. | SVG rasterization, selected ICO frame extraction, multi-size ICO creation, bounded BMP import/export and a named logo/icon download package. Choose transparent or explicit opaque background. | Validate the actual encoding, dimensions, alpha and frame inventory. Never label PNG fallback bytes as another format. See the direction matrix below. |
| **Image Resizer** (`image-resizer`) — v0.10.0 | One raster image with width/height and aspect-ratio control. | Fit, crop/fill and pad to an exact box; manual focal point, no-upscale control and several named output sizes. Useful for logos, profile images and product cards. | No accidental stretching or cropping. Every output meets its chosen dimensions; crop position and padding are previewed. Physical-size calculations state the DPI assumption. |
| **Image Compressor** (`image-compressor`) — v0.10.0 | One image; format-preserving re-encoding. The separate upload workflow already supports a byte target. | Expose/reuse that workflow from the tool, with explicit dimension/format locks, a quality floor and preview; extend it to admitted new inputs and a bounded sequential queue. | Success means the actual file meets the byte cap and all locked constraints. An impossible request produces an honest explanation, never a silent format change or hidden downscale. |
| **HEIC Converter** (`heic-converter`) — v0.10.0 | One HEIC/HEIF to JPEG or PNG; batch HEIC-to-PDF exists separately. | Sequential batch **image** conversion, per-file results and a ZIP download; optional chosen output dimensions. | Reuse the admitted replacement decoder. Check orientation and each output; preserve cancellation and per-file failures. Do not promise HDR, depth, Live Photo preservation or reverse HEIC encoding. |
| **EXIF Viewer / Remover** (`exif-viewer-remover`) — v0.11.0 | Metadata inspection and byte-level removal for a qualified baseline JPEG subset. | Before/after metadata comparison, bounded batch cleaning and a local metadata report; separately qualify PNG/WebP metadata removal. | Preserve existing JPEG image payload, required orientation and admitted color profiles. State what remains. New formats need format-specific verification; do not claim all identifying information disappears. |
| **Image to Text** (`image-to-text`) — v0.11.0 | Printed English in JPEG/PNG/WebP to text. | Crop/rotate before recognition, editable text with uncertain regions highlighted, selected PDF pages to text, and a small qualified language expansion. Useful for scans that need review before reuse. | Report accuracy by admitted language and document class. Preserve page order and cancellation. An uncertainty indicator is a review aid, not a calibrated probability. PDF rendering is a separate prerequisite. |
| **Background Remover** (`background-remover`) — v0.11.0 | Automatic U2NETP mask to transparent PNG. | Erase/restore brush, undo, edge preview and background replacement, followed by admitted crop/pad controls. Users can fix an imperfect mask without another editor. | Check edited alpha and undo behavior, output geometry and stale-operation cancellation. Preserve the current model and its notices; do not imply that manual controls improve automatic hair recognition. |
| **MP4 to MP3** (`mp4-to-mp3`) — v0.15.0 | First supported AAC track to fixed 44.1 kHz, 192 kb/s MP3. | Select a supported audio track, choose a start/end segment, preview locally and select a small set of speech/music output presets. | Qualify the exact reduced engine for every option. Independently inspect track, channel count, output rate and duration; keep source/relink delivery aligned with any changed binary. More containers/codecs remain separate work. |

### Document tools — 5

| Tool and planned version | Released scope | Upgrade and reason to use it | Acceptance boundary |
| --- | --- | --- | --- |
| **Merge PDF** (`merge-pdf`) — v0.11.0 | Whole-document concatenation; selected-page assembly already exists in PDF Packet. | Route advanced selection to PDF Packet; add thumbnail ordering and duplex-scan interleaving, including reversed back-page order. | The displayed final sequence matches the downloaded pages. Unequal front/back sets require an explicit choice; no dropped or duplicated pages without user intent. |
| **Split PDF** (`split-pdf`) — v0.11.0 | Explicit page groups with individual downloads. | Visual selection, every-N/odd/even presets, meaningful output names and one ZIP. | Check page membership/order, collision-safe names and exact archive contents. Byte-size and bookmark splitting remain separately qualified follow-on work. |
| **Images to PDF** (`images-to-pdf`) — v0.11.0 | JPEG/PNG, one image per page; pixels map to PDF points. | A4, Letter, Legal and custom paper; margins, orientation, fit/crop and contact sheets. Reuse admitted WebP/HEIC conversion for broader input. | Independently check page dimensions, placement and clipping. Never crop without visible choice. Keep ordering and existing source limits unless measured qualification changes them. |
| **PDF to JPG / PNG** (`pdf-to-image`) — v0.11.0 | Selected-page rendering at 72/150/300 DPI, individual downloads; slide workflow already offers byte limits. | Reuse slide export; add page thumbnails, one ZIP and exact pixel-size output. | Validate count, order, filenames and dimensions while preserving rotation and page appearance. Embedded-image extraction is a distinct later mode, not a synonym for rendering a page. |
| **Compress PDF** (`compress-pdf`) — v0.11.0 | Lossless structural QPDF compression, suitability guidance and explicit no-reduction feedback. | Optional requested maximum-byte check, actual pass/not-met status and appropriate links to split/document-preparation options. Investigate an explicitly lossy scanned-document mode separately. | Measure the downloaded output against the entered cap; do not imply lossless processing can reach every target. Preserve fidelity checks; never silently rasterize searchable text or discard interactive content. |

### Text tools — 5

| Tool and planned version | Released scope | Upgrade and reason to use it | Acceptance boundary |
| --- | --- | --- | --- |
| **Slugify Text** (`slugify`) — v0.12.0 | One title to a URL slug. | Bulk titles, explicit ASCII-folding/Unicode-preserving modes, collision and empty-result detection, optional deterministic suffixes and original-to-slug export. | Preserve the single-item mode. Show lossy changes; handle combining characters and non-Latin input explicitly. Batch uniqueness does not prove that a URL is available. |
| **Text / HTML Converter** (`html-text-extractor`) — v0.12.0 | Bidirectional text/HTML conversion with extraction options and local file handling. | Select an HTML table for CSV/TSV; extract a separate list of link text and destinations. | Specify merged/nested-cell behavior, quotes and embedded newlines. Provide a spreadsheet-safe export choice. No remote fetch or execution of supplied markup. |
| **Word / Character Counter** (`word-character-counter`) — v0.12.0 | Words, graphemes, non-whitespace characters and lines. | UTF-8 byte/code-point/UTF-16 budgets plus an invisible-character and line-ending inspector with previewed cleanup. | Preserve existing count definitions. Never automatically remove meaningful joiners or bidi controls; copy only the explicitly accepted result. |
| **Text Diff** (`text-diff`) — v0.12.0 | Line-by-line comparison. | Word/character changes within lines, visible whitespace/Unicode differences, local file input and downloadable comparison. | Comparison-only normalization is labeled; original text remains intact. The export agrees with the visible diff, including changed numbers and invisible characters. |
| **Markdown / HTML Converter** (`markdown-to-html`) — v0.12.0 | Bidirectional CommonMark/HTML conversion. | Explicit GFM mode for tables, task lists and strikethrough; file import/export and clear conversion-loss warnings. An inert preview needs separate qualification. | Preserve CommonMark mode. Supported round trips have fixtures; unsupported structures generate specific warnings. Preview must not run supplied scripts or load remote resources. |

### Developer tools — 9

| Tool and planned version | Released scope | Upgrade and reason to use it | Acceptance boundary |
| --- | --- | --- | --- |
| **JSON Formatter / Validator** (`json-formatter`) — v0.12.0 | Strict, token-preserving format/minify/validate. | Duplicate-member diagnostics with positions, path/occurrence navigation, file handling and structural comparison retaining exact numeric/string tokens. | Never silently choose or delete a duplicate member. Define ordering and representation differences, including `1` versus `1.0`, without losing large identifiers. |
| **QR Code Generator** (`qr-code-generator`) — v0.12.0 | Text/URL to a fixed-size PNG with quiet zone. | Wi-Fi, contact, email and URL forms; SVG/PNG export; print size and integer module scaling; optional printable label and local decode-back check. | Verify exact payload and quiet-zone geometry. Show structured escaping. No redirect account, dynamic tracking or first-release logo overlay; local decoding is not a guarantee for every camera/printer. |
| **Password Generator** (`password-generator`) — v0.12.0 | Cryptographically random passwords with character-class controls. | Memorable passphrases from a pinned licensed word list and explicit allowed-character/ambiguous-character controls. | Uniform secure sampling, impossible-policy refusal and no persistence. Explain generation choices without guessed crack-time claims or collection of existing passwords. |
| **UUID Generator** (`uuid-generator`) — v0.12.0 | UUID v4, including batches. | UUID v7, version/field inspection and TXT/CSV/JSON batch export. | Use RFC 9562 vectors; define clock rollback and same-millisecond behavior. Explain the timestamp disclosure and retain secure randomness. |
| **Base64 Encoder / Decoder** (`base64-encoder-decoder`) — v0.12.0 | Strict UTF-8 text Base64/Base64URL. | File-to-Base64/data URL and Base64-to-file with separate text/binary views, size estimates and cancellation. | Byte-exact round trips include non-UTF-8 data. Strict alphabet/padding policy, bounded allocation and no automatic opening/execution of decoded files. |
| **URL Encoder / Decoder** (`url-encoder-decoder`) — v0.12.0 | Component or whole-URI percent encoding/decoding. | Ordered query-parameter table, repeated/empty values, explicit form encoding and one decode layer at a time. | Distinguish `+`, `%2B`, `%20` and `%252F`; preserve repeated keys. Never navigate to or fetch supplied URLs. |
| **JWT Decoder** (`jwt-decoder`) — v0.12.0 | Unverified header/payload inspection. | `iat`/`nbf`/`exp` timeline against a chosen time/skew, claim comparison and user-reviewed redacted export. | Keep the unverified status prominent. Chronology does not prove authenticity; no signing, key retrieval or token alteration in this upgrade. |
| **Regex Tester** (`regex-tester`) — v0.12.0 | Bounded JavaScript matches/captures in a terminable worker. | Named match/nonmatch cases, capture expectations, literal replacement preview and downloadable test/match output. | Keep the engine/flag contract and timeout for every mode. No executable replacement functions; check zero-length matches, Unicode offsets and output bounds. |
| **Hash Generator** (`hash-generator`) — v0.12.0 | SHA-256/384/512 of text. | Local file checksums, expected-hash comparison and import/export of bounded checksum manifests with missing/extra/mismatch results. | Hash raw bytes; detect altered data and filename collisions. Matching a supplied checksum is not publisher authentication. Large-file streaming needs a qualified incremental engine. |

### Converter tools — 13

The first twelve are assigned to v0.13.0; Currency is assigned to v0.14.0. Table modes must show original input, interpreted units, result, rounding and per-row errors before export. Bad rows are never silently discarded.

| Tool and planned version | Released scope | Upgrade and reason to use it | Acceptance boundary |
| --- | --- | --- | --- |
| **Length Converter** (`length-converter`) — v0.13.0 | One decimal measurement across eight units. | Mixed feet/inches/fractional inches and a bounded cut-list or dimension-table conversion. | `5 ft 10.5 in` becomes `179.07 cm`. Show fractional rounding; refuse ambiguous notation. Preserve existing decimal-input compatibility. |
| **Weight Converter** (`weight-converter`) — v0.13.0 | One value in g/kg/lb/oz. | Combined pounds/ounces and table conversion for parcels or ingredient weights. | `10 lb 8 oz` becomes `4.762719885 kg`; normalize carries explicitly. Mass ounces never silently mean fluid or troy ounces. |
| **Temperature Converter** (`temperature-converter`) — v0.13.0 | Absolute Celsius/Fahrenheit/kelvin readings. | Reading/change modes and a pasted measurement column. | A `1 °C` reading is `33.8 °F`; a `1 °C` change is `1.8 °F`. Absolute-zero checks apply to readings, not changes. |
| **Volume Converter** (`volume-converter`) — v0.13.0 | Metric, US liquid and Imperial volume. | Explicit cooking-measure systems, fractions and recipe-volume scaling. | Distinguish US customary and 250 mL metric cups. Require a selected measure system; no automatic ingredient-density conversion. |
| **Area Converter** (`area-converter`) — v0.13.0 | Converts a supplied area. | Calculate and total rectangular areas from itemized dimensions in explicit units. | `10 ft × 12 ft` is `120 ft²` / `11.1483648 m²`; sum before display rounding. No irregular-shape or survey-accuracy claim. |
| **Speed Converter** (`speed-converter`) — v0.13.0 | Five speed units. | Running/cycling pace and time for a selected distance. | `5:00 min/km` is `12 km/h`; handle zero speed/nonfinite pace explicitly. No performance-prediction model. |
| **Data Storage Converter** (`data-storage-converter`) — v0.13.0 | Exact decimal/binary bit and byte amounts. | Size/bandwidth transfer-time worksheet with ideal and user-adjusted throughput estimates. | `1 GB` at `100 Mbit/s` is `80 s` ideal. Distinguish bit/byte, GB/GiB and entered efficiency; no network speed test or completion guarantee. |
| **Pressure Converter** (`pressure-converter`) — v0.13.0 | Absolute pressure conversion. | Absolute/gauge mode with entered ambient pressure or an explicitly selected standard assumption. | Zero gauge plus `101325 Pa` ambient equals `101325 Pa` absolute. Permit valid negative gauge values but refuse negative absolute output. |
| **Energy Converter** (`energy-converter`) — v0.13.0 | Energy-unit conversion. | Entered tariff or constant-power runtime worksheet. | `10 kWh × 0.20 per kWh = 2.00` variable cost. Show currency and exclude unentered taxes, standing charges and efficiency assumptions. |
| **Power Converter** (`power-converter`) — v0.13.0 | Watts and distinct horsepower definitions. | Appliance power × hours table with energy totals and optional entered cost. | `1500 W × 2 h = 3 kWh`; state constant-load/duty assumptions. No invented device consumption data. |
| **Fuel Economy Converter** (`fuel-economy-converter`) — v0.13.0 | Reciprocal US/Imperial/metric economy conversion. | Trip fuel/cost comparison for two entered scenarios. | `300 km` at `7.5 L/100 km` needs `22.5 L`. Preserve gallon distinctions; no route service, live fuel prices or emissions assumptions. |
| **Angle Converter** (`angle-converter`) — v0.13.0 | Decimal angles; qualified approximate radians. | Degrees/minutes/seconds and an optional separately labeled normalized view. | Negative `10°30′` means `−10.5°`; test carry and bounds. Never silently replace `450°` by `90°`. |
| **Currency Converter** (`currency-converter`) — v0.14.0 | Current dated ECB reference snapshot. | Batch conversions and an export carrying the rate date/source/rounding, then a bounded historical-date mode. | One batch uses one snapshot. Missing rates remain explicit; a nonpublication date never silently becomes another date. Reference estimates are not transaction quotes. |

### Time and math tools — 5

| Tool and planned version | Released scope | Upgrade and reason to use it | Acceptance boundary |
| --- | --- | --- | --- |
| **Time Arithmetic** (`time-arithmetic`) — v0.14.0 | Two nonnegative H:MM durations. | Paste a duration list, include seconds, total rows and export decimal hours; signed subtraction is an explicit mode. | `1:30 + 0:45 = 2:15 = 2.25 h`. Long totals do not wrap at midnight. Separate durations from calendar/time-zone calculations. |
| **Timestamp / Date Converter** (`timestamp-date-converter`) — v0.14.0 | Seconds/milliseconds and explicit UTC offsets. | IANA-zone conversion and timestamp-table export for log comparison. | Keep timestamp units explicit. Show both choices for ambiguous local times and explain nonexistent times. Qualify zone data freshness and supported browser/date range. |
| **Age Calculator** (`age-calculator`) — v0.14.0 | Calendar age, elapsed periods and next birthday. | Milestone-date calculation and optional local labeled age table. | Preserve existing February 29/month-end conventions and test range boundaries. Dates/labels stay local; no legal-eligibility conclusion. |
| **Calculator** (`calculator`) — v0.14.0 | Basic arithmetic with expression URL sharing. | A local labeled calculation sheet, copy/export and deliberate Share instead of automatic URL updates; retain old shared-link reading. | Bounded parsing without `eval`; ordinary new entry stays out of the URL. Exact decimal/fraction mode needs a separate numeric contract; do not silently change arithmetic semantics. |
| **Percentage Calculator** (`percentage-calculator`) — v0.14.0 | Five exact-decimal percentage modes. | Reverse percentages, sequential adjustments and percentage-point comparison. | `80 after 20% off` gives `100`; two 10% reductions give 19% overall; 40% to 50% is +10 points/+25% relative. Refuse undefined inverse cases. |

## Image conversion directions

Reading a format and writing that format are separate capabilities. Each admitted direction must be tested with actual output bytes and a documented format subset.

| Input → output | Assignment | Meaning |
| --- | --- | --- |
| SVG → PNG/JPEG/WebP | v0.10.0 | Render accepted vector content at explicit dimensions. State unsupported text/fonts/resources; no external fetch or executable document embedding. |
| ICO → PNG/JPEG/WebP | v0.10.0 | Inspect/select an admitted PNG-backed or DIB-backed frame; expose its actual size. |
| PNG/JPEG/WebP → ICO | v0.10.0 | Create a selected set of icon sizes, preview each and independently decode the result. |
| BMP → PNG/JPEG/WebP | v0.10.0 | Start with a bounded 24/32-bit subset; validate orientation, row padding and alpha semantics. |
| PNG/JPEG/WebP → BMP | v0.10.0 | Explicit 24-bit opaque export with chosen background. More variants are not implied. |
| HEIC/HEIF → JPEG/PNG | Existing; v0.10.0 batch-image refinement | Keep the admitted decoder and limitations. |
| TIFF pages → PNG/JPEG | Version TBD, qualification | Define selected-page, compression, bit-depth, color and memory support before assignment. |
| PNG/JPEG → SVG | Version TBD, tracing qualification | Approximate logo/line-art vectorization with preview and detail controls. A raster wrapped in SVG does not qualify. |
| Animated GIF/APNG/WebP | Version TBD | Separate frame extraction from preserving an animation; no silent first-frame conversion. |
| AVIF/JPEG XL/PSD/RAW and HEIC encoding | Version TBD | Establish useful input/output pairs, browser/runtime support, resources and distribution materials before selecting a codec. |

[Photopea's tracing documentation](https://www.photopea.com/learn/vg-vectorize) illustrates why raster-to-vector conversion is a different task. [Canvas encoding documentation](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob) documents PNG fallback and resolution metadata; a successful API call does not establish the requested encoding or arbitrary DPI. [SVG image restrictions](https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image) support a conservative image context, with browser qualification still required.

## Shared product acceptance

- Keep existing slugs and simple modes. A new export option does not require a new tool identity or thin format-pair SEO page.
- Offer a preview of interpretation and loss: crop, transparency flattening, metadata retained, table fields, normalized text, selected frame/page, units and rounding.
- Use bounded sequential processing for file batches by default; cancellation, Reset, replacement and route exit must invalidate stale output. Aggregate limits are explicit before implementation.
- Downloads must match the requested format and accepted result. ZIP and table exports have stable, collision-safe names, no silent omissions and an explicit partial-failure summary.
- Spreadsheet exports distinguish exact data from spreadsheet-safe text handling; arbitrary labels must not become executable formulas on opening a file.
- Keep file/text processing local and preserve current privacy, accessibility, worker policy and lifecycle behavior. No new offline claim follows merely from local execution.
- Preserve source, notices and recipient materials for the exact distributed codecs. Existing admitted bytes do not require repeated qualification; changed bytes require affected qualification.
- Complete affected unit/component/adapter tests independently, then integration and browser/package checks on the assembled candidate. Reuse evidence only where its inputs and contract still apply.
- Publish worked examples showing the finished task and its limitations. Do not promise traffic, AdSense approval, perfect OCR, universal compatibility or guaranteed external-form acceptance.

## Evidence and measurement

Use the existing privacy-safe tool-opened, executed and result-copied aggregates to observe adoption after release. Counts are events, not people; current telemetry does not establish a return-visitor rate or a complete funnel. Compare equivalent periods and disclose sample size and instrumentation changes. Any new completion metric needs an explicit privacy/contract decision; do not send filenames, exact file properties, input values or results.

For each delivered upgrade, retain a concrete demonstration of the intended job: an independently decoded icon package, an image satisfying its selected constraints, a correctly interleaved scan, a checksum mismatch, a lossless JSON comparison, or a table with units and row errors. These are acceptance examples, not substitutes for actual usage evidence.

## Primary technical references

These sources constrain semantics and qualification; their existence is not proof that a feature already works in this application.

- [Tesseract.js scope](https://github.com/naptha/tesseract.js): PDF input requires separate rendering/orchestration.
- [FFmpeg documentation](https://ffmpeg.org/ffmpeg.html): stream/segment options must be checked against the reduced shipped engine.
- [UUID RFC 9562](https://www.rfc-editor.org/rfc/rfc9562.html): v7 fields and examples.
- [WHATWG URL Standard](https://url.spec.whatwg.org/#application/x-www-form-urlencoded): form encoding and ordered parameter semantics.
- [GitHub Flavored Markdown](https://github.github.com/gfm/): extension syntax and expected conversion behavior.
- [DENSO WAVE QR geometry](https://www.qrcode.com/en/howto/code.html/index.html): quiet zone and physical module sizing.
- [Web Crypto digest](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest): the existing digest API requires the complete input in memory; streaming needs a separate qualified choice.
- [NIST temperature quantities](https://www.nist.gov/pml/special-publication-811/nist-guide-si-chapter-8): distinguish readings from intervals.
- [NIST conversion factors](https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9): retain exact defining relationships and identify approximations.
- [IANA time-zone data](https://www.iana.org/time-zones) and [Temporal specification](https://tc39.es/proposal-temporal/): zone freshness and explicit ambiguity handling; browser support is separately qualified.
- [ECB reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html): dated informational rates and historical data, with explicit application cache/fallback rules still required.

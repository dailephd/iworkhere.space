# Existing-tool upgrade decisions

The [v0.11.0 release status](project-status.md#v0110-image-conversion-and-photo-preparation) and [v0.12.0 release status](project-status.md#v0120-animation-and-multipage-images) record accepted implementation and deferrals. The research and future delivery assignments below retain their original scope. On 2027-01-01, the first scientific release was moved to v0.13.0; the remaining existing-tool upgrade milestones now run from v0.14.0 through v0.20.0.

**Planned product direction, researched December 17, 2026.** All **45 existing tools** have been reviewed through **316 candidate records**, with explicit selections, alternatives and deferrals. This revision supersedes the narrow future program in [PR #87](https://github.com/dailephd/iworkhere.space/pull/87); it does not change the completed v0.9.0 release.

Use this document to decide **what should be added**. Use [UTILITY_RESEARCH.md](UTILITY_RESEARCH.md) for **what could be added**, the full per-tool ranking, official feature sources and dated demand ledgers. [ROADMAP.md](ROADMAP.md#existing-tool-upgrade-program) owns version scope and acceptance. A research candidate is not automatically a shipping commitment.

## Selection method

1. Prefer a concrete additional job with directly measured demand: graphing, a named time zone, QR reading, actual vectorization, a supported file direction or a reusable document output.
2. Where only parent-task demand exists, use the missing user outcome and established product evidence, while labeling feature order **provisional**. A million searches for a counter do not mean a million searches for its byte inspector.
3. Keep delivery dependencies separate. Scientific expressions precede graphing; still/frame semantics precede animation; rendering precedes PDF OCR. Neither dependency changes the popularity measurement.
4. Preserve useful broad scope with named milestones. Format complexity is a reason to qualify exact behavior, not to quietly remove every meaningful upgrade.
5. Reassess unmeasured modes with actual query/completion evidence before expanding them further. Do not fabricate a total popularity score, traffic forecast or comparison with every utility site.

The main numerical cohort is **US, November 2026, Semrush estimated average monthly searches**, observed December 17. It is a rolling-average estimate, not visits or exact November counts. Live-check images, October/September snapshots and other markets remain separate. Sources and caveats are retained in the [research method](UTILITY_RESEARCH.md#method-and-limits) and per-tool ledgers.

## Measured new-task opportunities

This table orders the strongest authenticated additional-task signals within the comparable November US cohort. Ties remain ties. It does not rank every control or include enormous parent queries for tasks we already support. The completed research includes smaller signals as well.

| Estimated monthly searches | Additional task | Existing owner and decision | Source |
| ---: | --- | --- | --- |
| 1,830,000 | Graphing calculator | Calculator: selected bounded graphing after function foundation | [Semrush / Desmos](https://www.semrush.com/website/desmos.com/overview/) |
| 1,830,000 | Time-zone converter | Timestamp/Date: named-zone and multi-city modes | [Semrush / World Time Buddy](https://www.semrush.com/website/worldtimebuddy.com/overview/) |
| 1,830,000 | Tip calculator | Percentage: explicit tip and split-bill mode | [Semrush / Omni](https://www.semrush.com/website/omnicalculator.com/overview/) |
| 1,500,000 | Scientific calculator | Calculator: real function/angle-mode expansion | [Semrush / GeoGebra](https://www.semrush.com/website/geogebra.org/overview/) |
| 1,500,000 | Ratio calculator | Calculator: ratio/proportion solver | [Semrush / Calculator.net](https://www.semrush.com/website/calculator.net/overview/) |
| 1,500,000 | GIF maker | Image Converter: animation; query includes both still and video creation intent | [Semrush / Ezgif](https://www.semrush.com/website/ezgif.com/overview/) |
| 1,220,000 each | Area calculator; volume calculator | Area/Volume: dimensions-to-quantity, not only known-value conversion | [Semrush / Omni](https://www.semrush.com/website/omnicalculator.com/overview/) |
| 823,000 | Fraction calculator | Calculator: exact fractions and mixed numbers | [Semrush / Math Salamanders](https://www.semrush.com/website/math-salamanders.com/overview/) |
| 450,000 | Date calculator | Timestamp/Date: calendar arithmetic and difference | [Semrush / DateCalculator](https://www.semrush.com/website/datecalculator.org/overview/) |
| 450,000 | PDF to Word | Document/OCR program: scoped discovery/admission; task includes non-OCR PDFs | [Semrush / Investintech](https://www.semrush.com/website/investintech.com/overview/) |
| 165,000 | QR code scanner | QR: image/screenshot reading; broader query includes non-browser intent; online-specific query is 8,100 | [Semrush / ScanQR](https://www.semrush.com/website/scanqr.org/overview/), [online subset](https://www.semrush.com/website/scanbot.io/overview/) |
| 90,500 | MP4 to GIF | Image animation: explicit motion-import qualification | [Semrush / Ezgif](https://www.semrush.com/website/ezgif.com/overview/) |
| 74,000 | Time clock calculator | Time Arithmetic: start/end/break worksheet | [Semrush / CalculateHours](https://www.semrush.com/website/calculatehours.com/overview/) |
| 60,500 | Pace calculator | Speed: pace/time/distance and splits | [Semrush / Active](https://www.semrush.com/website/active.com/overview/) |
| 33,100 each | AVIF to JPG; WAV to MP3 | Image/media: explicit new input directions | [Semrush / Cloudinary](https://www.semrush.com/website/cloudinary.com/overview/), [SoundAndGo](https://www.semrush.com/website/soundandgo.com/overview/) |
| 27,100 each | Gas calculator; PDF to Excel | Fuel: trip cost; OCR: reviewed table export, not universal PDF→Excel fidelity | [Semrush / FuelEconomy](https://www.semrush.com/website/fueleconomy.gov/overview/), [Investintech](https://www.semrush.com/website/investintech.com/overview/) |
| 22,200 | JSON viewer | JSON: exact tree/path exploration | [Semrush / JSONFormatter](https://www.semrush.com/website/jsonformatter.org/overview/) |
| 14,800 each | PNG to ICO; MP3 cutter | Image: icon containers; Media: segment editing | [Semrush / ConvertICO](https://www.semrush.com/website/convertico.com/overview/), [MP3Cut](https://www.semrush.com/website/mp3cut.net/overview/) |
| 8,100 | JSON compare | JSON: structural comparison | [Semrush / JSONDiff](https://www.semrush.com/website/jsondiff.com/overview/) |
| 1,900 | Wi-Fi QR code generator | QR: dedicated payload form | [Semrush / QiFi](https://www.semrush.com/website/qifi.org/overview/) |

The separately dated **live US image checks** give PNG→SVG **40,500**, SVG→PNG **33,100**, AVIF→PNG **27,100**, TIFF→PNG **2,400**, PNG→TIFF **1,000**, PNG→AVIF **1,000**, TGA→PNG **1,000**, PNG→TGA **480**, JXL→PNG **140** and PNG→JXL **70**. The widget did not expose a database month, so these are not spliced into the November ranking. Each observation and URL is in the [image demand ledger](UTILITY_RESEARCH.md#demand-ledger-and-interpretation).

High parent-task signals also justify making existing workflows better: Background Remover, Word Counter, Password Generator, HEIC export and the PDF tools. They do not establish a precise popularity order for brushes, word lists, batch buttons or page controls. Those recommendations remain explicitly inferred.

## Preserve existing strengths

The [registry](../src/module/tool/registry.ts), [guide](../src/module/tool/guide.ts) and [workflow registry](../src/module/workflow/registry.ts) remain the baseline. Reuse rather than rebuild:

- Image upload preparation already has byte/dimension targets; new work exposes and extends its controls and format reach.
- HEIC Photos to PDF already batches ordered photos; batch HEIC **image downloads** are a different addition.
- PDF Packet already mixes selected/reordered/repeated PDF pages and images. New work makes this visual and adds interleaving/navigation.
- PDF Pages for Slides already offers selected pages, 72/150/300 DPI and per-image byte limits. Exact custom dimensions/ZIP and original-image extraction are distinct additions.
- JSON already preserves tokens, duplicate occurrences, large values, order and escape spelling. Keep those guarantees in formatter/viewer/diff; destination conversions must refuse or disclose loss.
- Text/HTML and Markdown/HTML already run in both directions; grapheme counting, UUIDv4 batches, Base64URL and bounded regex workers already exist.

Private values/files stay local; broad format coverage is not permission for arbitrary resource fetching. Keep simple controls prominent and advanced modes discoverable. Actual completed workflows, honest loss previews and dependable exports are the proposed reasons to return; no claim is made that every individual feature is exclusive.

## Decisions for all 45 tools

Ranks below follow each tool's reviewed recommendations. An unmeasured rank is a product judgment supported by the linked research, not a numerical popularity claim. The selected scope column is narrower than the complete candidate list.

### Math — 2 tools

| Existing tool and research | Ranked additions | Popularity evidence | Selected scope and first version |
| --- | --- | --- | --- |
| [Calculator](UTILITY_RESEARCH.md#calculator) (`calculator`) | 1 Graphing; 2 scientific and ratio/proportion (tie); 4 exact fractions; then calculation sheet/history | Direct new-task estimates: graphing 1.83M, scientific/ratio 1.5M, fractions 823K. Scientific/fraction foundation precedes graphing in implementation. | **v0.16.0:** Scientific, exact fractions, ratio solver, local calculation sheet and bounded graphing. No general symbolic algebra. |
| [Percentage Calculator](UTILITY_RESEARCH.md#percentage-calculator) (`percentage-calculator`) | 1 Tip/bill split; 2 reverse/sequential percentages; 3 percentage-point comparison; 4 discount/margin and local worksheet | Tip calculator 1.83M is an additional-task signal. Ordering of the other modes is provisional; preserve the five existing modes. | **v0.16.0:** Tip/split, missing-base and sequential changes, percentage points, explicit markup versus margin. |

### Time — 3 tools

| Existing tool and research | Ranked additions | Popularity evidence | Selected scope and first version |
| --- | --- | --- | --- |
| [Timestamp / Date Converter](UTILITY_RESEARCH.md#timestamp-date-converter) (`timestamp-date-converter`) | 1 Named-zone/multi-city conversion; 2 date arithmetic; 3 business-day calculation; 4 timestamp tables and explicit precision | New tasks: time-zone converter 1.83M and date calculator 450K. Business-day and batch ordering is inferred. | **v0.16.0:** IANA zones and DST ambiguity, calendar arithmetic, user holidays, integer-precise micro/nanoseconds and batch timestamps. |
| [Time Arithmetic](UTILITY_RESEARCH.md#time-arithmetic) (`time-arithmetic`) | 1 Start/end/break time cards; 2 duration lists; 3 elapsed date-times; 4 schedule/segment worksheet | Time clock calculator 74K; duration-add query 8.1K. Elapsed/schedule ordering is provisional; no labor-law assumptions. | **v0.16.0:** Local time cards and duration totals; explicit overnight/DST semantics; export with assumptions. |
| [Age Calculator](UTILITY_RESEARCH.md#age-calculator) (`age-calculator`) | 1 Milestone dates/calendar export; 2 age-gap/local roster; 3 inverse birthdate range; 4 multi-date timeline | Age calculator 1.22M is existing-task demand. All new-mode ordering is provisional. | **v0.16.0:** Milestones, age gaps and bounded roster. Existing as-of date and next-birthday behavior are not new. |

### Image — 7 tools

| Existing tool and research | Ranked additions | Popularity evidence | Selected scope and first version |
| --- | --- | --- | --- |
| [Image Converter](UTILITY_RESEARCH.md#image-converter) (`image-converter`) | 1 Animation; 2 real raster-to-SVG; 3 SVG rasterization; 4 AVIF both ways; 5 ICO; then TIFF/BMP and specialized directions | GIF maker 1.5M is broad. SVG live checks are separate-period; AVIF→JPG 33.1K and PNG→ICO 14.8K are November. See full direction matrix. | **v0.11.0:** Still/vector/icon. **v0.12.0:** GIF, qualified APNG and animated WebP, TIFF, and qualified MP4 clip-to-GIF. See [admitted formats](modules/ImageConverter.md). **v0.20.0:** TGA/PSD/JXL and HEIC-output decision. |
| [Image Resizer](UTILITY_RESEARCH.md#image-resizer) (`image-resizer`) | 1 Exact-box fit/crop/pad; 2 bounded batch variants; 3 destination presets; 4 physical-size/DPI; 5 subject-aware crop candidate | Bulk resize has direct 1.9K US signal; most controls use parent demand and product precedent. The anomalous 1.83M parent estimate is not used to set global order. | **v0.11.0:** Exact dimensions, focal point, no-upscale, multiple variants and ZIP; physical pixels versus DPI explicit. |
| [Image Compressor](UTILITY_RESEARCH.md#image-compressor) (`image-compressor`) | 1 Useful byte-target mode with locked constraints; 2 WebP/AVIF comparison; 3 batch queue; 4 quality/size preview; 5 palette optimization candidate | Image compressor 49.5K is parent demand. Existing upload target is reused, not counted as a new engine. | **v0.11.0:** Expose and extend existing target workflow with quality floor, format/dimension locks, comparison and batches; qualify palette optimization. |
| [HEIC Converter](UTILITY_RESEARCH.md#heic-converter) (`heic-converter`) | 1 Batch image conversion; 2 broader admitted output; 3 explicit metadata/color policy; 4 multi-image selection; 5 reverse HEIC candidate | HEIC→JPG 201K supports the parent task; batch and reverse encoding have no comparable direct metric here. | **v0.11.0:** Batch JPEG/PNG/WebP image downloads and explicit multi-image selection; HEIC encoder decision milestone v0.20.0. |
| [Background Remover](UTILITY_RESEARCH.md#background-remover) (`background-remover`) | 1 Finished background output; 2 erase/restore and undo; 3 consistent batch framing; 4 edge repair; 5 evaluated automatic-quality improvement | Background remover 1M is parent demand, not a measured brush-feature volume. Broad product-photo task justifies an early increment. | **v0.11.0:** Backgrounds, manual mask correction, batch/product framing and edge controls; comparative model qualification gets an explicit admit/defer result. |
| [Image to Text / OCR](UTILITY_RESEARCH.md#image-to-text) (`image-to-text`) | 1 Multipage image/PDF OCR; 2 searchable PDF; 3 reviewed table→CSV/XLSX; 4 language packs; 5 preprocessing/review; 6 editable DOCX candidate | Image→text 49.5K is core. PDF→Word 450K and PDF→Excel 27.1K are adjacent tasks, not proof OCR alone delivers those conversions. | **v0.14.0:** Multipage, searchable PDF and table extraction are selected milestones. DOCX has a scoped discovery/admission decision, with text-based and scanned paths distinguished. |
| [EXIF Viewer / Remover](UTILITY_RESEARCH.md#exif-viewer-remover) (`exif-viewer-remover`) | 1 Broader web-format metadata; 2 batch before/after; 3 selective policies; 4 usable inspector; 5 HEIC/AVIF/TIFF qualification | EXIF viewer 2.9K/remover 1.6K are parent tasks; new feature ordering is provisional. | **v0.20.0:** PNG/WebP and broader JPEG, selected field policies and batch reports; qualified metadata for new containers shares their format work. |

### Document — 5 tools

| Existing tool and research | Ranked additions | Popularity evidence | Selected scope and first version |
| --- | --- | --- | --- |
| [Merge PDF](UTILITY_RESEARCH.md#merge-pdf) (`merge-pdf`) | 1 Visual page assembly; 2 expose existing mixed-input Packet; 3 duplex interleave; 4 bookmarks/contents; 5 covers/page numbers and preflight | Merge PDF 135K is parent demand. New-feature ordering follows documented workflows and is provisional. | **v0.14.0:** Extend existing PDF Packet: visual order, fronts/backs, navigation and optional numbering. No duplicate packet engine. |
| [Split PDF](UTILITY_RESEARCH.md#split-pdf) (`split-pdf`) | 1 Visual extraction/ZIP; 2 regular presets; 3 split to maximum bytes; 4 bookmarks; 5 text-boundary and double-page scan split | Split PDF 40.5K is older September evidence. Size/bookmark ranks are useful-task judgments, not measured November feature popularity. | **v0.14.0:** Visual groups, presets, size-bound and bookmark splits; explicit qualification decisions for content/scan boundaries. |
| [Images to PDF](UTILITY_RESEARCH.md#images-to-pdf) (`images-to-pdf`) | 1 Print page layout; 2 wider inputs; 3 crop/perspective/deskew; 4 searchable PDF; 5 contact sheets and long-image pagination | JPG→PDF 550K/PNG→PDF 110K are parent tasks; scan/searchable-output feature shares are unknown. | **v0.14.0:** A4/Letter/Legal/custom layout, scan preparation, contact sheets and shared searchable-PDF output; reuse admitted decoders. |
| [PDF to JPG / PNG](UTILITY_RESEARCH.md#pdf-to-image) (`pdf-to-image`) | 1 Preview/ZIP; 2 exact pixel/custom DPI; 3 original embedded-image extraction; 4 batch/crop; 5 new admitted encoders | PDF→JPG 368K is parent demand. Original-image extraction is a separate researched task, not page rendering. | **v0.14.0:** Selected page sets, exact output and authentic image extraction; TIFF/WebP/AVIF where admitted. Existing slide byte limits remain. |
| [Compress PDF](UTILITY_RESEARCH.md#compress-pdf) (`compress-pdf`) | 1 Actual embedded-image optimization; 2 byte objective/quality floor; 3 batch; 4 scan presets; 5 actionable size breakdown | Compress PDF 135K supports improving actual compression. Exact byte targets have separate regional evidence, not a fabricated US count. | **v0.14.0:** Lossless and explicitly lossy image optimization, retaining supported text/vectors; verify final bytes and offer split when unattainable. |

### Text — 5 tools

| Existing tool and research | Ranked additions | Popularity evidence | Selected scope and first version |
| --- | --- | --- | --- |
| [Word / Character Counter](UTILITY_RESEARCH.md#word-character-counter) (`word-character-counter`) | 1 Goals/limits; 2 reading/speaking time; 3 local documents; 4 phrase frequency; 5 byte/Unicode inspector | Word counter 1M and character count 74K are parent demand. Human writing needs precede the advanced byte panel by product judgment. | **v0.15.0:** Budgets, timing assumptions, local document extraction and frequency; qualify DOCX/PDF rather than claim text extraction is universal. |
| [Markdown / HTML Converter](UTILITY_RESEARCH.md#markdown-to-html) (`markdown-to-html`) | 1 GFM; 2 safe styled preview/export; 3 PDF; 4 reverse-conversion loss report; 5 math/diagram candidates | Markdown→HTML 1.9K is existing direction; new-mode ranking is provisional, supported by established editors. | **v0.15.0:** GFM both ways, styled HTML and local PDF, explicit loss reporting; math/diagram qualification. Do not count existing reverse conversion again. |
| [Text / HTML Converter](UTILITY_RESEARCH.md#html-text-extractor) (`html-text-extractor`) | 1 HTML tables↔CSV/TSV; 2 structured text extraction; 3 link/image inventory; 4 text/table→HTML components | Older October text/HTML signals are separate. Structured extraction ranking is functional precedent, not measured share. | **v0.15.0:** Tables, heading/list/link policies, inventories and reverse components; inert local processing and explicit cell-span rules. |
| [Text Diff](UTILITY_RESEARCH.md#text-diff) (`text-diff`) | 1 Word/character precision; 2 normalization controls; 3 file/diff export; 4 choose/merge changes; 5 long-file navigation | Text compare 27.1K is parent demand. Within-tool ranks are provisional. | **v0.15.0:** Precise visual comparison, downloadable patch/report and controlled merge; original and normalized views remain distinct. |
| [Slugify Text](UTILITY_RESEARCH.md#slugify) (`slugify`) | 1 Multilingual/transliteration modes; 2 bulk/CSV; 3 collision/empty detection; 4 replacements/length; 5 path/mapping follow-up | No comparable US feature metric; India slug-generator 1.9K is separate evidence. Ranked by concrete publishing/migration task fit. | **v0.15.0:** Multilingual bulk mapping with collision diagnosis and predictable rules; no false website-availability claim. |

### Developer — 9 tools

| Existing tool and research | Ranked additions | Popularity evidence | Selected scope and first version |
| --- | --- | --- | --- |
| [QR Code Generator](UTILITY_RESEARCH.md#qr-code-generator) (`qr-code-generator`) | 1 Read image/screenshot/camera; 2 Wi-Fi forms; 3 SVG/print export; 4 contact/event forms; 5 bulk labels; 6 branding | Scanner 165K broad / online 8.1K, Wi-Fi 1.9K are additional-task signals. Other form ordering is provisional. | **v0.15.0:** Scanner, structured static generation, vector/print output and labels; no hosted dynamic redirect service. |
| [JSON Formatter / Validator](UTILITY_RESEARCH.md#json-formatter) (`json-formatter`) | 1 Tree/path viewer; 2 exact structural compare; 3 JSON↔CSV/TSV; 4 JSON↔YAML; 5 queries/schema; 6 NDJSON/XML candidates | Viewer 22.2K and compare 8.1K are additional tasks. CSV/YAML/schema ordering has product precedent but no authenticated feature volume. | **v0.15.0:** Tree, comparison, CSV/YAML and query/schema. Preserve exact tokens/duplicate occurrences in format/view/diff; refuse or disclose loss in destination conversions. |
| [Password Generator](UTILITY_RESEARCH.md#password-generator) (`password-generator`) | 1 Memorable passphrases; 2 policy controls; then generation-space explanation and bounded batch output (provisional order) | Password generator 2.74M is parent only; passphrase versus policy ranking is inferred. | **v0.19.0:** Pinned licensed word list, uniformly secure generation and explicit policy feasibility; check existing exclusions before adding duplicates. |
| [UUID Generator](UTILITY_RESEARCH.md#uuid-generator) (`uuid-generator`) | 1 UUIDv7; 2 inspect/validate; 3 deterministic v5; 4 additional output layouts | No comparable feature query estimate. Standards and actual platform adoption support the task; ranking is provisional. | **v0.19.0:** v7/v5 and field/timestamp inspection, preserving existing v4 batches; timestamp disclosure and clock behavior explicit. |
| [Base64 Encoder / Decoder](UTILITY_RESEARCH.md#base64-encoder-decoder) (`base64-encoder-decoder`) | 1 Binary file/image conversion; 2 data URLs; 3 byte/text/charset views; 4 batch/file handling | Base64 decode 40.5K/encode 9.9K are older October parent signals. Binary feature order is inferred. | **v0.19.0:** Byte-exact file↔Base64/data URL, bounded previews and decoding; Base64URL already exists. |
| [URL Encoder / Decoder](UTILITY_RESEARCH.md#url-encoder-decoder) (`url-encoder-decoder`) | 1 Query parser/builder; 2 form mode; 3 per-line batch; 4 layered decode; 5 Unicode host/UTM follow-up | URL encoder 6.6K is parent. Query/layer feature ranking is provisional. | **v0.19.0:** Retain original input and duplicate/empty parameter semantics; preview encoding changes from editing/reserialization, with explicit +/space and layered-decode rules. |
| [JWT Decoder](UTILITY_RESEARCH.md#jwt-decoder) (`jwt-decoder`) | 1 Claim timeline; 2 optional local signature verification; 3 expected claims; 4 compare/redact; 5 local JWK import | JWT decode 12.1K is parent. Verification/timeline ordering uses official product precedent, not measured shares. | **v0.19.0:** Timeline, expected-claim checks, comparison and qualified local verification with user keys; unverified decode remains clearly labeled. |
| [Regex Tester](UTILITY_RESEARCH.md#regex-tester) (`regex-tester`) | 1 Replacement preview; 2 named cases; 3 explanation; 4 capture export; 5 real second-engine decision | Regex tester 12.1K is parent; per-feature ranks are provisional. | **v0.19.0:** Replacement, test sets, extraction and supported-syntax explanation; explicit PCRE2 qualification decision, no engine emulation claim. |
| [Hash Generator](UTILITY_RESEARCH.md#hash-generator) (`hash-generator`) | 1 File verification; 2 manifests; 3 HMAC; 4 byte/encoding views; 5 extra algorithms/password-hash candidates | Comparable feature demand unknown. Established checksum workflows justify a substantive expansion beyond text hashing. | **v0.19.0:** Local file checksums/manifests/HMAC with incremental-engine qualification; password hashes remain an explicit later decision. |

### Converter — 13 tools

| Existing tool and research | Ranked additions | Popularity evidence | Selected scope and first version |
| --- | --- | --- | --- |
| [Area Converter](UTILITY_RESEARCH.md#area-converter) (`area-converter`) | 1 Shape-to-area; 2 composite rooms/walls and cutouts; 3 material quantities/cost; 4 planar plot candidate | Area calculator 1.22M supports geometry, not a particular shape or export control. | **v0.16.0:** Rectangle/circle/triangle/trapezoid, composite net/gross area and entered material coverage. Surveying stays outside first scope. |
| [Volume Converter](UTILITY_RESEARCH.md#volume-converter) (`volume-converter`) | 1 Capacity from dimensions; 2 cooking fractions; 3 ingredient mass/volume; 4 recipe scaling; 5 partial-fill geometry | Volume calculator 1.22M; literal query oz to ml 135K is ambiguous between mass/fluid intent. Ingredient signal is October and separate. | **v0.16.0:** Box/cylinder and admitted shapes first; cooking/ingredient/recipe work follows in v0.18.0 with Weight/Temperature. |
| [Length Converter](UTILITY_RESEARCH.md#length-converter) (`length-converter`) | 1 Mixed feet/inches/fractions; 2 measurement arithmetic/scale; 3 cut-list table; 4 tolerance follow-up | cm→in 1.5M and mm→in 823K are existing tasks; new-feature order is provisional. | **v0.18.0:** Mixed/fractional measures, drawing scale and useful measurement lists; exact/rounded difference visible. |
| [Weight Converter](UTILITY_RESEARCH.md#weight-converter) (`weight-converter`) | 1 lb/oz and stone/lb; 2 ingredient/recipe mass; 3 missing practical units; 4 tare/net/gross list | kg→lb 823K is parent. Grams→cups 40.5K is October; ingredient data must be qualified separately. | **v0.18.0:** Mixed mass and cooking integration with Volume; practical missing units, preparation-specific ingredient data and optional user factors. |
| [Temperature Converter](UTILITY_RESEARCH.md#temperature-converter) (`temperature-converter`) | 1 Oven reference modes; 2 temperature intervals; 3 ranges/columns; 4 niche scale candidates | Celsius→Fahrenheit 450K is existing task; ordering among new modes is inferred. | **v0.18.0:** Approximate fan/gas-mark references beside exact reading/interval conversion; no universal cooking-time formula. |
| [Speed Converter](UTILITY_RESEARCH.md#speed-converter) (`speed-converter`) | 1 Pace/speed/time/distance; 2 race splits; 3 swim pace; 4 trip-segment averages | Pace calculator 60.5K is direct new-task evidence; other ordering is provisional. | **v0.18.0:** Missing-variable pace solver, target splits and segmented averages; no fitness prediction. |
| [Data Storage Converter](UTILITY_RESEARCH.md#data-storage-converter) (`data-storage-converter`) | 1 Transfer time; 2 advertised versus binary capacity; 3 media size/bitrate budget; 4 storage worksheet | No comparable search estimate authenticated. Official task precedent supports the recommendation; onsite helpful counts are weak, undated evidence. | **v0.18.0:** Size/rate/time solver and transparent overhead assumptions; media budget and capacity interpretation. |
| [Pressure Converter](UTILITY_RESEARCH.md#pressure-converter) (`pressure-converter`) | 1 Gauge/absolute; 2 practical reference views; 3 liquid head; 4 vacuum presentation | Feature popularity unknown; product/technical sources establish the tasks. All ranks provisional. | **v0.18.0:** Entered reference pressure, explicit psia/psig/bara/barg; qualified head/density and vacuum modes. |
| [Energy Converter](UTILITY_RESEARCH.md#energy-converter) (`energy-converter`) | 1 Energy/runtime/cost; 2 battery Wh↔Ah; 3 food-label arithmetic candidate; 4 time-series/heating follow-up | No comparable feature-volume estimate. Practical job completion and technical validity determine provisional priority. | **v0.18.0:** Power×time and tariff scenarios; voltage/efficiency-aware battery estimates. No nutrition or device recommendation. |
| [Power Converter](UTILITY_RESEARCH.md#power-converter) (`power-converter`) | 1 W/V/A solver; 2 appliance load list; 3 torque×speed; 4 W/VA/var follow-up | No comparable feature-volume estimate; electrical and mechanical task precedents are explicit. | **v0.18.0:** Qualified DC/AC modes, entered power factor, Energy integration and mechanical power; no installation advice. |
| [Fuel Economy Converter](UTILITY_RESEARCH.md#fuel-economy-converter) (`fuel-economy-converter`) | 1 Trip fuel/cost; 2 actual economy/fill totals; 3 scenario savings; 4 EV efficiency | Gas calculator 27.1K is adjacent measured demand; detailed mode ordering is provisional. | **v0.18.0:** Entered trip/price/consumption, distance/fuel inverse and weighted logs; separate qualified EV units. |
| [Angle Converter](UTILITY_RESEARCH.md#angle-converter) (`angle-converter`) | 1 Exact π multiples; 2 DMS; 3 unit-circle/reference angles; 4 slope/grade; 5 bearing follow-up | Feature-level demand unknown. Exact-math and measurement sources support provisional ordering. | **v0.18.0:** Exact and decimal angles, DMS and visible normalization; slope/grade qualification without surveying claims. |
| [Currency Converter](UTILITY_RESEARCH.md#currency-converter) (`currency-converter`) | 1 Historical date/receipt; 2 travel/multi-currency table; 3 dated batch; 4 fee/spread scenario; 5 provider-coverage decision | Currency converter 4.09M is existing-task demand. No claim it measures historical or CSV feature demand. | **v0.18.0:** Historical ECB dates, one-snapshot tables and dated rows with actual rate provenance; fee/spread as a reference comparison. |

### Media — 1 tool

| Existing tool and research | Ranked additions | Popularity evidence | Selected scope and first version |
| --- | --- | --- | --- |
| [MP4 to MP3](UTILITY_RESEARCH.md#mp4-to-mp3) (`mp4-to-mp3`) | 1 Common audio directions; 2 trim; 3 track/copy choice; 4 output profiles; 5 batch; 6 join/tags/loudness candidates | New WAV→MP3 33.1K and MP3 cutter 14.8K; current MP4→MP3 135K is parent demand. Full matrix and boundaries in research. | **v0.17.0:** WAV/M4A/AAC/MP3 inputs, MP3/WAV output, selected track/segment, profiles and ZIP; qualify stream copy/join/fades/loudness independently. |

## Image conversion directions

This is the complete requested format program. “Selected” means a planned target that still needs an admitted subset and acceptance; it never means already implemented. PNG/JPEG/WebP base conversion and HEIC decode are existing capabilities. Read and write are separate contracts.

| Format | Convert from | Convert to | Delivery and exact boundary |
| --- | --- | --- | --- |
| PNG | Existing decode; broader admitted depths/color as qualified | Existing encode; explicit lossless/alpha controls and sequence inputs | v0.11 core; v0.12 sequence workflows. Do not claim metadata or 16-bit preservation through an 8-bit pipeline. |
| JPEG | Existing decode | Existing encode with quality/background controls | v0.11 improvements; alpha requires a chosen background. Re-encoding is not lossless JPEG editing. |
| WebP | Existing still decode; animation selected | Existing still encode; animation selected | v0.11 optimization; v0.12 animation/timing. |
| SVG | Rasterize to PNG/JPEG/WebP and each requested ICO size | **Actual raster-to-vector tracing** with detail/color/smoothing controls; optional labeled raster embedding is separate | v0.11 selected. Paths/approximation must be inspected; embedding does not satisfy tracing. |
| ICO | Inspect/select supported embedded frames | Multi-resolution ICO from raster or SVG sources | v0.11 selected. Validate sizes, directory entries, PNG/BMP frame encodings and small-size appearance. |
| BMP | Qualified 24/32-bit subset | Qualified BMP subset with explicit alpha policy | v0.11 selected. Variant/RLE/palette coverage must be stated; no “all BMP” assumption. |
| TIFF | Single/multipage decode and selected-page extraction | Lossless admitted TIFF and ordered multipage TIFF | v0.12 selected. Compression/sample-depth/color/tag preservation is explicit, not universal. |
| AVIF | Decode to common compatible outputs | Encode from common raster inputs | v0.11 selected. Color/alpha/bit-depth and quality/speed are qualified; animated AVIF is a later decision. |
| GIF | Static or composited-frame extraction with timing | Static and animated GIF from ordered frames | v0.12 selected. PNG sequence↔GIF includes delay/loop/disposal/palette handling. |
| TGA | RGB/RGBA qualified decode, origin/RLE | Qualified RGB/RGBA encode | v0.20 selected, with measured smaller specialist demand. |
| PSD | **Flattened composite extraction** where supported | Lower-priority flattened PSD export; layer-aware writing is separate | v0.20 import selected; export has an explicit decision milestone. Missing composites cannot be silently presented as correct layer rendering. |
| JPEG XL | Qualified JXL decode | Lossless/lossy qualified JXL encode | v0.20 selected. JPEG bitstream recompression/restoration is a distinct optional capability. |
| HEIC/HEIF | Existing admitted decode; batches and explicit image selection | Additional encoder/container support after qualification | v0.11 decode workflow; v0.20 named encoder decision. Do not infer encoding from the existing decoder. |

The format order in this table is an inventory, not a demand ranking. The research ranks the directions and shows evidence gaps. The complete useful workflows include **PNG/SVG→multi-size ICO**, **actual PNG/JPEG→SVG**, **SVG→raster at chosen dimensions**, **PNG→WebP/AVIF optimization**, **GIF↔PNG sequences**, and **TIFF↔PNG with multipage handling**. None is reduced to renaming a file extension.

## Release selection and remaining decisions

The [roadmap program](ROADMAP.md#existing-tool-upgrade-program) assigns selected existing-tool outcomes to v0.11.0, v0.12.0 and v0.14.0–v0.20.0, after the v0.10.0 observability and advertising review. The December 18 relative order of still images, animation, documents, structured data and calculation/time is preserved; the January 1, 2027 revision places the new molecular biology milestone in v0.13.0. Research rankings and individual feature selections remain unchanged. Age shares the date/time milestone; that does not mean its unmeasured upgrades outrank the measured Pace task. Late EXIF and specialist formats are a scheduling choice, not proof they are less popular than every unmeasured feature.

Before each implementation version, use bounded current-source retrieval to freeze the specific missing behavior, exact output contract and resource limits. Research tables sometimes name controls a mature tool may already have; source comparison must narrow the delta. The roadmap selects meaningful capability, not duplicate implementations or a quota of new buttons.

Experiments with named decisions include PDF-to-DOCX layout, additional OCR languages/classes, automatic mask quality, clip decoding, advanced audio filters, PCRE2, new crypto/codec implementations, specialized container variants and HEIC/PSD output. The decision must retain its evidence and concrete admission/deferral reason. A failed experiment does not erase unrelated accepted work or cause the whole product to repeat previous release qualification.

## Evidence of user value after delivery

For each release, demonstrate the complete job with independently checked output: a real vector/logo package, a playable animation and recoverable frames, a searchable scan, reviewed spreadsheet cells, a genuinely smaller readable PDF, a usable time card, an exact data conversion, or a verified download collection. These are acceptance examples, not proof of popularity.

Use existing privacy-safe aggregates to compare adoption over equivalent periods with sample size and instrumentation caveats. They count events, not people or repeat visitors. Add feature-level completion measurement only through an explicit privacy-safe contract; never collect raw input, filename, token, key, birthdate or result. Refresh the same-country query evidence as new modes are considered. Preserve rejected and provisional hypotheses so the next review does not start from an unranked list again.

# Existing-tool upgrade research

**Research date: December 17, 2026 (America/Chicago). Coverage: 45/45 existing tools; 316 candidate records, including explicit deferrals and rejected promises.**

This companion supplies evidence for [UTILITY_UPGRADES.md](UTILITY_UPGRADES.md) and [ROADMAP.md](ROADMAP.md). It replaces the narrow candidate selection behind PR #87. It is public product research, not an implementation plan, benchmark report or statement that a feature is shipped. The historical December 17 research baseline was v0.9.0; source/registry and the documented capability review were read at `a50822dfec9f148762f8bbc56433c11c8e52cfc1`. New implementation must verify the specific gap in current source before adding duplicate behavior.

## Method and limits

Every tool has a current-capability description, task-specific official sources, ranked candidates, a recommended selection and qualification/deferral reasons. Broad research is separated from selected release scope: the decision inventory and roadmap own the latter. There are **316 candidate records**, not 316 promises to ship.

For popularity, prefer **direct additional-task demand** over a parent-category number. The principal comparable cohort is Semrush's **US November 2026 database**, observed December 17. Its search-volume metric is a rolling twelve-month estimated monthly average, updated monthly; it is not an exact November count. The live image checks, older snapshots and other countries are labeled separately. [Semrush metric definition](https://www.semrush.com/knowledge-base/en/articles/18179662-what-is-search-volume-in-semrush).

Do not sum synonyms, parent/child terms or repeated observations. No search estimate measures visitors available to this site. Public domain tables expose only top keywords and favor established domains; absence does not prove no demand. Most metrics come from one commercial estimator, not independent replicated surveys. Exact values are directional planning evidence, not precision forecasts. Competitor documentation establishes what a feature can do and the task it serves; availability, a review count or a repository star is not a feature-usage rate.

Within-tool numerical ranks are **recommendations** unless a measured comparison is explicitly identified. Unknown-feature popularity remains unknown, not zero. Each family retains its local evidence legend. Feature confidence and engineering complexity are separate; hard features are not downgraded merely because exports or UI controls are easier. No ROI, traffic, revenue, retention or advertising-approval projection is made.

Only public aggregate demand evidence appears here. Private observability does not provide a reliable feature-level comparison for this new candidate set; no private event counts, inputs or user records are published. Search Console query data was not successfully retrieved for this review, so no ranking is attributed to it. Future refinement should add comparable query data and privacy-safe completed-task evidence, rather than retrospectively relabel provisional judgments as measured facts.

## Tool index

Version assignments reflect the December 18, 2026 relative delivery order and
the January 1, 2027 scheduling revision that introduces molecular biology in
v0.13.0 before the remaining existing-tool upgrades (v0.14.0–v0.20.0).
The December 17 research, estimates and candidate rankings are unchanged. The
v0.10.0 observability and advertising review is platform work, not a utility upgrade.

| Existing tool | Ranked candidate records | First upgrade version |
| --- | ---: | --- |
| [Calculator](#calculator) | 7 | v0.16.0 |
| [Percentage Calculator](#percentage-calculator) | 6 | v0.16.0 |
| [Timestamp / Date Converter](#timestamp-date-converter) | 6 | v0.16.0 |
| [Time Arithmetic](#time-arithmetic) | 5 | v0.16.0 |
| [Age Calculator](#age-calculator) | 5 | v0.16.0 |
| [Area Converter](#area-converter) | 5 | v0.16.0 |
| [Volume Converter](#volume-converter) | 5 | v0.16.0 |
| [Image Converter](#image-converter) | 16 | v0.11.0 |
| [Image Resizer](#image-resizer) | 8 | v0.11.0 |
| [Image Compressor](#image-compressor) | 8 | v0.11.0 |
| [HEIC Converter](#heic-converter) | 9 | v0.11.0 |
| [Background Remover](#background-remover) | 9 | v0.11.0 |
| [Merge PDF](#merge-pdf) | 8 | v0.14.0 |
| [Split PDF](#split-pdf) | 8 | v0.14.0 |
| [Images to PDF](#images-to-pdf) | 9 | v0.14.0 |
| [PDF to JPG / PNG](#pdf-to-image) | 8 | v0.14.0 |
| [Compress PDF](#compress-pdf) | 8 | v0.14.0 |
| [Image to Text / OCR](#image-to-text) | 10 | v0.14.0 |
| [QR Code Generator](#qr-code-generator) | 8 | v0.15.0 |
| [JSON Formatter / Validator](#json-formatter) | 10 | v0.15.0 |
| [Word / Character Counter](#word-character-counter) | 7 | v0.15.0 |
| [Markdown / HTML Converter](#markdown-to-html) | 7 | v0.15.0 |
| [Text / HTML Converter](#html-text-extractor) | 7 | v0.15.0 |
| [Text Diff](#text-diff) | 7 | v0.15.0 |
| [Slugify Text](#slugify) | 7 | v0.15.0 |
| [MP4 to MP3](#mp4-to-mp3) | 10 | v0.17.0 |
| [Length Converter](#length-converter) | 5 | v0.18.0 |
| [Weight Converter](#weight-converter) | 5 | v0.18.0 |
| [Temperature Converter](#temperature-converter) | 5 | v0.18.0 |
| [Speed Converter](#speed-converter) | 5 | v0.18.0 |
| [Data Storage Converter](#data-storage-converter) | 5 | v0.18.0 |
| [Pressure Converter](#pressure-converter) | 5 | v0.18.0 |
| [Energy Converter](#energy-converter) | 5 | v0.18.0 |
| [Power Converter](#power-converter) | 5 | v0.18.0 |
| [Fuel Economy Converter](#fuel-economy-converter) | 5 | v0.18.0 |
| [Angle Converter](#angle-converter) | 5 | v0.18.0 |
| [Currency Converter](#currency-converter) | 6 | v0.18.0 |
| [Password Generator](#password-generator) | 7 | v0.19.0 |
| [UUID Generator](#uuid-generator) | 7 | v0.19.0 |
| [Base64 Encoder / Decoder](#base64-encoder-decoder) | 7 | v0.19.0 |
| [URL Encoder / Decoder](#url-encoder-decoder) | 7 | v0.19.0 |
| [JWT Decoder](#jwt-decoder) | 7 | v0.19.0 |
| [Regex Tester](#regex-tester) | 7 | v0.19.0 |
| [Hash Generator](#hash-generator) | 7 | v0.19.0 |
| [EXIF Viewer / Remover](#exif-viewer-remover) | 8 | v0.20.0 |

## Image conversion and audio

### Demand ledger and interpretation

The November cohort below uses the **United States, November 2026 Semrush database**. Volume is an estimated monthly average, not users, conversions or traffic available to this site. Synonyms and parent/child queries overlap and must not be summed. The separate live-check cohort was observed on December 17; its widget did not expose a database month. It is useful directional evidence, but is not silently relabeled November. [Provider methodology](https://www.semrush.com/knowledge-base/en/articles/18179662-what-is-search-volume-in-semrush).

| Query | Estimated searches/month | Cohort | Meaning and primary source |
| --- | ---: | --- | --- |
| gif maker | 1,500,000 | US / Nov 2026 | Large animation-making task, including video and still-image intent; not all searches specifically request PNG sequences. [Semrush / ezgif.com](https://www.semrush.com/website/ezgif.com/overview/) |
| webp to png | 201,000 | US / Nov 2026 | Important **existing** conversion direction; not a new-feature volume. [Semrush / cloudconvert.com](https://www.semrush.com/website/cloudconvert.com/overview/) |
| mp4 to mp3 | 135,000 | US / Nov 2026 | Existing audio-extraction task; does not establish demand for any particular bitrate. [Semrush / cloudconvert.com](https://www.semrush.com/website/cloudconvert.com/overview/) |
| video to gif | 135,000 | US / Nov 2026 | Additional motion-import task, broader than MP4. [Semrush / ezgif.com](https://www.semrush.com/website/ezgif.com/overview/) |
| mp4 to gif | 90,500 | US / Nov 2026 | Concrete motion-import subset; do not add to `video to gif`. [Semrush / ezgif.com](https://www.semrush.com/website/ezgif.com/overview/) |
| avif to jpg | 33,100 | US / Nov 2026 | New compatibility direction. [Semrush / cloudinary.com](https://www.semrush.com/website/cloudinary.com/overview/) |
| wav to mp3 | 33,100 | US / Nov 2026 | Additional audio input direction. [Semrush / soundandgo.com](https://www.semrush.com/website/soundandgo.com/overview/) |
| png to webp | 14,800 | US / Nov 2026 | Already-supported direction; useful demand context for optimization controls, not proof they are new. [Semrush / cloudinary.com](https://www.semrush.com/website/cloudinary.com/overview/) |
| png to ico | 14,800 | US / Nov 2026 | New favicon/container output. [Semrush / convertico.com](https://www.semrush.com/website/convertico.com/overview/) |
| mp3 cutter | 14,800 | US / Nov 2026 | Additional trim/edit task. [Semrush / mp3cut.net](https://www.semrush.com/website/mp3cut.net/overview/) |
| audio cutter | 9,900 | US / Nov 2026 | Overlapping broader trimming task; do not sum with MP3 cutter. [Semrush / mp3cut.net](https://www.semrush.com/website/mp3cut.net/overview/) |
| png to svg | 40,500 | US / live check 2026-12-17; month not exposed | Strong signal for raster-to-vector conversion intent; not proof every query requires the same tracing algorithm. [Live checker](https://www.semrush.com/free-tools/keyword-search-volume-checker/?db=us&keyword=png+to+svg) |
| svg to png | 33,100 | US / live check 2026-12-17; month not exposed | Reverse direction, exposed in the same completed result. [Live checker](https://www.semrush.com/free-tools/keyword-search-volume-checker/?db=us&keyword=png+to+svg) |
| avif to png | 27,100 | US / live check 2026-12-17; month not exposed | Compatibility decode; separate from encoding demand. [Live checker](https://www.semrush.com/free-tools/keyword-search-volume-checker/?db=us&keyword=png+to+avif) |
| tiff to png | 2,400 | US / live check 2026-12-17; month not exposed | Concrete scan/image compatibility task. [Live checker](https://www.semrush.com/free-tools/keyword-search-volume-checker/?db=us&keyword=tiff+to+png) |
| png to tiff | 1,000 | US / live check 2026-12-17; month not exposed | Reverse TIFF direction; multipage share unknown. [Live checker](https://www.semrush.com/free-tools/keyword-search-volume-checker/?db=us&keyword=tiff+to+png) |
| png to avif | 1,000 | US / live check 2026-12-17; month not exposed | Encoding signal is materially smaller than AVIF decoding. [Live checker](https://www.semrush.com/free-tools/keyword-search-volume-checker/?db=us&keyword=png+to+avif) |
| tga to png | 1,000 | US / live check 2026-12-17; month not exposed | Specialized compatibility input. [Live checker](https://www.semrush.com/free-tools/keyword-search-volume-checker/?db=us&keyword=tga+to+png) |
| png to tga | 480 | US / live check 2026-12-17; month not exposed | Specialized reverse direction. [Live checker](https://www.semrush.com/free-tools/keyword-search-volume-checker/?db=us&keyword=tga+to+png) |
| jxl to png | 140 | US / live check 2026-12-17; month not exposed | Small measured compatibility task; unknown future growth. [Live checker](https://www.semrush.com/free-tools/keyword-search-volume-checker/?db=us&keyword=jxl+to+png) |
| png to jxl | 70 | US / live check 2026-12-17; month not exposed | Small measured encoding task. [Live checker](https://www.semrush.com/free-tools/keyword-search-volume-checker/?db=us&keyword=jxl+to+png) |

For **BMP, flattened PSD, HEIC encoding, track selection, audio joining, metadata editing and most output controls**, no comparable direct keyword volume was authenticated. They have explicit functional evidence below; unknown volume is not zero demand. M4A-to-MP3 appeared at 49,500 in an older US September result, but its current November table no longer exposed that query; it is excluded from the current numerical ranking. The provider's limited top-keyword tables are a biased sample, not a complete market survey.

The live checker allowed five queries; all five completed results were read without bypassing its quota. It returned the related reverse directions listed above. URLs may later show refreshed values or an empty interactive form. The table records the dated observation, rather than claiming those values will remain fixed.

### image-converter

**Image Converter**

**Current:** JPEG, PNG and WebP conversion. The separate upload-preparation workflow already has dimension and byte constraints. HEIC decoding belongs to the admitted HEIC tool. These are assets to extend, not new capabilities to count again.

**Research basis:** [Ezgif's maker](https://ezgif.com/maker) and [frame splitter](https://ezgif.com/split) demonstrate sequence order, timing and frame extraction; [Photopea's vectorizer](https://www.photopea.com/learn/vg-vectorize) demonstrates editable vector output and color/noise controls. [VTracer](https://github.com/visioncortex/vtracer) supplies a concrete tracing implementation precedent. [jSquash](https://github.com/jamsinclair/jSquash) documents browser-oriented AVIF/JPEG XL encoding and decoding. [ImageMagick's format inventory](https://imagemagick.org/script/formats.php) and [libheif](https://github.com/strukturag/libheif) establish that the broader read/write directions exist in maintained software. None proves compatibility, performance or distribution suitability in this particular application.

| Recommendation rank | Candidate addition | Demand and selection |
| --- | --- | --- |
| 1 | **Animation workspace:** images/PNG sequence → animated GIF, GIF → frames/PNG sequence, reorder, per-frame delay, loop, resize/crop and preview | Largest measured parent expansion: `gif maker` 1.5M, but it includes mixed still/video intent. Select a real sequence contract, not static GIF output alone. Qualify MP4 clip→GIF separately within the same milestone, supported by 90.5K direct task demand. |
| 2 | **True PNG/JPEG→SVG tracing**, adjustable color count, detail/noise, smoothing/corners and transparent background; side-by-side preview | Direct live-check signal 40.5K, month unspecified. Select logo/illustration tracing with real paths. Explain approximation and output complexity; photographs do not magically regain original shapes. |
| 3 | **SVG→PNG/JPEG/WebP**, dimensions/scale, viewBox handling, transparent/opaque output, followed by direct SVG→ICO | SVG→PNG live signal 33.1K. Select a defined safe SVG subset and explicit unsupported-resource behavior. Logical pixels, physical size and DPI metadata are separate controls. |
| 4 | **AVIF→PNG/JPEG/WebP and PNG/JPEG/WebP→AVIF**, with quality/speed/alpha controls | Decode has 33.1K November JPG and 27.1K live PNG signals; encode has 1K live. Ship both explicit directions, with decode the higher-demand opportunity. Qualify color/bit-depth handling and actual encoder output; no extension-renamed PNG fallback. |
| 5 | **PNG/SVG/JPEG/WebP→multi-resolution ICO; ICO→chosen image frame; favicon package** | PNG→ICO 14.8K November. Select embedded sizes, preview at small sizes and independently inspect directory entries. SVG input first rasterizes at each target size; it is not an SVG stored inside an ICO. |
| 6 | **Batch conversion and web-asset variants**, shared dimensions/quality, collision-safe filenames, ZIP, WebP/AVIF size comparison | Product precedent and existing PNG→WebP demand; exact batch popularity unmeasured. Select as task completion infrastructure, without assigning the parent's volume to it. Avoid creating another upload-target engine. |
| 7 | **TIFF↔PNG/JPEG/WebP**, multipage frame selection/extraction and ordered images→multipage TIFF | Live signals 2.4K decode/1K encode. Select explicitly because it also enables scan/PDF workflows. Lossless refers to qualified sample/color semantics, not preservation of every tag or arbitrary TIFF compression. |
| 8 | **BMP decode/encode**, explicit 24/32-bit subset, alpha/orientation behavior | Volume unknown; mature interoperability precedent. Select a bounded basic subset with the still-image release because it completes common format handling without claiming all BMP variants. This is a compatibility recommendation, not a measured rank below TIFF. |
| 9 | **TGA decode/encode**, RGB/RGBA, origin, RLE and supported bit depth | Live 1K decode/480 encode: specialist demand smaller than core formats, but concrete. Select a later named format milestone, not indefinite exclusion. |
| 10 | **PSD flattened preview extraction→PNG/JPEG/WebP** | Volume unknown; Photopea demonstrates established PSD workflows. Select a bounded composite-image import. If no supported merged preview exists, disclose that; layer compositing, fonts, adjustment layers and linked resources need separate semantics. |
| 11 | **JPEG XL decode/encode**, lossless/lossy choices and explicit bit depth/color limits | Live 140 decode/70 encode. Select later than stronger measured tasks. Treat lossless JPEG recompression/restoration as a separate optional codec capability, not automatic PNG/JXL behavior. |
| 12 | **PNG/JPEG→HEIC/HEIF**, separately admitted encoder/container combination | Useful bidirectionality, but feature demand unmeasured and the existing decoder does not supply an encoder. Assign an explicit qualification/admission milestone. Preserve existing HEIC decode rather than reopening its accepted release. |
| 13 | **PSD export**, initially an honestly labeled flattened PSD, with layer-aware export considered separately | Lower priority, unknown direct demand. Assign a decision milestone; an RGB PNG cannot recover the user's original layers. Do not promise editable reconstruction. |
| 14 | **Animated WebP/APNG/AVIF interchange, advanced palettes and optimized animation size** | Established [WebP](https://ezgif.com/webp-maker), [APNG](https://ezgif.com/apng-maker) and [AVIF](https://ezgif.com/avif-maker) precedents, but unmeasured ordering. WebP/APNG are selected with animation; animated AVIF is a subsequent qualification candidate. |
| 15 | **Raster embedded inside SVG** as an explicitly named wrapper/export mode | Possible, but it does not satisfy the measured vectorization job or replace rank 2. Lower-priority convenience only; label it as embedded raster. |
| 16 | Universal RAW/PSD reconstruction, perfect vector recovery and automatic remote-resource fetching | **Not selected.** These are unsupported fidelity/acquisition promises, not a reasonable definition of broad conversion. A named RAW subset could be researched separately if demand emerges. |

The rank is a recommendation informed by measured task breadth. Ranks 7–13 cannot be read as a statistically demonstrated ordering of all formats because some are unmeasured; the disclosed signals and compatibility judgment govern their placement. Still-image foundations can be delivered before animation even though the animation parent query is larger. That is a dependency decision, not a claim that SVG is more popular than GIF creation.

**Selected outcome:** a user can open a real format, inspect its frames/pages or raster/vector nature, choose a destination and receive correctly encoded output with explicit losses. The meaningful differentiator is the combination of breadth, local processing, frame-aware behavior, real tracing and reliable output controls. Competitors already offer many individual pieces; exclusivity is not claimed.

**Format qualification:** define still images, animation frames/timing, multipage documents and auxiliary images before expanding adapters. Preserve orientation/color/alpha deliberately. Never silently drop animation, reduce high bit depth, composite against black, discard pages or call a single selected frame a lossless animation conversion. Require format-specific fixture coverage, independent decoding, cancellation, memory/output bounds and exact notices for changed codec bytes. These are future implementation contracts, not benchmarks performed by this research.

### mp4-to-mp3

**MP4 to MP3**

**Current:** supported MP4/AAC audio input to fixed 44.1 kHz, 192 kb/s MP3 with the admitted reduced FFmpeg/LAME engine. Existing output and delivery evidence remain valid for unchanged bytes.

**Research basis:** [Online Audio Converter](https://online-audio-converter.com/) offers common audio formats, audio extraction, quality/channel controls, metadata and batch outputs. [Audio Cutter](https://mp3cut.net/) offers trimming/fades. [FFmpeg documentation](https://ffmpeg.org/ffmpeg.html) explains stream selection and stream-copy versus transcoding. An upstream option is only a feasibility lead: the shipped reduced engine may omit its demuxer, decoder, muxer, encoder or filter.

| Rank | Candidate addition | Demand and selection |
| --- | --- | --- |
| 1 | **WAV/M4A/AAC/MP3 input and MP3/WAV output**, as an explicit supported direction matrix | WAV→MP3 33.1K current US signal; M4A has older separate evidence. Select these common audio directions before a long list of formats. Expand the current tool with clearly named modes and preserve its URL; do not pretend all directions already exist in the reduced engine. |
| 2 | **Trim a chosen segment**, local waveform/time preview, fades and precise output-duration report | MP3 cutter 14.8K/audio cutter 9.9K overlapping signals. Select start/end trim; qualify fades separately. The original input remains intact and encoder delay/padding must be handled explicitly. |
| 3 | **Audio-track selection** with language/channel metadata and short preview; extract AAC without re-encoding where admitted | Feature volume unknown, but it fixes a substantive limitation of always taking the first supported track. Clearly distinguish stream copy from MP3 transcoding and source fidelity from destination quality. |
| 4 | **Speech/music output profiles and advanced bitrate, sample-rate, mono/stereo controls** | Parent task is 135K; exact option demand unmeasured. Select a small understandable set with actual output inspection, rather than arbitrary flags. Smaller files may mean lower quality. |
| 5 | **Sequential batch conversion**, one ZIP, progress and per-file failure/cancel | Established precedent, feature demand unknown. Select after format/segment semantics; enforce aggregate and per-file bounds. |
| 6 | **Join audio clips**, reorder and optional crossfade, with consistent output format | Useful established editing continuation, but no comparable metric authenticated. Retain a qualification target within the audio program; it is not simply concatenating encoded bytes. |
| 7 | **Metadata/tag editor and cover-art policy**, rename outputs using explicit templates | Inferred demand. Add after conversion/trim; permit removal and user-supplied tags, never guess missing titles or publish them. |
| 8 | **Loudness normalization and clipping prevention** | Inferred usefulness for speech/video extracts. Qualify actual loudness and true-peak measurement/filter behavior; avoid promising that normalization recovers clipped source audio. |
| 9 | **FLAC/OGG/Opus and additional video containers** | Real ecosystem capability, but their local demand was not measured. Keep named follow-on candidates; admit exact codecs/containers independently instead of importing a stock full engine. |
| 10 | Streaming-site download, DRM removal, URL ingestion or arbitrary FFmpeg commands | **Not selected.** These change acquisition and product scope; common local files should work well first. |

**Should ship:** the common direction matrix, segment/track choice and useful output controls, then bounded batch and selected audio-finishing capabilities. Broader media scope should have a truthful display name while the existing `mp4-to-mp3` URL remains stable. Audio joining/loudness and less-used codecs receive explicit decisions, not unsupported promises.

**Acceptance:** independently verify decoded output, selected track, channels, sample rate, duration/completeness and documented fidelity. Refuse malformed/truncated inputs before unnecessary engine work when possible. Preserve cancellation, route-exit cleanup and no stale download. Changed engine bytes carry matching source, rebuild/relink materials and notices; unchanged assets do not require repeating the entire v0.9.0 qualification campaign.

## Image and document workflows

### What the evidence can and cannot rank

The strongest comparable public evidence found is Semrush's **United States, November 2026, monthly keyword-volume estimates**. These are estimates of searches for a query, not actual users of a competitor, unique people, successful conversions, or traffic this site will capture. They measure task demand better than counting competing websites. Synonyms are listed separately and **never added together**. A competitor's top-keyword list is a discovery surface, not a complete keyword census.

Exact feature demand is measured for only some additions. Consequently, the per-tool orders below are **provisional recommendations informed by popularity**, with the evidence level stated. Generic demand for “background remover” does not measure the relative popularity of a restore brush versus a white background. Where no exact feature measure was found, the order is an explicit product judgment based on the job completed, established independent product support, and the current tool's missing capability. Engineering effort and engine qualification are recorded separately from demand; difficult work is not automatically unpopular.

Evidence labels:

- **M:** directly measured query demand for the proposed task or feature, with market and period.
- **T:** measured parent-task demand; the addition's specific popularity is unmeasured.
- **P:** official product/documentation precedent; useful for understanding expected behavior, not a popularity measurement.
- **I:** product inference or candidate hypothesis to validate.

Disposition labels:

- **Build:** include as a planned upgrade, subject to normal implementation acceptance.
- **Qualify → build:** the use case belongs in the roadmap; run a named feasibility/quality experiment before freezing its production promise.
- **Discover:** investigate demand or product boundaries before committing implementation.
- **Defer/reject:** considered and deliberately not selected for the next expansion; the reason is stated.

Confidence concerns the recommendation, not a fabricated probability. **High** means direct task demand plus a clear missing capability or strong repeated precedent. **Medium** means the use case is clear but the feature ordering is inferred. **Low** means limited demand evidence or a materially different product.

### Measured demand ledger

All figures below are Semrush's displayed monthly query **Volume** estimates, observed on 2026-12-17. US November 2026 is the comparison cohort unless a row explicitly says otherwise. These numbers must remain attached to their exact queries and markets when used for roadmap decisions.

| Tool / expansion | Query and monthly estimate | Market / period | Source | Interpretation and limitation |
| --- | --- | --- | --- | --- |
| Image Resizer | `image resizer` **1,830,000**; separately `resize image` **49,500** | US / Nov 2026 | [Semrush: resizeimage.net](https://www.semrush.com/website/resizeimage.net/overview/) | Large parent-task market. The very different synonym estimates warrant cross-checking before treating the largest figure as a precise market size. Neither measures batch or cropping. |
| Batch image resizing | `bulk image resizer` **1,900** | US / Nov 2026 | [Semrush: bulkresizephotos.com](https://www.semrush.com/website/bulkresizephotos.com/overview/) | Direct evidence of the batch task. Retrieved public search snapshot; a subsequent direct open was unavailable. |
| Image Compressor | `image compressor` **49,500** | US / Nov 2026 | [Semrush: imagecompressor.com](https://www.semrush.com/website/imagecompressor.com/overview/) | Parent task, not a measure of which compression control people want. |
| JPEG compression | `compress jpeg` **9,900** | US / Nov 2026 | [Semrush: tinyjpg.com](https://www.semrush.com/website/tinyjpg.com/overview/) | A concrete format task; do not add it to the generic compressor query. |
| HEIC Converter | `heic to jpg` **201,000**; separately `heic to jpeg` **27,100** | US / Nov 2026 | [Semrush: heictojpg.com](https://www.semrush.com/website/heictojpg.com/overview/) | Strong reason to finish the common photo-export workflow. Does not prove reverse HEIC encoding or HDR demand. |
| Images to PDF | `jpg to pdf` **550,000**; separately `png to pdf` **110,000** | US / Nov 2026 | [Semrush: drawboard.com](https://www.semrush.com/website/drawboard.com/overview/) | Strong measured task. Paper size, scan cleanup and contact-sheet order remain inferred. |
| PDF to Image | `pdf to jpg` **368,000** | US / Nov 2026 | [Semrush: drawboard.com](https://www.semrush.com/website/drawboard.com/overview/) | Strong measured rendering/export task. Does not separate page rendering from embedded-image extraction. |
| Compress PDF | `compress pdf` **135,000** | US / Nov 2026 | [Semrush: drawboard.com](https://www.semrush.com/website/drawboard.com/overview/) | Strong parent task; structural compression alone addresses only part of it. |
| Merge PDF | `merge pdf` **135,000** | US / Nov 2026 | [Semrush: drawboard.com](https://www.semrush.com/website/drawboard.com/overview/) | Strong parent task; no measured split among thumbnails, interleaving and bookmarks. |
| Split PDF | `split pdf` **40,500**; separately `pdf splitter` **27,100** | **US / Sep 2026** | [Semrush: maxai.co](https://www.semrush.com/website/maxai.co/overview/) | Older indexed snapshot. The current November page no longer lists these queries. Keep separate from the November comparison; do not relabel as current. |
| EXIF Viewer / Remover | `exif data viewer` **2,900**; `exif remover` **1,600** | US / Nov 2026 | [Semrush: jimpl.com](https://www.semrush.com/website/jimpl.com/overview/) | Direct demand for inspection and removal, considerably smaller than the major image/PDF tasks. Neither figure measures batch or format expansion. |
| OCR / Image to Text | `image to text` **49,500**; separately `image to text converter` **14,800** | US / Nov 2026 | [Semrush: imagetotext.info](https://www.semrush.com/website/imagetotext.info/overview/) | Parent OCR task; language, handwriting and table shares are unknown. |
| Background Remover | `background remover` **1,000,000** | US / Nov 2026 | [Semrush: remove.bg](https://www.semrush.com/website/remove.bg/overview/) | A large established task. It does not establish that the present model satisfies photographic demand. |
| Editable document expansion | `pdf to word` **450,000**; `pdf to excel` **27,100** | US / Nov 2026 | [Semrush: investintech.com](https://www.semrush.com/website/investintech.com/overview/) | Important adjacent tasks the roadmap should explicitly consider. These include digitally generated PDFs, not just OCR, and should not be passed off as OCR feature volumes. |
| Full PDF editing | `pdf editor` **246,000**; separately `edit pdf` **74,000** | US / Nov 2026 | [Semrush: luminpdf.com](https://www.semrush.com/website/luminpdf.com/overview/) | Real adjacent demand; building a complete editor is a separate product commitment, not a small merge-tool enhancement. |

#### Supplemental feature-demand evidence: different cohorts

These are useful regional or older signals and must not be mixed into a US November ranking.

| Exact task | Estimate and cohort | Source | Consequence |
| --- | --- | --- | --- |
| Resize a photo to a file-size limit | `resize image to 20kb` **74,000**, `resize image to 50kb` **49,500**, `photo resizer in kb` **90,500**; **India / Nov 2026** | [Semrush: simpleimageresizer.com](https://www.semrush.com/website/simpleimageresizer.com/overview/) | Strong regional signal for upload-size workflows. Reuse this site's existing byte-target engine, rather than declaring it new. |
| More byte-specific targets | `image compressor to 1mb` **3,600**, `compress pdf to 900kb` **2,400**, `reduce photo size to 100kb` **1,600**; **India / Nov 2026** | [Semrush: freecompress.com](https://www.semrush.com/website/freecompress.com/overview/) | Users explicitly seek limits. Presets should lead to one configurable tool, not duplicate engines or guaranteed impossible output sizes. |
| Image cropping | `crop image` **22,200**; **US / Sep 2026** | [Semrush: keyboardmaestro.com, German-language report](https://de.semrush.com/website/keyboardmaestro.com/overview/) | Supports crop/fit controls as a distinct task. Country is US despite the German interface. Older snapshot, not November. |
| Image-table extraction | `jpg to excel` **3,600**, `image to excel` **2,900**; **Bangladesh / Sep 2026** | [Semrush: jpgtoexcel.com](https://www.semrush.com/website/jpgtoexcel.com/overview/) | Direct regional task evidence for table extraction. US popularity and conversion quality remain unmeasured. |
| Split PDF | `split pdf` **673,000**; **India / Nov 2026** | [Semrush: apitemplate.io](https://www.semrush.com/website/apitemplate.io/overview/) | Confirms substantial regional demand; do not compare numerically against the US figures. |

No defensible exact feature volume was found in the accessible public evidence for DPI editing, searchable-PDF creation, page interleaving, split-by-bookmark, manual mask repair, or metadata policy selection. They remain research-supported candidates with inferred ordering. Searches for “white background” are ambiguous between editing and wallpaper/image discovery and were excluded from numerical ranking.

### image-resizer

**Image Resizer**

**Current capability:** one raster image with width/height and aspect-ratio controls. The existing Prepare an Image for Upload workflow already resizes and targets a byte limit; the upgrade should reuse it. Source baseline: [frozen registry](https://github.com/dailephd/iworkhere.space/blob/a50822dfec9f148762f8bbc56433c11c8e52cfc1/src/module/tool/registry.ts) and [frozen workflow registry](https://github.com/dailephd/iworkhere.space/blob/a50822dfec9f148762f8bbc56433c11c8e52cfc1/src/module/workflow/registry.ts).

**Research:** [iLoveIMG](https://www.iloveimg.com/resize-image) offers bulk sizing in pixels or percentages, aspect-ratio preservation and a do-not-enlarge option. [ImageResizer](https://imageresizer.com/) exposes target-size resizing plus crop and batch paths. These establish practical expectations; the Semrush bulk and crop queries add direct task signals. Neither establishes that named platform presets are more popular than free-form controls.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **Fit, crop/fill or pad to an exact box**, with drag-to-position focal point and background choice | Finishes common profile, product and upload dimensions without stretching. Crop demand has an older US measure; exact fit/pad ordering is inferred. **M/P/I** | **Build — high.** Show the crop and resulting dimensions before export. |
| 2 | **Batch resize and one ZIP**, with percentage, longest edge, width, height and maximum-box modes | A measured batch task; repeated photographs need consistent sizing. **M/P** | **Build — high.** Sequential bounded queue, per-file failures, collision-safe names and cancel. |
| 3 | **Dimensions plus maximum KB/MB**, format lock and no-upscale lock | Strong India byte-limit evidence; current workflow can be surfaced rather than rebuilt. **M/T** | **Build — high.** Report actual output bytes and unmet constraints. |
| 4 | **One input → several named sizes**, downloadable as an export set | Useful for website responsive images, shop thumbnails and social images. Specific preset popularity unmeasured. **P/I** | **Build — medium.** Custom saved local presets first; maintain named platform dimensions only with source/version. |
| 5 | **Print dimensions in mm/inches with DPI/PPI controls** | Completes print preparation; changing a DPI tag and resampling pixels must be separate choices. **I** | **Build — medium.** Preview physical size and pixel count; do not imply adding a tag creates detail. |
| 6 | **Animated GIF/WebP resize**, preserving frame timing and loop information | Makes the existing resizer useful for animation rather than silently extracting one frame. iLoveIMG explicitly lists GIF resizing. **P/I** | **Qualify → build — medium.** Independent frame count/timing/disposal checks and resource bounds. |
| 7 | **Responsive web export set** with 1x/2x sizes and optional `srcset` snippet | More complete developer task than one resized file; useful with AVIF/WebP format work. **I** | **Build after shared encoder expansion — medium.** Actual dimensions must match generated markup. |
| 8 | **AI upscaling / generative canvas expansion** | Distinct image-enhancement task; can be useful but is not equivalent to ordinary resizing. **P/I** | **Discover — low for this tool's next increment.** Need separate demand, model quality, download size and local-runtime study. Do not promise it as ordinary resize quality. |

**Should ship first:** exact-box crop/pad, batch/ZIP and the existing byte-target workflow in one coherent resize interface. DPI and animation are explicit follow-on capabilities, not omitted because the earlier proposal stopped at PNG.

### image-compressor

**Image Compressor**

**Current capability:** single-image, format-preserving re-encoding; the separate upload workflow already attempts a requested byte cap. Quality/size work should extend that implementation.

**Research:** [TinyPNG](https://tinypng.com/) currently markets compression/conversion for AVIF, JPEG XL, WebP, PNG and JPEG. [Squoosh](https://github.com/GoogleChromeLabs/squoosh) demonstrates multiformat compression performed locally in the browser. [PDF24's image compressor](https://tools.pdf24.org/en/compress-images) exposes quality and multiple-image processing. Local processing alone is therefore not a unique feature; the useful proposition is verified constraints, comparison and convenient batch results.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **Compress to a user-selected maximum size**, with minimum quality, dimension lock and explicit fallback choices | Exact file-size searches support the task; existing engine prevents duplication. **M/T** | **Build — high.** Offer 20/50/100/200KB and custom values as presets, with no guarantee an impossible combination will succeed. |
| 2 | **Batch compression with ZIP and a per-file results table** | A whole set of website or product photos is a more useful job than repeated uploads. **P/I** | **Build — high task fit, medium feature-rank confidence.** Show input/output bytes and failed/not-improved items. |
| 3 | **Compare JPEG, WebP and AVIF at a quality or size target**; add JPEG XL through the shared qualification track | Broad multiformat precedent; lets users choose the best accepted output for their destination. **P/I** | **Qualify → build — high.** Benchmark encoder quality/runtime; never claim every destination accepts a newer format. |
| 4 | **Before/after zoom and difference-friendly preview**, actual bytes and dimensions | Prevents users accepting unreadable text or damaged logos merely because a percentage looks good. **I** | **Build — high usefulness, unmeasured feature popularity.** Compare equivalent display scales. |
| 5 | **Explicit lossless optimization vs lossy/quantized mode** for PNG and other admitted formats | Re-encoding is not automatically useful compression; diagram/logo requirements differ from photos. **P/I** | **Qualify → build — high.** Demonstrate pixel equality for lossless claims; disclose palette/alpha changes in lossy mode. |
| 6 | **Metadata/color-profile policy**: remove identifying metadata, preserve display-critical information, export a change summary | Complements the EXIF and upload tools; exact priority unmeasured. **I** | **Build — medium.** Shared policy rather than per-tool contradictory defaults. |
| 7 | **Animation compression** with frame rate, dimensions, palette and timing preview | A useful extension once animation decoding/encoding exists. **P/I** | **Qualify → build — medium.** Avoid dropping animation without an explicit static-output choice. |
| 8 | **Automatic “best quality” or AI restoration guarantee** | Attractive wording lacks a universal measurable meaning; restoration is a different job. **I** | **Reject as a promise.** Offer selectable, measurable constraints and previews; investigate restoration separately if demand warrants it. |

**Should ship first:** target-size controls, batch/ZIP, honest visual comparison and modern encoder choices. Merely adding a “target not met” badge without expanding compression capability would leave much of the user's task unsolved.

### heic-converter

**HEIC Converter**

**Current capability:** one HEIC/HEIF file to JPEG or PNG using the admitted `heic-to 1.5.2-rebuild.1` replacement. HEIC Photos to PDF already handles up to 20 ordered inputs; batch image downloads are available in v0.11.0. This row describes the published baseline.

**Research:** [HEICtoJPG](https://heictojpg.com/) advertises conversion of up to 200 photos and folder input. [iMazing Converter](https://imazing.com/converter) documents files/folders, JPEG/PNG output, resolution/quality settings, EXIF preservation/removal and wide-gamut color-profile support. Its [release notes](https://downloads.imazing.com/mac/iMazing-Converter/2.0.15.591/release-notes.html) also show why multiple-image metadata deserves qualification. These are feature precedents, not proof of this browser decoder's capabilities.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **Batch HEIC/HEIF → JPEG/PNG and ZIP** | Directly expands the strongly measured HEIC-to-JPG task to real camera imports. **T/P** | **Build — high.** Bounded queue, progress, cancel and per-image errors. Do not copy a competitor's 200-file limit without measurement. |
| 2 | **JPEG quality, resize and maximum-byte export options** | Lets a converted iPhone image meet upload requirements immediately. **P/M-adjacent** | **Build — high.** Reuse existing resize/compression controls. |
| 3 | **Preserve/remove metadata choice with orientation verification** | Photo archiving and privacy needs differ. Existing competitor precedent is explicit. **P/I** | **Qualify → build — medium-high.** Preserve selected capture fields only when supported; show retained/removed information. |
| 4 | **Color-managed export**, explicit sRGB compatibility and wide-gamut handling | Prevents a conversion that is technically a JPEG but visually wrong. **P/I** | **Qualify → build — medium-high.** Compare known profiles and oriented fixtures; keep HDR-to-SDR tone mapping distinct. |
| 5 | **HEIC → WebP/AVIF** through shared output encoders | Completes website-ready photo preparation without a second upload. **I** | **Build after shared format qualification — medium.** Direct exact-feature volume not established. |
| 6 | **Multiple-image HEIF inventory and selected/all-image export** | Avoids hiding auxiliary or additional images; not every image item should be treated as a normal photograph. **P/I** | **Qualify → build — medium.** Identify primary image, auxiliary images and sequences; document supported classes. |
| 7 | **HDR / gain-map preservation or controlled tone mapping** | Increasingly relevant camera material, but current decoder/output equivalence is not established. **I** | **Qualify — medium usefulness, low demand precision.** Separate image-quality study with real photographic fixtures. |
| 8 | **Reverse JPEG/PNG → HEIC/HEIF** | User explicitly wants bidirectional coverage. Encoding requires a distinct capability from the decoder. **I** | **Discover then qualify — medium.** Include in the format matrix with codec/runtime/delivery experiment; do not claim current decoder can encode. |
| 9 | **Full Live Photo / HEVC-video conversion** | Video, motion pairs and depth preservation exceed the still-photo contract. **P/I** | **Defer from this tool.** Route to a separately specified media workflow if selected; never silently discard motion while promising full preservation. |

**Should ship first:** batch output plus quality/size controls. Metadata, color and multiple-image handling are meaningful depth, while reverse encoding remains a concrete research item rather than being erased from the roadmap.

### merge-pdf

**Merge PDF**

**Current capability:** whole-document concatenation. Assemble a PDF Packet already supports selected/reordered/repeated pages and images with optional lossless compression. Use that domain logic for the upgraded experience.

**Research:** [PDFsam Merge](https://pdfsam.org/pdf-merge/) documents table of contents, page-size normalization, footers and form flattening, and links visual page organization. [Sejda Alternate & Mix](https://www.sejda.com/alternate-mix-pdf) addresses interleaving scanned fronts and backs. [iLovePDF's merge guide](https://www.ilovepdf.com/blog/how-to-merge-pdf-files) covers ordering and combined workflows. These make a page-aware document assembler a defensible expansion beyond concatenation.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **Visual page organizer**: thumbnails, choose pages, reorder, rotate, remove and duplicate | The common merge task is measured; a preview of the actual final document removes trial and error. **T/P** | **Build — high.** Extend PDF Packet rather than create another assembler. |
| 2 | **Mixed PDF + image packet**, with image page-layout options | Existing capability becomes discoverable from the merge tool, completing applications and reports. **T/P** | **Build — high.** Mark as exposure/refinement of existing functionality. |
| 3 | **Duplex-scan interleaving**, including reverse back-page order | Solves a specific scanner task supported by a dedicated established tool. **P** | **Build — medium-high.** Preview unequal-list handling and exact output order. |
| 4 | **Bookmarks and optional contents page by source file or section** | Makes long merged packets navigable. **P/I** | **Qualify → build — medium.** Preserve/retarget existing outlines where possible; generated contents need correct page destinations. |
| 5 | **Blank separators, covers, page numbers and optional page-size normalization** | Produces a ready-to-submit or printable packet. **P/I** | **Build — medium.** Each transform opt-in and visible; respect crop/media boxes. |
| 6 | **Final size target**, with existing lossless compression, qualified image optimization or an explicit split recommendation | Upload-size demand is real but exact merge-to-size demand is not measured. **M-adjacent/I** | **Build after compression integration — medium.** Report achievable size, not a promised target. |
| 7 | **Form, annotation and signature preflight**, selectable flattening where appropriate | Prevents document semantics being silently altered. **P/I** | **Qualify → build — medium.** Inventory consequences; preserve source files and disclose signature invalidation. |
| 8 | **Full text/image PDF editor** | US `pdf editor` demand is large, but this is not a merge refinement. **M-adjacent** | **Discover as a separate roadmap capability.** Don't hide the opportunity; don't smuggle a full editor into the merge estimate. |

**Should ship first:** visual organization and mixed-input assembly, then duplex interleaving and useful packet navigation. A simple merger does not need an entire Acrobat clone to become substantially better.

### split-pdf

**Split PDF**

**Current capability:** explicit page groups with individual downloads.

**Research:** [PDFsam Split](https://pdfsam.org/pdf-split/) documents every-page, odd/even, every-N, custom ranges, file-size and bookmark modes. Sejda has separate documented tools for [bookmark splitting](https://www.sejda.com/split-pdf-by-outline), [maximum-size splitting](https://www.sejda.com/split-pdf-by-size) and [text-change splitting](https://www.sejda.com/split-pdf-by-text). These are concrete candidates rather than generic “improve PDF.” Search demand for the parent task is measured, but relative demand among these modes is not.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **Visual select/extract/delete pages and grouped ZIP output** | Makes the existing task usable without memorizing ranges or clicking many downloads. **T/P** | **Build — high.** Exact page inventory and stable filenames. |
| 2 | **Every N pages, each page, odd/even and range presets** | Repeated reports and scan jobs have regular boundaries. **P** | **Build — high.** Preview remainder handling and preserve order. |
| 3 | **Split to maximum file size** | Completes upload/email limits; size-specific PDF demand exists in India. **M-adjacent/P** | **Qualify → build — high usefulness, medium popularity precision.** Check actual serialized outputs; explain a single page larger than the limit. |
| 4 | **Split by bookmark level and name outputs from headings** | Useful for manuals, chapters and reports. **P** | **Build — medium.** Handle missing/duplicate names and nested bookmarks. |
| 5 | **Split when selected text changes**, with region selection and output naming | Separates statements/invoices by account, name or identifier. **P** | **Qualify → build — medium.** Start with real PDF text; show detected boundaries before export. |
| 6 | **Split double-page scans into left/right pages**, with reading direction and overlap controls | Addresses book scans that ordinary page splitting cannot. **I** | **Qualify → build — medium.** Preview page geometry and avoid clipping content. |
| 7 | **Blank-page / barcode / OCR boundary splitting** | Valuable automation for scan batches but depends on detection quality. **I** | **Qualify — medium-low.** Retain preview/manual correction; do not silently discard pages on a weak detector. |
| 8 | **Automatic removal of arbitrary scanned “duplicate” pages** | Similar-looking pages may be legitimately distinct; no strong feature demand established. **I** | **Defer.** A duplicate-suggestion preview may be investigated, but auto-deletion is not selected. |

**Should ship first:** visual/ZIP and predictable presets, with maximum-size and bookmark splitting as planned substantive features. Their engineering qualification should not make them disappear into an indefinite backlog.

### images-to-pdf

**Images to PDF**

**Current capability:** JPEG/PNG, one image per page, with pixel dimensions mapped to PDF points. Proper paper layout is a significant gap for the very large measured task. Batch HEIC-to-PDF already exists separately.

**Research:** [iLovePDF JPG to PDF](https://www.ilovepdf.com/jpg_to_pdf) offers paper size, orientation and margins. [PDF24 Images to PDF](https://tools.pdf24.org/en/images-to-pdf) documents broader image formats, ordering, long-image splitting and related collage/bookmark options. [OCR.space](https://ocr.space/searchablepdf) demonstrates preserving the scan image with a selectable/searchable text layer. These support both a basic print-layout upgrade and a more useful document-scanning workflow.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **A4/Letter/Legal/custom page size, margins, orientation, fit/fill and thumbnail ordering** | Completes the measured JPG/PNG-to-PDF task as a printable document. **T/P** | **Build — high.** Export page geometry must match the preview. |
| 2 | **Broader input through shared decoders**, including HEIC, WebP, BMP and selected multipage TIFF frames | Avoids switching sites because one input is unsupported. **P/I** | **Qualify → build — high.** Integrate admitted formats progressively; multi-frame formats need explicit page selection. |
| 3 | **Scan preparation**: crop document, correct perspective/rotation, deskew and optional background cleanup | Turns photos of paper into usable documents. **P/I** | **Qualify → build — high usefulness, medium demand precision.** Keep original preview and reversible adjustments. |
| 4 | **Searchable PDF output**, using OCR with image/text alignment and language selection | A scan users can search/copy is more useful than a stack of pictures. **P/I** | **Qualify → build — high.** Shared OCR pipeline; independently verify selected text, order and appearance. |
| 5 | **Contact sheets / N-up pages**, captions and filename labels | Practical for photo proofs, evidence and worksheets. **P/I** | **Build — medium.** Layout templates, spacing and predictable print dimensions. |
| 6 | **Long screenshot pagination** with overlap and cut-position preview | A specific failure of single-image-per-page export: either tiny text or an impractically long page. **P/I** | **Build — medium.** Avoid cuts through text where detected; let users adjust. |
| 7 | **One combined PDF or one PDF per image**, ZIP, filenames and bookmarks | Completes batch filing and organization. **P/I** | **Build — medium.** Reuse batch infrastructure and source-derived naming. |
| 8 | **Lossless image embedding vs optimized scan mode**, with output-size objective | Users need readable small files or faithful originals, not one opaque quality choice. **T/I** | **Qualify → build — high.** No accidental repeated JPEG degradation; visual checks and actual output bytes. |
| 9 | **Office document editing or full document authoring** | Different product from turning pictures into a useful PDF. **I** | **Defer from this tool.** Keep PDF-to-Word and document editing in separate discovery tracks. |

**Should ship first:** proper page layout and broad inputs, followed by scan cleanup and searchable-PDF output. That is a complete private document-preparation job with a stronger reason to return than simply increasing the number of accepted extensions.

### pdf-to-image

**PDF to JPG / PNG**

**Current capability:** selected-page rendering at 72/150/300DPI with individual downloads. PDF Pages for Slides already applies per-output byte limits.

**Research:** [iLovePDF PDF to JPG](https://www.ilovepdf.com/pdf_to_jpg) explicitly separates rendering every page from extracting embedded images. [PDF24 PDF to Images](https://tools.pdf24.org/en/pdf-to-images) exposes raster quality/DPI options. These are distinct output intents; a page screenshot should not be marketed as an original embedded-image extraction.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **Page preview, selection and one ZIP**, with deterministic names/order | Removes friction from the strongly measured PDF-to-JPG task. **T/P** | **Build — high.** Preserve each selected page and its rotation. |
| 2 | **Exact pixel width/height or custom DPI**, fit/pad and transparent/opaque background options | Meets slide, website and print destinations beyond three DPI presets. **P/I** | **Build — high.** Reuse existing slide byte-target capability. |
| 3 | **Extract original embedded images as a separate mode**, with preview and retained format where possible | Avoids unnecessary screenshot quality loss when the wanted asset already exists in the PDF. **P** | **Qualify → build — high usefulness, medium popularity precision.** Handle masks, repeated objects and nonstandard encodings explicitly. |
| 4 | **Multiple PDFs → selected-page image sets**, ZIP folders per source | Finishes batch document export. **I** | **Build — medium.** Per-document failure isolation and bounded rendering. |
| 5 | **Crop a region or remove page margins before rendering** | Makes charts, figures and slide inserts usable without another editor. **I** | **Build — medium.** Display the chosen region; never confuse crop with secure redaction. |
| 6 | **WebP/AVIF and multipage TIFF output**, using shared admitted encoders | Web output and archival page stacks need more than JPEG/PNG. **P/I** | **Qualify → build — medium.** Keep codec choice aligned with destination and downstream compatibility. |
| 7 | **Contact sheet or joined long-image output** | Useful previews and social/document sharing, but exact demand unmeasured. **I** | **Build after core export — medium-low.** Explicit size/pixel limits. |
| 8 | **PDF page → editable SVG** | Potentially useful for vector diagrams, but page fonts, transparency and raster content complicate fidelity. **I** | **Discover/qualify — medium-low.** Do not label an embedded raster wrapper as preserved editable vectors. |

**Should ship first:** batch/ZIP and exact output control, then authentic image extraction. The last is a meaningful mode, not a cosmetic file-extension addition.

### compress-pdf

**Compress PDF**

**Current capability:** lossless QPDF structural compression with suitability guidance and honest no-reduction feedback. This is valuable but does not replace an image optimizer for photo-heavy scans.

**Research:** [PDF24 Compress PDF](https://tools.pdf24.org/en/compress-pdf) offers image quality/DPI controls and explains that lossless gains can be limited. [Adobe's PDF optimizer documentation](https://helpx.adobe.com/acrobat/desktop/create-documents/optimize-pdfs/pdf-optimizer-settings.html) separates image downsampling/recompression from fonts, document objects and cleanup. It also documents functional losses from removing tags or flattening forms. The existing roadmap's cap-check-only upgrade would not address the largest functional gap.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **Real image optimization mode**: downsample/re-encode embedded images while retaining text/vectors where supported | A substantive answer to the measured compression task, especially scans. **T/P** | **Qualify → build — high.** Separate faithful/lossless from lossy modes; avoid rasterizing every page as the default. |
| 2 | **Maximum-size objective with quality floor and preview**, plus a clear not-achievable result | Exact byte-limit searches exist; users often have external upload caps. **M-adjacent/P** | **Build with the image optimizer — high.** Verify final serialized bytes and expose changed dimensions/quality. |
| 3 | **Batch compression and one ZIP**, per-document before/after result | Saves repeated work on reports and scans. **P/I** | **Build — high usefulness, medium feature-rank confidence.** Preserve originals and identify no-improvement outputs. |
| 4 | **Scanned-document presets**: color, grayscale and carefully qualified bilevel text | Different scan content benefits from different treatment. **P/I** | **Qualify → build — medium-high.** Readability and diagram/photo regressions must be inspected. |
| 5 | **Space breakdown and page-level preview**: images/fonts/attachments/structure | Explains why a file is large and what reduction is possible. **P/I** | **Build — medium.** Present actionable summaries, not a wall of object IDs. |
| 6 | **Explicit optional cleanup** of attachments, metadata, unused objects and font resources | Useful when users choose the loss; should not quietly erase accessibility or forms. **P/I** | **Qualify → build — medium.** Inventory changes, preserve tags by default and warn about functional losses. |
| 7 | **If size is unattainable, offer size-bounded split or selected pages** | Completes the underlying submission task when compression cannot. **I** | **Build — high usefulness.** Reuse Split PDF; leave the user in control of page inclusion. |
| 8 | **Blind rasterization or silent removal of annotations/forms/tags to hit a promised cap** | Would trade away document functions without informed choice. **P/I** | **Reject as default.** An explicitly named flattened-image export may exist separately with its losses shown. |

**Should ship first:** the image optimizer and controlled target-size workflow. This is more important than another superficial label on a lossless pass that usually cannot shrink scanned content substantially.

### exif-viewer-remover

**EXIF Viewer / Remover**

**Current capability:** inspection plus byte-level removal for a qualified baseline JPEG subset, preserving specified image payload/orientation/color behavior.

**Research:** [Jimpl](https://jimpl.com/) presents camera, location, copyright and other metadata alongside removal. It reports more than 500,000 monthly users, but that is a provider claim without a geography/time series and is not used as an independent popularity count. [ExifTool's official support table](https://exiftool.sourceforge.net/) distinguishes read/write/delete support across formats and metadata families. Its [official limitations](https://github.com/exiftool/exiftool/blob/master/html/index.html) explain that removal is format-specific; RAW metadata deletion can damage rendering, and PDF metadata removal is not equivalent to erasure. This argues for deeper qualified coverage, not a universal “remove everything” promise.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **Qualified PNG/WebP and broader JPEG inspection/removal** | Current JPEG subset excludes many ordinary web files from the measured inspection/removal task. **T/P** | **Qualify → build — high.** Format-specific before/after metadata and pixel/payload checks. |
| 2 | **Batch cleaning with ZIP and before/after field report** | Makes privacy preparation practical for a set of photos. **P/I** | **Build — medium-high.** Per-file refusal and retained-field summary. |
| 3 | **Selective policy**: location-only, sensitive identifying data, or metadata removal with display-critical retention | Preserves useful capture/credit information when users only need to remove GPS. **P/I** | **Qualify → build — medium-high.** Explain exactly which families are covered. |
| 4 | **Clear metadata inspector**, grouped fields, search and copy/export JSON/CSV | Makes camera/location information understandable instead of a raw tag dump. **T/P** | **Build — high.** No third-party map request required; external map navigation should be explicit. |
| 5 | **HEIC/AVIF/TIFF metadata inspection and removal** | Aligns with the expanded converter and real photo libraries. **P/I** | **Qualify → build — medium.** Container-specific writer, color/orientation/auxiliary-image preservation. |
| 6 | **Capture-time adjustment, copyright/creator editing and sidecar export** | Useful archival tasks but not the same intent as stripping metadata. **P/I** | **Discover then qualify — medium-low.** Select fields and show original values; avoid pretending metadata authenticates capture time. |
| 7 | **Content-credential / C2PA visibility and removal disclosure** | Relevant to transparency about what a transformation retains or loses. **P/I** | **Discover — low measured demand.** First display presence and consequences; avoid unsupported provenance verification claims. |
| 8 | **“Anonymize any image” or wholesale RAW metadata removal** | Visible content can identify a person/location; some metadata is needed to render RAW correctly. **P** | **Reject those promises.** Offer specific verified metadata transformations. |

**Should ship first:** practical web-format coverage, clear inspection and batch/selection policies. The measured market is smaller than major conversion/PDF tasks, so this should share infrastructure rather than dominate the roadmap by report complexity.

### image-to-text

**Image to Text / OCR**

**Current capability:** printed English text in JPEG/PNG/WebP to text using the pinned local native worker. It does not yet mean multilingual document OCR, searchable PDFs, tables or handwriting.

**Research:** [Tesseract.js](https://github.com/naptha/tesseract.js) documents many languages and browser execution, but explicitly excludes native PDF support; rendering PDF pages is separate. [OCR.space searchable PDF](https://ocr.space/searchablepdf) documents an image plus searchable text layer. [Microsoft Data from Picture](https://support.microsoft.com/en-us/excel/insert-data-from-picture) demonstrates clipboard/image-table input, crop guidance, editable review and correction before inserting data. [Adobe OCR guidance](https://helpx.adobe.com/en/pdf/acrobat_reference.pdf) describes review of uncertain recognized words. None of these proves equivalent accuracy from the current English worker.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **Multi-image and selected PDF-page OCR**, page order, plain-text download and ZIP | Expands the measured image-to-text job to whole documents. **T/P** | **Qualify → build — high.** Shared PDF renderer; sequential queue and consistent cancellation. |
| 2 | **Searchable PDF output** with aligned invisible text, page selection and original appearance | A durable end product for scans, not merely copied text. **P/I** | **Qualify → build — high usefulness, medium feature-popularity precision.** Verify search/copy order and positional alignment. |
| 3 | **Table OCR → editable grid → CSV/XLSX**, with image/clipboard/PDF inputs | Direct image-to-Excel regional demand plus US PDF-to-Excel adjacent demand and a clear major-product workflow. **M-adjacent/P** | **Qualify → build — high.** Score cell/row/column accuracy separately from character accuracy; review before export. |
| 4 | **Language/script selection with optional on-demand local packs** | Removes the current English-only ceiling. Official engine support establishes possible scope, not quality. **P/I** | **Qualify → build — high.** Rank language rollout using site audience/query data and fixtures; don't arbitrarily call one language most popular. |
| 5 | **Paste/screenshot input, crop/rotate/deskew and scan cleanup** | Helps users isolate the text they need and improve difficult inputs. **P/I** | **Build / qualify preprocessing — high.** Display transformations and keep originals available. |
| 6 | **Editable recognition review with uncertain-region highlighting**, columns and reading-order control | Turns a plausible string into something users can trust and fix. **P/I** | **Build — high usefulness.** Treat engine confidence as a review signal, not a calibrated correctness probability. |
| 7 | **Structured export**: hOCR/TSV/JSON coordinates and line-break options | Makes OCR reusable for developers and downstream documents. **P/I** | **Build after stable layout contract — medium.** Published schema and explicit missing layout information. |
| 8 | **PDF/image → editable Word document**, with layout reconstruction | US PDF-to-Word demand is very large; the task includes non-OCR documents too. **M-adjacent** | **Discover and qualify as a substantial document-conversion capability — high market relevance.** Don't pretend plain text wrapped in DOCX preserves layout. |
| 9 | **Handwriting, mathematical equations and mixed-script complex layout** | Valuable but distinct recognition classes with no success demonstrated by current fixtures. **I** | **Qualify separately — medium.** Target explicit document classes and quality metrics; do not advertise universal OCR. |
| 10 | **Automatic AI rewriting/translation of extracted documents** | Changes source content and may require a separate processing model/service. No evidence this is the best next OCR upgrade. **I** | **Defer from OCR core.** Accurate extraction and review come first; optional transformation would be a separately labeled workflow. |

**Should ship first:** multipage input, searchable PDFs, table extraction and meaningful language expansion, supported by preprocessing/review. This is materially more ambitious and useful than “add crop and a few languages.” Exact release order among these requires engine experiments; their demand priority should not be reduced solely because they are harder than UI polish.

### background-remover

**Background Remover**

**Current capability:** automatic U2NETP mask → transparent PNG. Thin strands remain a known weakness; manual correction is absent. Broad parent-task demand is strong, but current synthetic IoU evidence does not establish photographic hair/product quality.

**Research:** [remove.bg's partial removal guidance](https://www.remove.bg/b/partial-background-removal) covers erase/restore and brush sizing. [Photoroom White Background](https://www.photoroom.com/tools/white-background) combines a clean background with consistent product presentation; its [batch remover](https://www.photoroom.com/batch/background-remover) and [batch workflow documentation](https://help.photoroom.com/en/articles/14178650-how-to-edit-a-batch-of-images-workflow-web-app) establish batch templates, resizing and shadows. These are concrete expectations for a finished product-image task. They do not prove a brush is the most-searched extension.

| Rank | Candidate addition | Why users would choose it / evidence | Recommendation and confidence |
| --- | --- | --- | --- |
| 1 | **Transparent, white, solid-color or chosen-image background**, with output preview | Turns a cutout into a usable shop/profile asset without another editor. **T/P** | **Build — high.** Preserve original alpha; explicit background/export format. |
| 2 | **Erase/restore brush, undo/redo, zoom and edge inspection** | Lets users repair the current model's mistakes. **P/I** | **Build — high.** Test alpha edits independently from automatic model accuracy. |
| 3 | **Batch removal with consistent canvas/subject placement and ZIP** | Repeated product photos are a complete practical workflow. **P/I** | **Build — high.** Preview individual exceptions; bounded queue and retained partial successes. |
| 4 | **Edge feathering, dehalo and fine-detail repair controls** | Addresses visible cutout artifacts that make the output unusable. **P/I** | **Qualify → build — high.** Representative hair, fur, translucent and hard-edge fixtures; don't claim recovered details were actually preserved. |
| 5 | **Product framing**: automatic bounding box, padding, alignment, aspect presets and optional controlled shadow | Makes catalog images consistent and saves another layout step. **P/I** | **Build / qualify auto-framing — medium-high.** User-adjustable placement and reversible shadow. |
| 6 | **Better automatic model or model selection for portraits/products** | Large market demand warrants improving actual extraction quality, not just adding decoration. **T/I** | **Qualify → build — high usefulness.** Compare real-photo datasets, difficult edges, speed and resources; model choice follows results. |
| 7 | **Alpha-mask export and foreground-only crop** | Useful in design pipelines; narrow but practical extension. **I** | **Build — medium.** Defined mask format and geometry, shared crop controls. |
| 8 | **Selective foreground retention / multiple subjects** | Users may want one item rather than all salient objects. **P/I** | **Qualify → build — medium.** Manual selection first, model-assisted selection only after evaluation. |
| 9 | **Generative backgrounds, object removal and virtual product scenes** | A broader editor/generation product with different quality, compute and privacy implications. **P/I** | **Discover/defer from the first upgrade — medium market relevance, low tool-specific evidence.** Do not assume all users want synthesis rather than accurate cutouts. |

**Should ship first:** finished-background output, mask correction and consistent batch product export. In parallel, qualify real photographic quality improvements. Manual tools mitigate automatic failures but do not substitute for a stronger evaluated model.

### Cross-tool opportunities that should shape the roadmap

The roadmap should connect upgrades into complete jobs without duplicating existing engines:

1. **Upload-ready image:** any admitted input → crop/pad → dimensions → compression target → metadata policy → verified download. The existing upload workflow is the starting point, not a new invention.
2. **Website/product image set:** convert → background removal/correction → consistent framing → responsive AVIF/WebP/JPEG or PNG export → named ZIP. Model improvements and modern encoders have separate qualification work, but the user-facing task should be coherent.
3. **Paper photos → searchable document:** reorder → crop/deskew → chosen paper layout → language OCR → reviewed text layer → controlled PDF compression. This joins Images to PDF, OCR and Compress PDF into a stronger result.
4. **Document submission packet:** select/interleave/organize pages → bookmarks and optional page labels → size optimization → split to actual cap if needed. Reuse PDF Packet rather than adding a competing assembly framework.
5. **Recover editable information:** PDF/image → reviewed text or table → TXT/CSV/XLSX, with DOCX/layout reconstruction as an explicit larger capability. US adjacent conversion demand is too large to omit from research merely because the existing catalog has no corresponding button.

Shared platform work should cover bounded batch jobs, per-item cancellation/errors, ZIP downloads, image frame/page selection, visual comparisons, stable output naming and explicit loss summaries. These are implementation enablers, **not independent popularity claims**.

### Popularity-led decision guidance

The measured evidence supports investing seriously in image resizing/background removal and image/PDF conversion, with HEIC-to-JPEG, merging and genuine PDF compression close behind. It does **not** justify spending the first several releases solely on SVG/ICO while leaving image optimization, document layout, OCR tables/searchable PDFs and practical batch workflows untouched.

At the feature level, the most defensible immediate choices combine directly measured tasks with unmistakable current gaps: batch resizing, byte-target upload preparation, batch HEIC export, printable Images-to-PDF, genuine PDF image optimization, useful PDF image export and completed background-removal output. OCR tables/searchable PDFs, split-by-size, metadata formats and photographic model quality are important planned capability tracks whose exact ordering is provisional. Keep feasibility estimates separate so a popular substantial task can receive a qualification milestone rather than quietly vanish.

For the next evidence refresh, collect first-party query impressions/clicks and tool-start/completion counts by **tool identity and non-sensitive feature choice**, plus comparable keyword estimates for crop/resize modes, searchable PDFs, image/PDF-to-Excel, byte targets, scan cleanup and batch backgrounds. Do not log uploaded content, extracted text, filenames or document metadata. Use the new evidence to revise feature ordering; do not claim that the current partial public keyword sample is a complete popularity census.

### Research completeness and limitations

- All **11 tools in this group** have a current-capability statement, independent online research, at least eight concrete candidates, a ranked recommended subset and a deliberate deferred/rejected candidate.
- Image Converter and MP4-to-MP3 have separate complete reviews in the preceding section.
- The report distinguishes exact-task evidence, adjacent-task evidence, official product precedent and inference throughout.
- No public metric establishes this site's likely captured traffic, a competitor's feature-level usage, or universal satisfaction with current model/codec quality.
- Most sources are official product documentation or primary Semrush data pages. Search snapshots with older dates or unavailable subsequent opens are explicitly labeled; no private paid keyword account or historical dataset was accessed.
- The source baseline came from the frozen project registry/workflows and the previous review; the previous review's recommendations/versioning were not treated as evidence of demand.
- This deliverable is research and proposed product scope. It does not claim any candidate has been implemented or technically qualified in this repository.

## Text and developer workflows

### How to interpret the ranking

There are three different questions: how many people search for the existing task; whether people search for a proposed additional task; and which implementation should ship first. They must not be conflated.

**Measured demand** below means a public Semrush estimate for a named search query, with its country and database month recorded. Semrush defines volume as a rolling twelve-month monthly average, updated monthly, including desktop and mobile. It is neither actual traffic to iworkhere.space nor an exact count of November searches. Synonymous queries overlap and are not added together. [Semrush methodology](https://www.semrush.com/knowledge-base/en/articles/18179662-what-is-search-volume-in-semrush).

**Market evidence** means an official product documents a feature, or a project documents adoption or an explicit feature request. Feature availability establishes an established task, not the fraction of users using it. **Provisional** ranks are recommendations inferred from that evidence and the breadth of the job. They are not measured popularity rankings. Exact feature demand remains unknown where no comparable data was found. Implementation difficulty appears separately and does not masquerade as popularity.

In each tool table the first entries are the recommended order for the upgrade backlog. A `measured` entry has direct evidence for the additional task; an `inferred` entry has only the stated proxy. The distinction is retained even for attractive features. All tools have at least six candidates and an explicit deferral decision.

### Quantitative demand ledger

Unless marked otherwise, these are **US, November 2026 database, estimated average searches per month**, observed 2026-12-17. A provider's table may change later; preserve this date with the roadmap. The domain is where Semrush exposes the query estimate, not the site to which all those searches go.

| Tool or expansion | Query | Estimate | Evidence scope | Primary metric source |
| --- | --- | ---: | --- | --- |
| QR generation | `qr code generator` | 3,350,000 | Existing parent task; does not rank QR options | [Semrush / qrcode-monkey.com](https://www.semrush.com/website/qrcode-monkey.com/overview/) |
| Password generation | `password generator` | 2,740,000 | Existing parent task; passphrase share unknown | [Semrush / passwordsgenerator.net](https://www.semrush.com/website/passwordsgenerator.net/overview/) |
| Word counting | `word counter` | 1,000,000 | Existing parent task | [Semrush / wordcounter.net](https://www.semrush.com/website/wordcounter.net/overview/) |
| QR scanning | `qr code scanner` | 165,000 | Additional task; includes native-app/phone intent | [Semrush / scanqr.org](https://www.semrush.com/website/scanqr.org/overview/) |
| Character counting | `character count` | 74,000 | Existing parent task; no proof of platform-preset share | [Semrush / wordcounter.net](https://www.semrush.com/website/wordcounter.net/overview/) |
| JSON formatting | `json formatter` | 74,000 | Existing parent task | [Semrush / jsonformatter.org](https://www.semrush.com/website/jsonformatter.org/overview/) |
| Text comparison | `text compare` | 27,100 | Existing parent task; no separate word-diff volume | [Semrush / diffchecker.com](https://www.semrush.com/website/diffchecker.com/overview/) |
| JSON viewer | `json viewer` | 22,200 | Additional tree/exploration task; some formatting overlap | [Semrush / jsonformatter.org](https://www.semrush.com/website/jsonformatter.org/overview/) |
| JWT decoding | `jwt decode` | 12,100 | Existing parent task | [Semrush / jwt.io](https://www.semrush.com/website/jwt.io/overview/) |
| Regular expression testing | `regex tester` | 12,100 | Existing parent task | [Semrush / regex101.com](https://www.semrush.com/website/regex101.com/overview/) |
| JSON comparison | `json compare` | 8,100 | Additional task | [Semrush / jsondiff.com](https://www.semrush.com/website/jsondiff.com/overview/) |
| Online QR scanning | `qr code scanner online` | 8,100 | Additional browser task, narrower than generic scanner | [Semrush / scanbot.io](https://www.semrush.com/website/scanbot.io/overview/) |
| URL encoding | `url encoder` | 6,600 | Existing parent task | [Semrush / urlencoder.org](https://www.semrush.com/website/urlencoder.org/overview/) |
| JWT decoding alternate wording | `jwt decoder` | 6,600 | Overlaps `jwt decode`; do not sum | [Semrush / jwt.io](https://www.semrush.com/website/jwt.io/overview/) |
| JSON comparison alternate wording | `json diff` | 5,400 | Overlaps `json compare`; do not sum | [Semrush / jsondiff.com](https://www.semrush.com/website/jsondiff.com/overview/) |
| Markdown conversion | `markdown to html` | 1,900 | Existing parent task; PDF demand unmeasured here | [Semrush / markdowntohtml.com](https://www.semrush.com/website/markdowntohtml.com/overview/) |
| Wi-Fi QR generation | `wifi qr code generator` | 1,900 | Additional concrete content type | [Semrush / qifi.org](https://www.semrush.com/website/qifi.org/overview/) |
| HTML extraction | `html to text` | 1,600 | Existing task; **US October 2026**, not common month | [Semrush / text-html.com](https://www.semrush.com/website/text-html.com/overview/) |
| Text to HTML | `text to html` | 1,300 | Existing reverse task; **US October 2026** | [Semrush / text-html.com](https://www.semrush.com/website/text-html.com/overview/) |
| Base64 decoding | `base64 decode` | 40,500 | Existing parent task; **US October 2026** | [Semrush / base64.guru](https://www.semrush.com/website/base64.guru/overview/) |
| Base64 encoding | `base64 encode` | 9,900 | Existing parent task; **US October 2026** | [Semrush / base64.guru](https://www.semrush.com/website/base64.guru/overview/) |
| Slug generation | `slug generator` | 1,900 | **India November 2026**; do not place in US ordering | [Semrush / slugify.online](https://www.semrush.com/website/slugify.online/overview/) |
| UUID generation / v7 / validation | No comparable direct estimate authenticated | Unknown | Unknown is not zero demand | Official adoption and product evidence below |
| File checksums / HMAC / bcrypt | No comparable direct estimate authenticated | Unknown | Unknown is not zero demand | Official product evidence below |

Searches also attempted feature queries such as passphrase generator, JSON→CSV, JSON→YAML, Markdown→PDF, UUIDv7, file hash and bcrypt. A reliable comparable metric was not exposed in the public results used here. No monthly volume is invented for them. This is a limitation in precision, not a reason to omit the upgrades from consideration.

### slugify

**Slugify Text**

**Current:** single title to a slug. The upgrade should serve content migrations, multilingual publishing and catalog preparation, rather than merely adding another separator dropdown.

**Demand:** India `slug generator` 1,900 is secondary market evidence, not a US ranking. Slugify.online documents multilingual inputs and separator/filter controls. The maintained `@sindresorhus/slugify` project documents transliteration, custom replacements and counter-based collision handling. An IT-Tools user explicitly requested selectable separators; that is one qualitative request, not a survey. [Product](https://slugify.online/about), [library](https://github.com/sindresorhus/slugify), [request](https://github.com/CorentinTh/it-tools/discussions/267).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **Multilingual mode:** preserve Unicode or choose locale-aware transliteration; show original, result and changed characters | Inferred, medium confidence. Directly extends the core task to users whose titles do not survive ASCII-only treatment. Ship with explicit locale selection rather than a claim of perfect transliteration. |
| 2 | **Bulk titles/CSV column → slugs**, original-to-result table and CSV/TXT export | Inferred, medium confidence. Enables catalog and CMS migration work that one-at-a-time conversion does not address. Exact bulk demand unknown. |
| 3 | **Collision and empty-result report**, optional deterministic suffixes, reserve existing slugs supplied by the user | Inferred, medium confidence; counter precedent. This makes the bulk mode operationally useful. Distinguish uniqueness within the submitted collection from availability on a website. |
| 4 | Separator, case, maximum length and keep-word-boundary controls; customizable replacements | Inferred, medium confidence; official controls plus explicit separator request. Preserve a simple default. |
| 5 | **Path builder** for category/title inputs, controlled path separators, URL preview and percent-encoded copy | Inferred, low confidence. Useful for structured catalogs; it must not turn every slash in a title into a new route. |
| 6 | Before/after mapping export for a migration or redirect-planning worksheet | Inferred, low confidence. Keep it an offline mapping aid; users supply old paths and choose destinations. |
| 7 | AI SEO-title rewriting or automatic CMS publishing | **Defer.** No measured demand established for this site's audience; expands from deterministic transformation into editorial claims and connected publishing. |

**Should ship:** ranks 1–4 as one coherent multilingual bulk slug workflow, then path/mapping features if usage confirms demand. **Distinctive outcome:** a usable mapping with collision diagnosis, not a pile of strings. **Feasibility:** the locale tables, normalization order, replacement order and truncation/suffix rules need pinned contracts. The upstream transliteration project explicitly has locale-specific behavior; test Vietnamese and non-Latin scripts as well as Latin accents. [Locale semantics](https://github.com/sindresorhus/transliterate).

### html-text-extractor

**Text / HTML Converter**

**Current:** already bidirectional text↔HTML, with extraction options and local files. Do not count reverse conversion or file input as new work.

**Demand:** October US estimates confirm a real text↔HTML task, but no direct HTML-table or link-extraction search volume was authenticated. TextFixer offers plain-text extraction and metadata extraction; TableConvert offers HTML tables↔CSV and table editing. These are established specific jobs. [TextFixer](https://www.textfixer.com/html/html-to-text.php), [HTML→CSV](https://tableconvert.com/html-to-csv), [CSV→HTML](https://tableconvert.com/csv-to-html).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **HTML table ↔ CSV/TSV**, with table selection, editable preview and reverse semantic HTML-table output | Inferred, medium confidence. High practical value: move copied website tables into spreadsheets and spreadsheet rows into pages. No claim that HTML→CSV outranks all other additions by measured volume. |
| 2 | **Structured HTML→text:** retain headings, list numbering, links as footnotes or inline destinations, chosen whitespace policy | Inferred, medium confidence. Improves the dominant existing extraction job without fetching websites. Extend the existing extraction controls only where missing. |
| 3 | **Link and image inventory:** link text/href and image alt/src to CSV/JSON; user-supplied base URL for resolving relative references | Inferred, medium confidence. Helps content audits and migrations; no request to those URLs is needed. |
| 4 | **Text/CSV→HTML components:** paragraphs, ordered/unordered lists, tables and a URL list to links | Inferred, medium confidence; TextFixer has list/link generators. Consolidates inverse tasks into the current converter. |
| 5 | Extract title, description, headings and document language as a separate metadata report | Inferred, low-medium confidence; explicit TextFixer precedent. Keep it distinct from visible-text extraction. |
| 6 | Batch local HTML files, individual errors and a ZIP of text/tables/reports | Inferred, low confidence for feature popularity; useful extension for migration jobs. Bound total bytes and row counts. |
| 7 | Remote URL crawling, authenticated scraping or pixel-identical rich-page reconstruction | **Defer.** Different acquisition/rendering product, with no evidence here that it outranks local structured conversion. |

**Should ship:** ranks 1–4; the meaningful expansion is structured data in both directions. **Feasibility:** define handling of multiple tables, rowspan/colspan, nested tables, headings and empty cells. CSV must correctly quote commas, quotes and embedded newlines. TableConvert's own API documentation warns that its simple API does not fully escape CSV quotes; this is a reason to qualify our own serialization, not copy assumptions. Markup stays inert, external references remain strings, and spreadsheet-safe export is a choice because escaping changes cell contents. [Parser caveats](https://tableconvert.com/api/reference/html-to-csv), [table import caveats](https://tableconvert.com/api/reference/from/html).

### word-character-counter

**Word / Character Counter**

**Current:** words, grapheme characters, characters excluding whitespace and lines. Grapheme counting is already implemented.

**Demand:** the 1,000,000 `word counter` and 74,000 `character count` estimates make this one of the largest parent tasks. They do not prove that a Unicode inspector is its most popular upgrade. WordCounter documents reading/speaking time, reading level, keyword density and document import. [WordCounter](https://wordcounter.net/), [density options](https://wordcounter.net/blog/2015/11/08/10864_word-counter-keyword-density-feature.html).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **Length budgets and goals:** chosen word/character limit, remaining count, selection count and clearly versioned platform presets | Inferred, medium confidence. Most directly develops the high-demand counting job. User-defined limits must always be available when a platform's rules change. |
| 2 | **Reading and speaking time** with editable words-per-minute assumptions; optional estimated pages with layout assumptions | Inferred, medium confidence; prominent competitor task. Label estimates, allow speaking-rate choice and avoid implying universal comprehension. |
| 3 | **Local document counting:** TXT/Markdown/HTML first, then admitted DOCX/PDF extraction with page/section totals | Inferred, medium confidence; competitor import precedent. Show whether markup, footnotes, tables and extracted text are included. |
| 4 | **Word and phrase frequency**, repeated-word finder and optional common-word exclusions | Inferred, medium confidence; density feature established. Present descriptive frequency, not an SEO-score claim. |
| 5 | **Byte/code-point/UTF-16 budgets** and an invisible-character/line-ending inspector | Inferred, medium-low demand confidence. Strong developer differentiation, but lower than the broad writing jobs unless local analytics say otherwise. |
| 6 | Language-aware sentence/paragraph counts and a separately labeled reading-level estimate | Inferred, lower confidence. Useful, but language and segmentation materially change results. |
| 7 | Plagiarism detection, AI-writing detection and guaranteed SEO grading | **Defer.** They require different evidence and services; a deterministic counter cannot responsibly claim them. |

**Should ship:** ranks 1–4 as the mainstream writing upgrade, with rank 5 an advanced panel. This corrects the old roadmap's bias toward byte counts alone. **Distinctive outcome:** users can answer “does this fit, how long will it take to read aloud, and which repeated phrases should I inspect?” in one place. **Feasibility:** preserve existing count definitions; do not strip invisible characters silently. Document extraction requires separate qualification and must show extraction limitations rather than treat PDF visual content as plain text.

### text-diff

**Text Diff**

**Current:** line-based comparison.

**Demand:** `text compare` 27,100 supports the parent task. Diffchecker's current product explicitly offers word/character detail, unified/split views, whitespace/case ignores, local files, merging and exports. That documents mature user jobs, not exact preference shares. [Official feature page](https://www.diffchecker.com/text-compare/).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **Word and character differences inside changed lines**, with side-by-side and unified display | Inferred, medium confidence. Reveals changed numbers/phrases rather than coloring whole paragraphs. |
| 2 | **Ignore whitespace/case/line-ending changes**, show invisible characters and toggle original-versus-normalized comparison | Inferred, medium confidence. Directly addresses code/log and prose comparison noise. |
| 3 | **Local file comparison and complete downloadable diff**, plain unified patch and self-contained HTML report | Inferred, medium confidence. Makes the outcome reusable in a review or support ticket. |
| 4 | **Choose left/right changes to create a merged text**, with explicit conflict markers and original preservation | Inferred, medium confidence. A substantial editing outcome beyond inspection; exact demand rank unknown. |
| 5 | Collapse unchanged ranges, change navigation, synchronized scrolling and moved-block hints | Inferred, medium confidence. Useful for longer files; moved-block detection must not conceal a changed value. |
| 6 | Multiple-pair batch comparison and ZIP report | Inferred, low confidence. Good for versioned exports, but quantify this job before a large batch UI. |
| 7 | DOCX/PDF visual comparison, folder sync and AI legal-change explanation | **Defer from this tool's first expansion.** Separate extraction/rendering semantics and no feature-level demand proof in this research. |

**Should ship:** ranks 1–3, then rank 4. **Distinctive outcome:** a local, exact comparison plus a review artifact or resolved text. **Feasibility:** cap diff work and output growth; cancellation must remain responsive on large or repetitive inputs. Case/Unicode normalization is an explicit comparison option and never mutates the original strings. Export and on-screen diff must share the same result model.

### markdown-to-html

**Markdown / HTML Converter**

**Current:** both CommonMark→HTML and HTML→CommonMark already exist.

**Demand:** `markdown to html` 1,900 provides a baseline; no comparable Markdown→PDF volume was authenticated. Dillinger documents GFM rendering, local files and styled HTML/PDF export; StackEdit documents selectable CommonMark/GFM extensions, math and diagrams. [Dillinger conversion](https://dillinger.io/markdown-to-html), [Dillinger features](https://dillinger.io/features), [StackEdit](https://stackedit.io/).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **GFM in both directions:** tables, task lists, strikethrough and autolinks with an explicit flavor selector | Inferred, medium confidence; established documentation workflow. Preserve the existing CommonMark contract. |
| 2 | **Safe live preview and ready-to-save styled HTML**, with headings/TOC and local file import/export | Inferred, medium confidence. Makes a conversion result immediately useful as a document. |
| 3 | **Markdown→PDF** through a qualified local rendering/print workflow with paper size, margins and code wrapping | Inferred, medium confidence; two major editor precedents support document export. Do not confuse this feature with rendering a screenshot of text. |
| 4 | **HTML→Markdown loss report**, especially tables, nested structures, styles and unsupported elements; preview before export | Inferred, medium confidence. Important for useful reverse conversion and differentiates from a blind string transform. |
| 5 | Opt-in mathematical expressions and diagrams, each with explicit supported syntax | Inferred, low-medium confidence; StackEdit precedent. Qualify each renderer independently under current security policy. |
| 6 | Batch documents and local image packaging, plus optional DOCX output after feasibility | Inferred, lower confidence. Broader document workflows are possible; image references and output-format losses need clear handling. |
| 7 | Cloud sync, collaborative editing and automatic CMS publication | **Defer.** They change the product into a hosted editor/workspace; no user demand here justifies that before conversion fidelity. |

**Should ship:** ranks 1–4; optional math/diagrams follow measured use. This is a broader document utility, not merely a few Markdown syntax switches. **Feasibility:** prevent input HTML from executing or fetching external resources in preview; define a safe preview separately from exported source. Treat PDF export as a document-layout feature with typography/page-break tests. [Formal GFM syntax](https://github.github.com/gfm/) is the implementation contract, not a competitor's marketing promise.

### json-formatter

**JSON Formatter / Validator**

**Current:** strict formatting/minifying/validation preserves number tokens, large integers, duplicate members, order and original escape spelling. Those properties are a genuine asset and must survive the expansion.

**Demand:** JSON viewer **22,200** and JSON compare **8,100** are directly measured new-task anchors; `json diff` 5,400 overlaps comparison. JSONFormatter documents CSV, YAML and XML conversions; jsoneditor.io documents tree/path/query, comparison, YAML/CSV conversion and TypeScript generation. JSONDiff emphasizes semantic comparison. [JSONFormatter](https://jsonformatter.org/), [jsoneditor.io](https://jsoneditor.io/), [JSONDiff](https://www.jsondiff.com/).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **Tree viewer, search and copy path/value**, with duplicate-member occurrences and exact number display | **Measured adjacent task**, medium-high confidence. `json viewer` 22,200; the query does not separate tree from other viewing styles. |
| 2 | **Structural JSON comparison**, optional member-order sensitivity and explicit lexical-versus-value modes | **Measured additional task**, medium-high confidence. `json compare` 8,100. Preserve duplicate occurrences rather than parsing into a lossy ordinary object. |
| 3 | **JSON ↔ CSV/TSV**, with array-of-records preview, chosen columns, flattening policy and type mapping | Inferred, medium confidence; spreadsheet/data interchange is an explicit competitor workflow. Exact query volume unknown. |
| 4 | **JSON ↔ YAML**, with schema/version choice and warnings for tags, aliases and values JSON cannot represent | Inferred, medium confidence; established configuration task. Keep explicit conversion separate from strict JSON formatting. |
| 5 | **JSONPath/Pointer navigation and bounded queries**, export selected results; optionally JSON Patch after comparison | Inferred, medium confidence; official product precedent. An inspection mode is useful without letting query syntax execute arbitrary JavaScript. |
| 6 | **JSON Schema validation**, local schemas, path-specific errors and deterministic schema-draft selection | Inferred, medium confidence. Adds meaningful validation beyond syntax; no automatic external schema fetching. |
| 7 | **JSON Lines/NDJSON inspection and conversion**, per-record errors, bounded file mode | Inferred, lower confidence. Useful for logs/export datasets; qualify its own grammar and limits. |
| 8 | **JSON ↔ XML**, explicit mapping for attributes, text, arrays and root elements | Inferred, lower confidence. Established feature but non-bijective; add only after mapping contracts rather than “convert anything” promises. |
| 9 | TypeScript interfaces or sample schema generation | Inferred, lower confidence. Helpful sample-derived scaffolding, never presented as a full schema inferred from all possible inputs. |
| 10 | Automatic silent JSON repair, executable JS evaluation, remote URL import and cloud sharing | **Defer.** Repair can be a separately reviewed, preview-only transform later; never change an invalid identifier or discard duplicate members to make the formatter appear successful. |

**Should ship:** ranks 1–4 first, then query/schema. This explicitly widens the old plan beyond comparison to the high-utility conversion family. **Distinctive outcome:** explore, compare and move exact data into spreadsheets/configuration without silently rounding identifiers. **Feasibility:** the token-preserving core needs an ordered/occurrence-aware model shared by viewer and diff. Every conversion must report where its destination cannot preserve source distinctions; CSV/XML are not universal lossless JSON containers. YAML schemas/tags and alias expansion need resource limits.

### qr-code-generator

**QR Code Generator**

**Current:** text/URL→fixed-size PNG with quiet zone.

**Demand:** parent generation is enormous, but the strongest measured new task is **QR scanning**, at 165,000 generic searches and a narrower 8,100 `qr code scanner online`. Wi-Fi generation has direct evidence at 1,900. ScanQR documents browser-local image/camera scanning; QRCode Monkey documents structured payloads and vector exports. [ScanQR](https://scanqr.org/), [image scanner](https://scanqr.org/image-qr-code-scanner/), [QRCode Monkey](https://www.qrcode-monkey.com/), [Wi-Fi tool](https://qifi.org/).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **Read QR from uploaded image, pasted screenshot and optionally camera**; display decoded payload without opening it | **Measured additional task**, high relative confidence. Browser-specific scanner query is a better anchor than assuming all generic scanner searches want this website. |
| 2 | **Wi-Fi QR forms**, including hidden-network flag and explicit authentication mode | **Measured content type**, medium-high confidence. Preserve escaping and show what the QR contains. Do not persist the password. |
| 3 | **SVG and configurable PNG/PDF export**, physical print size, minimum module sizing and printable labels | Inferred, medium confidence. Converts the fixed PNG into a usable print/design asset; widespread product precedent. |
| 4 | **Contact/vCard, email, SMS, telephone, event and location forms** with payload preview | Inferred, medium confidence. No measured ordering among these content types; test clients separately and label support. |
| 5 | **Bulk CSV→QR labels**, filenames, contact-sheet PDF/ZIP and per-row validation | Inferred, medium confidence. Strong operational job for inventory/events; exact bulk demand unknown. |
| 6 | **Color/branding controls and optional logo**, with contrast/quiet-zone checks and independent decode-back | Inferred, medium confidence; visible competitor offering. Local decode-back helps but cannot guarantee every printer/camera. |
| 7 | Barcode formats such as Code 128/EAN plus local reading, admitted as explicitly named symbologies | Inferred, lower confidence within the QR audience. A useful expansion, but separate content/length/check-digit contracts. |
| 8 | Hosted dynamic redirects, tracking accounts or expiring QR subscriptions | **Defer.** A different hosted-service commitment. Static codes should remain usable independently of this site's availability. |

**Should ship:** scanner, Wi-Fi/forms and vector/print export as the next QR upgrade; then batch labels. The old plan's decode-back check alone would miss a substantial public scanner task. **Feasibility:** image decoding is bounded, camera use is explicit, decoded URLs are data, and payload/form serialization has exact fixtures. Geometry comes from the QR standard; a pretty preview is insufficient verification.

### password-generator

**Password Generator**

**Current:** cryptographically random passwords and character-class controls.

**Demand:** parent task is 2,740,000 estimated searches, but passphrase-specific volume was not authenticated. Bitwarden's generator provides both passwords and passphrases, configurable word count/separator and ambiguous-character policy. It also documents practical site-specific policy controls. This is strong product precedent, not proof of a passphrase majority. [Bitwarden generator](https://bitwarden.com/help/generator/), [passphrase tool](https://bitwarden.com/passphrase-generator/), [EFF guidance](https://ssd.eff.org/module/creating-strong-passwords).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **Memorable random passphrases**, word count, separator and pinned licensed language lists | Inferred, medium-high confidence. A major different output suited to typing/remembering, instead of more random-character toggles. |
| 2 | **Explicit site policy editor:** permitted symbols, exclusions, ambiguous-character avoidance and min/max counts | Inferred, medium confidence. Useful when a website rejects generated passwords; impossible rules must fail clearly. |
| 3 | **Batches with a user-initiated local export** and deliberate copy-one/copy-all actions | Inferred, medium confidence. Useful for test/setup tasks, without turning browser storage into an insecure password manager. |
| 4 | **Transparent generation-space estimate** tied to actual policy and word-list size | Inferred, lower confidence. Explain bits/selection assumptions; avoid made-up crack-time guarantees. |
| 5 | **Numeric PIN and high-entropy token modes** with clear output purpose and chosen length | Inferred, medium-low confidence. Different jobs deserve labeled controls rather than calling all outputs equally strong passwords. |
| 6 | Pronounceable-password mode or language-specific mnemonic words | Inferred, lower confidence. Qualify the selection process and strength assumptions; language aesthetics cannot replace randomness. |
| 7 | Password vault, history synced to an account, breach lookup of submitted existing passwords | **Defer.** Changes the product's data handling and trust model. The generator's job should remain making new values locally. |

**Should ship:** passphrases and policy controls, then deliberate batches. **Distinctive outcome:** generate something a person can actually type and a target form accepts, with no concealed weakening. **Feasibility:** uniform secure sampling, pinned word lists, policy feasibility and reset/clipboard handling matter. Do not infer security strength from character variety alone or store generated secrets by default.

### uuid-generator

**UUID Generator**

**Current:** UUIDv4, including batches. Batch generation itself is not an upgrade.

**Demand:** no comparable public search volume authenticated; rank is provisional. UUIDTools exposes v4/v7/v1/v5 and decode/format/export jobs. PostgreSQL 18 added native UUIDv7 on 2025-09-25, which is concrete ecosystem adoption of the format, not a usage count for web generators. [UUIDTools](https://uuidtools.com/), [decoder](https://uuidtools.com/decode), [PostgreSQL release](https://www.postgresql.org/about/news/postgresql-18-released-3142/).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **UUIDv7 generation**, single and batch, with human-readable timestamp inspection | Inferred, medium confidence from database adoption and competitor support. Do not equate modernity with measured popularity. |
| 2 | **UUID/GUID validator and decoder:** version, variant, timestamp where applicable and canonical formatting | Inferred, medium confidence. Gives the existing generator a useful reverse direction. |
| 3 | **Deterministic UUIDv5**, namespace presets/custom namespace and name input | Inferred, medium confidence. A different required behavior for stable identifiers; cannot be replaced by random v4/v7. |
| 4 | **Export formats** TXT/CSV/JSON/SQL values, uppercase/braces/URN and hyphen selection | Inferred, medium confidence. Works with existing batches and common programming/database consumers. |
| 5 | Deduplicate and validate pasted UUID lists, report malformed values and collisions | Inferred, lower confidence. Useful companion to the decoder and bulk export. |
| 6 | Nil/max constants and readable field-layout explanation | Inferred, lower confidence. Small specialist additions, not substitutes for v7 or validation. |
| 7 | UUIDv1/v6 generation, v3 legacy generation, ULID/NanoID families | **Defer pending demand.** Keep in the candidate backlog; legacy/time-node IDs and non-UUID IDs require distinct semantics and labels. |

**Should ship:** v7 plus inspection and v5, with export formats integrated into current batches. **Feasibility:** RFC 9562 is authoritative for layout/vectors; freeze clock rollback and same-millisecond policy, preserve cryptographic randomness and disclose timestamps. V7s must never be advertised as secret credentials. [RFC 9562](https://www.rfc-editor.org/rfc/rfc9562.html).

### base64-encoder-decoder

**Base64 Encoder / Decoder**

**Current:** strict UTF-8 text plus Base64 and Base64URL. URL-safe encoding is already present.

**Demand:** US October estimates are 40,500 decode and 9,900 encode; these are baseline tasks. Base64.guru explicitly offers file/image conversion and data-URI forms, providing concrete new workflow evidence. Exact file/image query volumes were not authenticated. [Image encoder](https://base64.guru/converter/encode/image), [data-URL image extraction](https://base64.guru/tools/data-url-to-image), [converter](https://base64.guru/converter).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **File/image ↔ Base64**, binary output download and clear text-versus-bytes modes | Inferred, medium-high confidence. Addresses the main practical limitation of a text-only encoder; images, PDFs and arbitrary bytes are not UTF-8 text. |
| 2 | **Data URL parse/build**, MIME declaration, image preview, HTML/CSS embedding snippets | Inferred, medium confidence. Completes common web asset use, including the reverse direction. |
| 3 | **Hex/byte inspection**, decoded size and explicit charset decode rather than silent replacement characters | Inferred, medium confidence. Helps diagnose why an encoded payload cannot be shown as text. |
| 4 | **MIME line-wrap and padding controls**, with strict validation and named encoding profile | Inferred, medium confidence. Interoperability controls, distinct from already-supported Base64URL. |
| 5 | Bounded multi-file queue and per-file/ZIP output | Inferred, lower confidence. Useful for asset collections after single-file correctness is established. |
| 6 | Validity diagnosis with exact bad-character/padding positions and a user-reviewed normalization preview | Inferred, medium-low confidence. Useful with copied MIME content; do not silently repair arbitrary corrupted data. |
| 7 | Automatic recursive decode of arbitrary payloads, execution of decoded HTML, or remote file fetching | **Defer.** Not necessary for the conversion workflow, and no demand evidence justifies the extra acquisition/execution surface. |

**Should ship:** file/image conversion and data-URL modes, followed by byte/charset inspection. **Distinctive outcome:** paste a data URL and recover its real file, or create a correctly declared embedded asset. **Feasibility:** use byte-exact fixtures, including invalid UTF-8; cap input/output allocations and support cancel. Base64 is an encoding, and MIME declaration alone does not prove what file is inside. Preview only admitted inert formats.

### url-encoder-decoder

**URL Encoder / Decoder**

**Current:** component and whole-URI percent encoding/decoding.

**Demand:** `url encoder` 6,600 establishes the existing task. URLDecoder documents per-line and recursive decode and charset options; MDN documents the ordered repeated-key and plus-sign behavior of URLSearchParams. The proposed query editor's exact popularity remains unknown. [URLDecoder](https://www.urldecoder.org/), [URLEncoder](https://www.urlencoder.org/), [URLSearchParams](https://developer.mozilla.org/en-US/docs/Web/API/URLSearchParams).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **URL/query parser and builder**, ordered key/value table, repeated and empty keys, path/fragment breakdown | Inferred, medium confidence. Expands an opaque string transform into the actual task of editing a URL accurately. |
| 2 | **Explicit form encoding mode**, with visible distinction among spaces, literal plus signs and percent escapes | Inferred, medium confidence. Avoids a common interoperability mismatch while preserving existing URI modes. |
| 3 | **Batch encode/decode by line**, per-row errors and CSV/TXT export | Inferred, medium confidence; direct competitor precedent. Useful for logs and spreadsheet columns. |
| 4 | **Layer-by-layer nested decoding**, show each result and stop/undo, with a bounded maximum | Inferred, medium confidence; established recursive decoding task. Do not silently replace the original with a fully decoded URL. |
| 5 | **Unicode/Punycode host display and normalization comparison**, show both representations | Inferred, lower confidence. Useful international-domain diagnosis; host and path semantics must not be conflated. |
| 6 | UTM campaign parameter builder and selected tracking-parameter removal preview | Inferred, lower confidence. A useful marketing task but exact demand was not measured here; no blanket claim that deleting query keys preserves behavior. |
| 7 | Short-link expansion, automatic navigation, URL health checking or fetching supplied addresses | **Defer.** These are network services, not necessary to encode and inspect strings. |

**Should ship:** parser/editor, explicit form mode and batch/layer tools. **Distinctive outcome:** inspect why an URL breaks and rebuild it without losing repeated parameters. **Feasibility:** `%20`, `+`, `%2B` and `%252F` need separate fixtures; never decode the entire URL and then split it as though escaped separators were original delimiters. Preserve original text and parameter order. [WHATWG URL contract](https://url.spec.whatwg.org/#application/x-www-form-urlencoded).

### jwt-decoder

**JWT Decoder**

**Current:** unverified header/payload inspection. Decoding does not authenticate a token.

**Demand:** `jwt decode` 12,100 and `jwt decoder` 6,600 overlap; do not sum. JWT.io documents decoding, claim breakdown, optional signature verification and generation. The research supports considering verification rather than automatically forbidding any expansion, but its feature-specific popularity is unknown. [JWT.io debugger](https://www.jwt.io/), [introduction](https://www.jwt.io/introduction).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **Claim-time timeline** for `iat`, `nbf`, `exp`, selected comparison time/time zone/skew and clear expiration state | Inferred, medium-high confidence. Most direct enhancement of the decoded payload's meaning. |
| 2 | **Optional local signature verification**, user-supplied key, explicit algorithm allowlist and separate signature/claims outcomes | Inferred, medium confidence; official debugger precedent. A larger useful capability, subject to its own contract. |
| 3 | **Expected issuer/audience/time claim checks**, showing which checks ran and what was not validated | Inferred, medium confidence. Useful for debugging an application contract; never label a valid signature as proof that every claim is acceptable. |
| 4 | **Compare two tokens' headers/claims**, highlight changed scopes, audiences and times | Inferred, medium confidence. Supports renewal/session debugging without altering the token. |
| 5 | **User-reviewed redacted export**, with a before/after preview and chosen claim list | Inferred, medium confidence. Useful for a support ticket while avoiding accidental full-token sharing. |
| 6 | Local JWK/JWKS file import and key-selection explanation, plus JWS structure/encoding diagnostics | Inferred, lower confidence. Keep key material local and explicit; remote retrieval is a separate service decision. |
| 7 | Token signing/edit-and-resign, automatic identity-provider key fetch and live authorization probes | **Defer.** These exceed inspection/verification; no measured demand establishes priority over the first six. |

**Should ship:** timeline, claim checks and comparison/redaction; implement optional verification as a separately specified advanced mode rather than treat it as inherently impossible. **Feasibility:** no private-token persistence or payload telemetry; use maintained cryptography and vetted algorithms, distinguish unsupported algorithms from invalid signatures, and do not trust the token's `alg` as permission to choose arbitrary verification behavior. This is local developer diagnosis, not a bypass tester.

### regex-tester

**Regex Tester**

**Current:** bounded JavaScript regex execution with matches/captures and a terminable worker. Worker isolation and matching already exist.

**Demand:** `regex tester` 12,100 supports the parent task. Regex101 exposes substitution, extraction, unit tests and multiple flavors; its documentation describes repeatable tests and differences across engines. No feature-level volume establishes a numeric order among replace/test/explain. [Regex101](https://regex101.com/), [substitution](https://regex101.com/substitution), [official feature limits](https://support.regex101.com/application/regex101-pro/).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **Find-and-replace preview**, numbered/named capture substitution, original/output diff and copy/download | Inferred, medium-high confidence. Completes the obvious “I found it; now transform it” workflow. No executable replacement callbacks. |
| 2 | **Named test cases** with should-match/should-not-match and capture expectations, reusable local test-set files | Inferred, medium-high confidence. Helps users establish that a pattern works on edge cases rather than one happy-path example. |
| 3 | **Pattern explanation and syntax reference**, highlighting quantifiers/groups/flags with supported-JavaScript semantics | Inferred, medium confidence. A deterministic parser/help view is distinct from an AI promise to generate a perfect pattern. |
| 4 | **Extract matches/captures to CSV/JSON**, local file input and bounded preview | Inferred, medium confidence. Turns matching into practical data extraction. |
| 5 | **Additional explicit engine flavors**, PCRE2 first subject to demand/feasibility; compare outputs and incompatible syntax | Inferred, medium confidence in established market need; exact ranking unknown. Do not claim JavaScript emulates Python/PCRE. |
| 6 | Code example export for admitted engines and literal-string escaping; bounded benchmark details | Inferred, medium-low confidence. Examples must reproduce flags, Unicode behavior and replacement syntax. |
| 7 | Saved public snippets, account collections, AI pattern generation and arbitrary scripts | **Defer.** Separate persistence/service jobs. Core replacement and test cases offer clearer value first. |

**Should ship:** replacement, repeatable tests and extraction, with explanation alongside; investigate genuine second-engine support after those contracts are stable. **Distinctive outcome:** users leave with a verified transformation and reusable examples, not merely highlighted text. **Feasibility:** every new mode retains work/output limits and termination. Zero-length matches, replacement expansion, Unicode offsets and catastrophic-runtime cancellation need targeted tests; engine performance limits are explicit.

### hash-generator

**Hash Generator**

**Current:** SHA-256/384/512 of text.

**Demand:** no comparable search volume authenticated for file checksum/HMAC/bcrypt. The maintained emn178 tool offers local file hashing, HMAC and byte-encoding choices, plus SHA-3/legacy algorithms. This is concrete task evidence, not proof each algorithm is widely used. [Text/hash modes](https://emn178.github.io/online-tools/sha256.html), [local file checksum](https://emn178.github.io/online-tools/sha256_checksum.html), [algorithm inventory](https://emn178.github.io/online-tools/).

| Rank | Candidate addition | Demand basis and recommendation |
| --- | --- | --- |
| 1 | **Local file checksum and expected-digest comparison**, byte progress/cancel and unambiguous match/mismatch | Inferred, medium-high confidence. Major missing input class and a complete download-verification job. |
| 2 | **Multiple files and checksum manifests**, import/export SHA256SUMS-style records, missing/extra/mismatch reporting | Inferred, medium confidence. Useful release/backup workflow; handling filenames matters as much as the hash string. |
| 3 | **HMAC generation/verification** with explicit message/key encodings and local secret handling | Inferred, medium confidence. A different developer task from an unkeyed checksum, already established in competitor tools. |
| 4 | **Hex/Base64/raw-byte inputs and output representations**, newline/encoding inspection | Inferred, medium confidence. Helps reproduce another system's digest instead of hashing the visible encoded text accidentally. |
| 5 | **Additional algorithms**, SHA-3/BLAKE families after evidence/qualification; legacy MD5/SHA-1 only for interoperability with clear labels | Inferred, medium-low confidence. Do not add twenty algorithms simply to enlarge the menu. Verify distinct SHA-3 versus Keccak semantics. |
| 6 | **Password-hash workbench** for bcrypt/Argon2 parameters and local verification as a distinct mode | Inferred, lower confidence here. A substantial possible expansion, but not interchangeable with file checksums; benchmark resource limits and use maintained implementations. |
| 7 | “Decrypt hash,” password cracking or remote-file URL hashing | **Reject the misleading decrypt claim; defer remote acquisition.** One-way hashes cannot generally be reversed, and cracking is a different product from integrity checking. |

**Should ship:** file verification, manifests, HMAC and encoding controls; treat password hashing as an explicit later candidate rather than casually add an algorithm dropdown. **Distinctive outcome:** verify a collection of downloads and get an actionable discrepancy report. **Feasibility:** Web Crypto `digest()` requires the entire input in memory; claiming large-file streaming requires a separately qualified incremental implementation. File hashes cover original bytes, not text-normalized content. A checksum only establishes agreement with the supplied expected value, not who published the file. [Web Crypto memory constraint](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest).

### Recommended order across this 14-tool subset

This is a **demand-informed product recommendation**, not a fabricated total ordering of unmeasured features. Cost/risk determines release slicing after priority is agreed, and can be reported in a separate column by the planner.

| Demand tier | Recommended upgrade families | Why |
| --- | --- | --- |
| First measured expansion opportunities | QR scanning + structured generation/print output; JSON tree viewing + exact comparison, with conversion family immediately following | Direct additional-task estimates exist: scanner online 8,100, broader scanner 165,000, viewer 22,200, compare 8,100, Wi-Fi QR 1,900. These improve usefulness beyond the already-saturated parent tools. |
| Large parent tasks with strong product precedent | Password passphrases/policies; counter budgets/time/document input; word/character diff and export | Parent estimates are large; added-feature popularity is provisional. Do not assign 2.74M searches to passphrases or 1M to reading-time estimation. |
| Broad developer completion workflows | Binary/image Base64; file-hash verification; regex replacement/tests; JWT timeline/claim checks and optional local verification | These turn inspect-only/text-only tools into complete useful jobs. Hash volumes were not authenticated; Base64 is a different month, so precise cross-tool numeric rank is not justified. |
| Document/configuration and specialist workflows | Markdown GFM/preview/PDF; HTML tables/links; URL structured editing; UUIDv7/v5 and inspection; multilingual bulk slugs | All are researched and retained. Ranking within this tier should be revisited with first-party tool usage and comparable feature-query data, not assumed from implementation ease. |

### Distinctive combinations worth preserving in the roadmap

1. **JSON exactness plus spreadsheet/config conversion:** retaining large IDs and reporting duplicate/member/loss semantics is more valuable than a generic format dropdown.
2. **A complete QR task:** create a structured code, export a print-ready asset, or read one from a screenshot without a paid dynamic redirect account.
3. **Document conversion with a loss report:** Markdown/HTML/table conversions disclose unsupported structures and provide usable output files.
4. **Verification artifacts:** text comparison, regex test sets and checksum manifests yield something a user can retain and rerun locally.
5. **Broader human usefulness:** word limits, reading/speaking time and memorable passphrases should precede niche implementation-facing options where exact demand is unknown.

These are proposed product advantages. This research does not claim that no competitor offers any individual feature, nor that local processing alone is unique. The reason to visit should be a coherent task completed well, explicit fidelity limits and fewer transfers between separate websites.

### Research coverage and limitations

- Coverage: all 14 tools; 102 candidate rows, including 14 explicit deferral/rejection rows. At least six concrete additions considered for every tool.
- Every tool has official product or project sources specific to its task, plus a current-versus-new distinction.
- Quantitative sources: mainly a common US November 2026 Semrush database; HTML and Base64 exceptions are separately marked October, and Slugify is marked India. UUID and hash feature-volume estimates remain unknown.
- The public candidate ranking is not derived from first-party conversion or retention measurements. Public search estimates do not measure retention or value to existing visitors.
- Competitor features were researched from official pages on 2026-12-17. Descriptions may reflect paid tiers; the roadmap does not infer either popularity or exclusivity from their presence.
- No install, runtime benchmark, security assessment or dependency admission was performed. Feasibility statements identify contracts to qualify, rather than claiming production readiness.
- This research does not implement the proposed features or establish runtime acceptance.

## Measurement, time and mathematics

### How to read the ranking

The requested popularity ranking needs a distinction between demand for a task and demand for a particular implementation. A large search volume for “currency converter” establishes the market for conversion, but does not establish that CSV export is more popular than historical conversion. The latter needs its own evidence.

- **M — measured task signal:** a named keyword with provider, country, period and estimated search volume. This is a search estimate, not unique users, conversion completions, attainable traffic or a promise of ranking.
- **P — related-task proxy:** measured demand exists for the parent task, but the proposed addition was not measured independently.
- **F — functional precedent:** an established provider actually offers the feature. This establishes feasibility/product precedent, not how many people use it.
- **U — unmeasured:** no defensible feature-level demand estimate was obtained in this public research. “Unknown” does not mean zero.

Within each tool, numeric ranks are recommendations, with an explicit statement where the popularity order is provisional. Where measured task demand differs, it leads the ordering. Where it does not, repeated user work, task completion and fit break the tie; those choices are editorial judgments, not invented popularity measurements. Engineering sequence is stated separately when a dependency should ship before a more popular feature.

**All main numerical comparisons below use Semrush's United States database, November 2026 report, retrieved 17 December 2026.** The underlying metric is the provider's estimated monthly keyword search volume as displayed in that report. The report month is not a claim that every query was counted directly during November. October data is kept separate. Do not add overlapping synonyms, repeated observations of the same keyword, or parent and child queries into a market total. Public domain pages expose only a handful of top keywords, so absence from a table is not evidence of no demand. Semrush describes its traffic estimates and source aggregation in its [Traffic Checker documentation](https://www.semrush.com/website/) and [Domain Overview documentation](https://www.semrush.com/knowledge-base/en/articles/18178751-domain-overview).

### Comparable task-demand ledger

These are discovery signals, not a feature backlog disguised as analytics. Broad existing tasks are explicitly marked so they cannot be used to justify any arbitrary new feature.

| ID | Query, exactly as reported | Estimated monthly searches | Database / report | What it can support | Primary provider URL |
| --- | --- | ---: | --- | --- | --- |
| M01 | calculator | 24,900,000 | US / Nov 2026 | Existing calculator category only | [Semrush: calculator.net](https://www.semrush.com/website/calculator.net/overview/) |
| M02 | graphing calculator | 1,830,000 | US / Nov 2026 | A graphing mode, not merely calculation history | [Semrush: desmos.com](https://www.semrush.com/website/desmos.com/overview/) |
| M03 | scientific calculator | 1,500,000 | US / Nov 2026 | Scientific functions and an explicit angle mode | [Semrush: geogebra.org](https://www.semrush.com/website/geogebra.org/overview/) |
| M04 | fraction calculator | 823,000 | US / Nov 2026 | Exact fractions, mixed numbers and decimal/fraction conversion | [Semrush: math-salamanders.com](https://www.semrush.com/website/math-salamanders.com/overview/) |
| M05 | ratio calculator | 1,500,000 | US / Nov 2026 | Ratio/proportion solver; adjacent mathematics demand | [Semrush: calculator.net](https://www.semrush.com/website/calculator.net/overview/) |
| M06 | percentage calculator | 3,350,000 | US / Nov 2026 | Existing percentage category; submode ordering remains unmeasured | [Semrush: calculatorsoup.com](https://www.semrush.com/website/calculatorsoup.com/overview/) |
| M07 | tip calculator | 1,830,000 | US / Nov 2026 | Tip and split-bill workflow specifically | [Semrush: omnicalculator.com](https://www.semrush.com/website/omnicalculator.com/overview/) |
| M08 | age calculator | 1,220,000 | US / Nov 2026 | Existing age task; not proof for birthdays versus roster export | [Semrush: calculator.net](https://www.semrush.com/website/calculator.net/overview/) |
| M09 | time zone converter | 1,830,000 | US / Nov 2026 | Named-zone conversion and comparison | [Semrush: worldtimebuddy.com](https://www.semrush.com/website/worldtimebuddy.com/overview/) |
| M10 | pst to est | 74,000 | US / Nov 2026 | Zone-pair convenience; abbreviations still require interpretation | [Semrush: worldtimebuddy.com](https://www.semrush.com/website/worldtimebuddy.com/overview/) |
| M11 | date calculator | 450,000 | US / Nov 2026 | Calendar arithmetic and date difference | [Semrush: datecalculator.org](https://www.semrush.com/website/datecalculator.org/overview/) |
| M12 | 90 days from today | 201,000 | US / Nov 2026 | Add-days workflow specifically | [Semrush: datecalculator.org](https://www.semrush.com/website/datecalculator.org/overview/) |
| M13 | 14 days from today | 110,000 | US / Nov 2026 | Add-days workflow specifically; do not sum with M11 | [Semrush: datecalculator.org](https://www.semrush.com/website/datecalculator.org/overview/) |
| M14 | time calculator | 450,000 | US / Nov 2026 | Duration/time arithmetic category | [Semrush: calculatehours.com](https://www.semrush.com/website/calculatehours.com/overview/) |
| M15 | time clock calculator | 74,000 | US / Nov 2026 | Start/end/break and work-hours workflow | [Semrush: calculatehours.com](https://www.semrush.com/website/calculatehours.com/overview/) |
| M16 | hour calculator | 60,500 | US / Nov 2026 | Hours elapsed/totals task | [Semrush: calculatehours.com](https://www.semrush.com/website/calculatehours.com/overview/) |
| M17 | add calculator time | 8,100 | US / Nov 2026 | Multiple-duration addition | [Semrush: calculatehours.com](https://www.semrush.com/website/calculatehours.com/overview/) |
| M18 | epoch unix timestamp converter | 8,100 | US / Nov 2026 | Existing epoch conversion task; not independent demand for batch | [Semrush: epochconverter.com](https://www.semrush.com/website/epochconverter.com/overview/) |
| M19 | currency converter | 4,090,000 | US / Nov 2026 | Existing currency task, not historical/export feature ranking | [Semrush: xe.com](https://www.semrush.com/website/xe.com/overview/) |
| M20 | usd to inr | 2,740,000 | US / Nov 2026 | Important existing currency pair; not evidence for expanding beyond ECB | [Semrush: xe.com](https://www.semrush.com/website/xe.com/overview/) |
| M21 | cm to inches | 1,500,000 | US / Nov 2026 | Existing length pair; adjacent support for fractional display | [Semrush: unitconverters.net](https://www.semrush.com/website/unitconverters.net/overview/) |
| M22 | mm to inches | 823,000 | US / Nov 2026 | Existing length pair; adjacent support for workshop fractions | [Semrush: unitconverters.net](https://www.semrush.com/website/unitconverters.net/overview/) |
| M23 | kg to lbs | 823,000 | US / Nov 2026 | Existing weight pair; mixed output is a feature hypothesis | [Semrush: unitconverters.net](https://www.semrush.com/website/unitconverters.net/overview/) |
| M24 | celsius to fahrenheit | 450,000 | US / Nov 2026 | Existing temperature task; oven/interval order remains unmeasured | [Semrush: beamex.com](https://www.semrush.com/website/beamex.com/overview/) |
| M25 | volume calculator | 1,220,000 | US / Nov 2026 | Geometry/capacity solver as well as broad volume intent | [Semrush: omnicalculator.com](https://www.semrush.com/website/omnicalculator.com/overview/) |
| M26 | cylinder volume formula | 1,000,000 | US / Nov 2026 | Cylinder capacity with an explained formula | [Semrush: omnicalculator.com](https://www.semrush.com/website/omnicalculator.com/overview/) |
| M27 | area calculator | 1,220,000 | US / Nov 2026 | Area from dimensions, beyond already-known-area conversion | [Semrush: omnicalculator.com](https://www.semrush.com/website/omnicalculator.com/overview/) |
| M28 | oz to ml | 135,000 | US / Nov 2026 | Fluid-measure conversion; ambiguous query requires explicit mass/fluid distinction | [Semrush: metric-conversions.org](https://www.semrush.com/website/metric-conversions.org/overview/) |
| M29 | 4 tablespoons to cups | 22,200 | US / Nov 2026 | Cooking-volume mode and fractional results | [Semrush: metric-conversions.org](https://www.semrush.com/website/metric-conversions.org/overview/) |
| M30 | pace calculator | 60,500 | US / Nov 2026 | Pace/time/distance specifically | [Semrush: active.com](https://www.semrush.com/website/active.com/overview/) |
| M31 | running pace calculator | 14,800 | US / Nov 2026 | Running pace specifically; overlaps M30 | [Semrush: active.com](https://www.semrush.com/website/active.com/overview/) |
| M32 | gas calculator | 27,100 | US / Nov 2026 | Fuel-cost/mileage workflow; term has some ambiguity | [Semrush: fueleconomy.gov](https://www.semrush.com/website/fueleconomy.gov/overview/) |

Separate-period signal: [Semrush: gramstocups.io](https://www.semrush.com/website/gramstocups.io/overview/) exposes **US / October 2026**, `grams to cups` **40,500** and `ml to cups` **40,500**. Keep this outside a strict November sorting table. It is nevertheless direct evidence that ingredient-aware mass/volume and cooking conversions deserve investigation. No November estimate was substituted.

An additional provider-page observation: [Omni's download-time calculator](https://www.omnicalculator.com/other/download-time) displayed **16,219 “helpful” responses** at retrieval. This is an undated, self-reported onsite counter with no exposed denominator or measurement methodology; it is a weak feature-level signal, not monthly traffic and not comparable to Semrush volumes. No recommendation below depends on treating it as an independent traffic measurement.

### length-converter

**Length Converter**

**Current:** one decimal measurement across eight length units. **Demand:** M21/M22 establish strong pair demand, while new-feature ordering is **P/F, provisional**. [CalculatorSoup's feet/inches calculator](https://www.calculatorsoup.com/calculators/construction/feetandinches.php) accepts mixed measurements and performs arithmetic; [UnitConverters' common conversions](https://www.unitconverters.net/) prominently includes feet, inches, centimetres and millimetres. Neither supplies a count of fraction-mode users.

| Rank | Candidate: what could be added | Recommendation and why |
| --- | --- | --- |
| 1 | **Mixed feet/inches and fractional-inch input/output**, such as `5 ft 10 1/2 in`, with selectable rounding denominator and decimal equivalent | **Build.** Extends the already popular centimetre/inch and millimetre/inch tasks to measurements people actually receive. Show exact value, rounded fraction and rounding difference. P/F, not a measured rank over the other additions. |
| 2 | **Dimension arithmetic and scale conversion**: add/subtract measured lengths; convert drawing length at `1:n` to real length and back | **Build after the parser.** Solves construction/model/drawing work rather than adding obscure unit labels. Scale must be explicit and different from unit conversion. F/U. |
| 3 | **Cut-list or measurement-table conversion** with quantities, row totals, mixed units, labels and CSV | **Build as a shared table capability.** A useful continuation of ranks 1–2; no evidence that CSV itself is more popular than the task. U. |
| 4 | **On-screen ruler / image measurement calibration** | **Defer pending demand and calibration research.** Attractive, but screen density and zoom prevent a trustworthy physical ruler without calibration. Not required to improve conversion. U. |
| 5 | **Tolerance-range conversion and nearest standard fraction** | **Retain as workshop follow-up.** Display both endpoints and the chosen rounding rule; useful alongside ranks 1–3, with demand unmeasured. U. |

**Reason to return:** move from a mixed measurement to a useful cut list without retyping or losing fractional precision. Qualification: distinguish feet/inches quotes from locale decimal punctuation; explicitly handle negative values, carry and overflow; preserve the existing decimal mode. Do not present a cut-list total as an optimized cutting plan.

### weight-converter

**Weight Converter**

**Current:** one value in g/kg/lb/oz. **Demand:** M23 is strong for the existing task. Additional-mode ranking is **provisional**. [Inch Calculator](https://www.inchcalculator.com/convert/stone-to-pound/) provides stone-to-pound/ounce conversion; [King Arthur Baking](https://www.kingarthurbaking.com/learn/ingredient-weight-chart) publishes ingredient-specific volume/mass references. The latter demonstrates why ingredient conversion cannot be one universal grams-per-cup constant.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Combined lb/oz and stone/lb**, with metric output and normalized mixed-unit results | **Build.** Removes a common input mismatch on top of the measured kg/lb task. Prioritize lb/oz for a US-led roadmap; validate UK demand before giving stone/lb higher prominence. P/F. |
| 2 | **Ingredient weights and recipe scaling**, including cups/spoons to grams through a selected ingredient and preparation state | **Build jointly with Volume after data qualification.** The separate October `grams to cups` signal is direct task evidence. This is more substantive than a generic weight CSV. Support custom user-supplied mass-per-volume data too. M-other-period/F. |
| 3 | **Complete practical mass ranges**: micrograms, milligrams, tonnes, US short tons, Imperial long tons; explicit troy-ounce mode | **Build commonly requested missing units, not an indiscriminate list.** Keep medical dosage and commodity price calculation outside the converter. Exact feature demand was not measured. F/U. |
| 4 | **Parcel/ingredient list with tare, net, gross and quantity totals** | **Build if table workflows are validated.** Mass balance is distinct from shipping-price estimates; labels and rows remain local. U. |
| 5 | **User-defined density/material presets for mass from volume** | **Defer broader materials until a sourced density contract exists.** Baking is a bounded first application; metal/liquid density depends on composition and conditions. U. |

**Reason to return:** accept the measurement as written, produce the units a scale expects, and scale a whole recipe or parcel list. Qualification: ordinary mass ounces, fluid ounces and troy ounces are different units. Ingredient references are approximate, preparation-specific and attributed; do not silently assume water density.

### temperature-converter

**Temperature Converter**

**Current:** absolute Celsius/Fahrenheit/kelvin. **Demand:** M24 is an existing-task proxy. No comparable measurement established oven mode versus interval conversion; the following ranks are **provisional**. [The Calculator Site's oven converter](https://www.thecalculatorsite.com/cooking/oven-temperatures.php) distinguishes gas marks and fan ovens with approximate settings. [UnitConverters' interval converter](https://www.unitconverters.net/temperature-interval-converter.html) handles temperature differences separately.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Oven mode: °C/°F, gas mark, fan/conventional reference chart** | **Build with Volume's cooking upgrade.** It completes a concrete recipe workflow. Label oven settings as approximate rather than showing exact thermometric precision. P/F. |
| 2 | **Temperature change/interval mode** | **Build.** Essential semantic extension: a 1°C reading and a 1°C increase produce different Fahrenheit results. Strong correctness value; feature popularity unmeasured. F/U. |
| 3 | **Convert a range or pasted sensor column**, with timestamps/labels preserved, explicit input scale and export | **Build when shared table support lands.** Useful for laboratory, weather and process records. Avoid automatically sending these data to a server. U. |
| 4 | **Rankine and selected engineering scales** | **Defer until query or user demand identifies the missing scale.** Adding niche units is lower-value than completing the oven and interval tasks. U. |
| 5 | **Air-fryer recipe adaptation, including cooking time** | **Defer as a separate empirical feature.** Time and temperature cannot both be derived from a universal conversion constant; do not relabel heuristic cooking advice as unit conversion. U. |

**Reason to return:** adapt both recipe measurements and oven settings, or convert an entire temperature record while retaining whether values are readings or changes. Qualification: absolute-zero checks apply to readings; fan settings need a documented approximation and never a food-safety guarantee.

### volume-converter

**Volume Converter**

**Current:** metric, US liquid and Imperial volume conversion. **Demand:** M25/M26 identify a substantial **geometry/capacity** opportunity omitted from the previous plan; M28/M29 directly support cooking measures. [Calculator.net's volume tool](https://www.calculator.net/volume-calculator.html) offers dimensions-to-volume shapes. [King Arthur's ingredient chart](https://www.kingarthurbaking.com/learn/ingredient-weight-chart) and [The Calculator Site's recipe family](https://www.thecalculatorsite.com/cooking/oven-temperatures.php) establish ingredient and recipe continuations.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Capacity from dimensions**: box, cylinder, sphere, cone; solve for a missing dimension; return litres/gallons and cubic units | **Build.** M25 1.22M and M26 1M are direct task signals, stronger than evidence for a standalone CSV feature. Begin with box and cylinder, then add qualified shapes. |
| 2 | **Cooking measures with fractions**, explicit cup/spoon systems, fluid-ounce disambiguation and readable mixed fractions | **Build.** M28 135K and M29 22.2K directly support these tasks. Retain precise internal units and sensible recipe display. |
| 3 | **Ingredient-aware cups/spoons ↔ grams** | **Build after bounded data validation.** October `grams to cups` 40.5K is a separate-period measured signal, not part of the November ordering. Require ingredient selection and optional custom density; surface approximate mass. |
| 4 | **Whole-recipe scaling** by servings or multiplier, mixed volume/mass rows and printable/local export | **Build on ranks 2–3.** The differentiator is a complete conversion session, not the existence of a single conversion pair. Feature demand is inferred, not measured. |
| 5 | **Partly filled tank/cylinder and irregular container capacity** | **Qualify as a second capacity stage.** Horizontal-cylinder fill geometry and shape assumptions need their own contract; do not treat all tanks as rectangular. F/U. |

**Reason to return:** solve “how much does this container hold?” and “how do I make this recipe with my measuring equipment?” in one local workflow. These should be clearly named modes within Volume; avoid cluttering the basic pair form. Qualification: cubic dimensions may each use different length units; US/Imperial gallons and metric/US cups must remain explicit. A proprietary ingredient chart is evidence of the task, not blanket permission to copy its entire dataset.

### area-converter

**Area Converter**

**Current:** converts a supplied area. **Demand:** M27 1.22M supports area calculation beyond conversion. [CalculatorSoup's square-footage tool](https://www.calculatorsoup.com/calculators/construction/square-footage-calculator.php) handles several shapes, quantities, waste and cost. The previous rectangle-only recommendation was too narrow for the researched task.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Area from dimensions for rectangle, circle, triangle and trapezoid**, with a labelled visual and mixed-unit lengths | **Build.** Direct area-task demand, though individual shape popularity is unknown. Use dimensions with meaning rather than one unlabelled formula box. |
| 2 | **Composite room/wall areas with additions and cutouts**, quantities and separate net/gross totals | **Build after core shapes.** Completes room/floor/wall work. Existing providers establish the workflow; relative popularity versus rank 1 is not independently measured. |
| 3 | **Material estimate** using entered waste percentage, coverage per pack and unit price | **Build as an optional continuation.** Gives purchase quantity and cost from the area without pretending to know product coverage. No automatic pricing. |
| 4 | **Land/plot area from planar coordinates or a list of dimensions** | **Qualify later.** Useful niche, but planar geometry, geodesic area and legal surveying are different problems. Do not claim land-boundary accuracy or infer an irregular area from insufficient sides. |
| 5 | **Area table, totals and export** | **Bundle with composite areas.** Valuable workflow output; no reason to rank generic export ahead of geometry using the category's 1.22M searches. |

**Reason to return:** calculate a multi-part space and the amount of material, not just reformat a square-foot figure. Qualification: reject impossible triangles, negative cutout results and malformed dimensions; keep coverage, rounding to whole packs and user-entered waste visible.

### speed-converter

**Speed Converter**

**Current:** five speed units. **Demand:** M30/M31 directly support pace. [Calculator.net's pace calculator](https://www.calculator.net/pace-calculator.html) supports pace/time/distance and multiple segments; this report adopts mathematical functionality rather than its physiological commentary.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Bidirectional pace ↔ speed ↔ duration/distance**, including min/km and min/mile | **Build.** Direct measured task demand: pace 60.5K and running pace 14.8K, overlapping rather than additive. Solve whichever variable is missing. |
| 2 | **Race-distance presets and target splits**, including negative/positive split plans with explicit segment lengths | **Build after pace.** Finishing-time and split calculation completes the task. Relative feature popularity is F/U, not separately measured. |
| 3 | **Swim pace per 100 m/100 yd and pool-lap totals** | **Retain as a bounded follow-up.** Avoid forcing a runner's units on another pacing task; verify demand separately. U. |
| 4 | **Trip segments with different speeds/stops and correct weighted average** | **Build when list support is available.** Never average unequal-duration speeds arithmetically. F/U. |
| 5 | **Mach conversion with specified medium and temperature** | **Defer.** A niche physical model rather than a fixed speed-unit constant, with no measured signal in this review. U. |

**Reason to return:** plan and compare a complete activity or trip rather than opening separate unit and pace calculators. Qualification: zero-speed/zero-distance behavior must be explicit; preset distance is a user convenience, not a performance prediction.

### data-storage-converter

**Data Storage Converter**

**Current:** exact decimal/binary bit and byte amounts. **Demand:** no comparable US November keyword figure was obtained for the additions. Ranking is **provisional F/U**. [Omni's download-time calculator](https://www.omnicalculator.com/other/download-time) establishes the file-size/bandwidth/time task and supplies the weak onsite helpful-count observation described above.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Download/upload/transfer time**, solving size, throughput or duration with explicit bit/byte units | **Build.** Strongest concrete adjacent task found. Present ideal time and an optional user-entered effective-throughput factor separately. |
| 2 | **Advertised capacity versus displayed binary capacity**, explaining GB/GiB and TB/TiB with no fake “missing space” diagnosis | **Build beside the current converter.** Useful interpretation of already-supported mathematics, with reserved capacity separate from prefix differences. |
| 3 | **Media size/bitrate/duration budget**, including separate audio/video streams and optional entered container overhead | **Build as a shared bridge to media tools.** Lets a user ask what bitrate fits a size target or how large a recording will be. Estimates require a stated constant/average bitrate model. |
| 4 | **Storage planning worksheet**: files × typical size, reserve percentage, required capacity and remaining quota | **Retain after transfer time.** Local table workflow with explicit assumptions; no invented compression ratio or hardware performance. |
| 5 | **RAID/NAS usable capacity** | **Defer until separately researched.** Array layout, unequal drives, redundancy and filesystem overhead require a dedicated product contract. It should not displace more immediate tasks merely because it is unusual. |

**Reason to return:** connect file size, transfer time and a media/storage budget. Qualification: use exact integer/decimal arithmetic for large counts; bandwidth and capacity use separate dimensions; do not label a calculated transfer duration as a measured speed test.

### pressure-converter

**Pressure Converter**

**Current:** absolute pressure conversion. **Demand:** no comparable November US feature-level metric was obtained. Ranks are **provisional F/U**. [SensorsONE's gauge-plus-barometric calculator](https://www.sensorsone.com/gauge-plus-baro-to-absolute-pressure-calculator/) and [TE Connectivity's pressure-reference documentation](https://www.te.com/en/products/sensors/pressure-sensors/pressure-transducers.html) distinguish absolute, gauge and differential measurements. [Galco's engineering converter](https://cms.galco.com/engineering-calculators/unit-converter) exposes pressure charts and engineering unit families.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Gauge ↔ absolute pressure with an entered ambient reference**, clearly displaying psig/psia or barg/bara | **Build.** Resolves a substantive ambiguity that a broader unit list cannot. The reference is not supplied by changing units alone. |
| 2 | **Purpose-specific unit views** for psi/bar/kPa and HVAC/vacuum water/mercury-column units | **Build missing units and useful reference tables after checking the registry.** Task labels improve interpretation; avoid prescribing a tire setting or process setpoint. |
| 3 | **Liquid head ↔ pressure using entered density and gravity** | **Qualify next.** Useful tank/process work, but requires extra physical inputs and a clear constant-density approximation. |
| 4 | **Vacuum presentation**, showing absolute pressure, below-ambient amount and percentage of the chosen atmospheric reference | **Retain.** Make percentage denominator explicit and avoid ambiguous negative absolute pressure. |
| 5 | **Calibration/reading table with reference pressure and converted uncertainty bounds** | **Defer until user demand supports it.** Do not imply instrument calibration certification from arithmetic. |

**Reason to return:** convert both the measurement unit and its physical reference without losing which one the input used. Qualification: atmospheric pressure is an input or explicitly chosen standard, not a hidden current-local value. Differential pressure is not interchangeable with absolute pressure.

### energy-converter

**Energy Converter**

**Current:** energy-unit conversion. **Demand:** feature-level quantitative popularity remains **U**. [Calculator.net's electricity tool](https://www.calculator.net/electricity-calculator.html) supports device-use cost; [Inch Calculator's Wh/Ah tool](https://www.inchcalculator.com/wh-to-ah-calculator/) requires voltage; [RapidTables' food-energy conversion](https://www.rapidtables.com/convert/energy/kj-to-cal.html) distinguishes food Calories, small calories and alternative calorie definitions.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **kWh cost comparison from measured energy or power × time**, with entered tariff and multiple scenarios | **Build.** Broad practical use and a defined calculation. Own the energy/cost result here; Power should link into the same engine rather than duplicate it. F/U. |
| 2 | **Battery Wh ↔ Ah/mAh using an explicit voltage**, plus a simple runtime estimate from entered load | **Build after a clear nominal-voltage and efficiency contract.** Solves the common mismatch between energy and charge labels; neither converts without voltage. F/U. |
| 3 | **Food-label kJ ↔ kcal and per-serving ↔ per-100-g energy** | **Build a narrowly mathematical mode if food-unit demand is confirmed.** This is not a calorie-intake or diet recommender. The distinction between cal and kcal must be prominent. F/U. |
| 4 | **Heating-energy worksheet** using entered mass, specific heat and temperature change | **Defer behind ranks 1–3.** Qualify phase changes, efficiency and material data before broadening to heating advice. U. |
| 5 | **Time-series energy total from measured power samples**, with interval rules and gaps made explicit | **Retain for a later technical workflow.** More useful than another energy-unit dropdown, but requires its own input/data-quality specification. U. |

**Reason to return:** understand what a usage measurement costs or what a battery label means, with every assumption visible. Qualification: energy is not power, charge is not energy, and tariff-only output excludes unentered standing charges and taxes. Nominal battery energy is not a guaranteed usable runtime.

### power-converter

**Power Converter**

**Current:** watts and distinct horsepower definitions. **Demand:** no defensible comparable keyword estimate for the proposed extensions was retrieved. Ranks are **provisional F/U**. [RapidTables' watts-to-amps calculator](https://www.rapidtables.com/calc/electric/Watt_to_Amp_Calculator.html) exposes DC, single-phase AC and three-phase AC inputs; its formulas require voltage and, for AC, power factor. [Michigan State's electrical-equations note](https://www.maec.msu.edu/application/files/3417/1923/9654/Tech_Note_213_Electrical_Equations.pdf) independently describes why AC requires that additional factor.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Watts/volts/amps solver**, with explicit DC or AC mode, power factor and line-to-line/line-to-neutral choice where relevant | **Build a qualified electrical mode.** It answers a different and useful task; do not falsely describe watts and amps as the same dimension. |
| 2 | **Appliance load table**, quantities, running power and entered duty time, linked to Energy's kWh/cost engine | **Build jointly with Energy.** Avoid duplicate formula owners. Do not guess startup loads or recommend a breaker from this table. |
| 3 | **Mechanical power from torque × rotational speed**, with a missing-variable solver and existing hp definitions | **Qualify as a second mode.** Distinguish shaft output from electrical input and require efficiency for crossing that boundary. |
| 4 | **Real/apparent/reactive power and power-factor comparison** | **Retain after AC qualification.** Explain W/VA/var and the model's sinusoidal/balanced assumptions. |
| 5 | **Automatic appliance database, generator sizing or electrical installation recommendations** | **Defer.** The research did not justify maintaining device-specific or jurisdiction-specific recommendations inside a unit tool. |

**Reason to return:** calculate the missing electrical quantity and carry an explicit load table into energy costing. Qualification should remain mathematical and transparent; no wire, circuit-protection or installation-safety conclusion follows from a simple wattage result.

### fuel-economy-converter

**Fuel Economy Converter**

**Current:** reciprocal metric/US/Imperial economy conversion. **Demand:** M32 provides a **27.1K** gas-calculation task signal, while subfeature ordering is partly inferred. [Calculator.net's fuel-cost calculator](https://www.calculator.net/fuel-cost-calculator.html) takes distance, economy and unit price; its linked mileage task is the appropriate precedent for actual consumption measurement.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Trip fuel and cost**, with return trip, passengers and comparison of two entered vehicles/scenarios | **Build.** Closest direct match to the measured gas-calculator task. Per-person split is a continuation, not a separately measured feature. |
| 2 | **Actual economy from distance/odometer and fill quantity**, including a local fill-up log and weighted totals | **Build.** Completes the reverse direction rather than requiring the user to already know MPG. Explain partial-fill limitations. F/U. |
| 3 | **Break-even comparison** of fuel price, economy and annual entered distance | **Build after the basic trip worksheet.** Show arithmetic savings, not an automotive purchase recommendation. F/U. |
| 4 | **EV efficiency units**: Wh/km, kWh/100 km, mi/kWh, with entered tariff and charging efficiency | **Qualify as an explicitly separate mode.** Useful extension, but no measured feature-level demand in this review. Never treat electric consumption as liquid gallons without a named equivalence convention. |
| 5 | **Live route mapping and local pump-price acquisition** | **Defer.** Adds external services, data freshness and geography costs without being necessary to solve an entered trip. |

**Reason to return:** go from a fill-up or trip to an understandable cost comparison. Qualification: distinguish US and Imperial gallons everywhere; sum actual fuel and distance before computing overall economy, instead of averaging per-tank MPG.

### angle-converter

**Angle Converter**

**Current:** decimal angles and qualified approximate radians. **Demand:** no comparable US November number was retrieved for DMS or symbolic π input. Ranking is **provisional F/U**. [Omni's angle tool](https://www.omnicalculator.com/conversion/angle-converter) offers DMS, π-radians and multiple angle units. [Khan Academy](https://www.khanacademy.org/math/algebra-home/alg-trig-functions/alg-intro-to-radians/v/we-converting-degrees-to-radians) demonstrates exact π forms; this supports the numerical contract, not a popularity claim.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Exact rational multiples of π**, input such as `3π/4` and output `135°`, plus a separately rounded decimal | **Build with the Calculator fraction/scientific kernel.** Avoid reducing an exact mathematical input immediately to a rounded decimal. |
| 2 | **Degrees/minutes/seconds and decimal degrees**, with explicit sign/hemisphere notation rules | **Build.** Useful for measurement and coordinate data. DMS parsing is not the same as time H:M:S. |
| 3 | **Reference-angle/unit-circle view**, coterminal angles and optional normalization | **Build as an explanation mode.** Keep the original angle visible; 450° must not silently become 90°. |
| 4 | **Slope/pitch/grade ↔ angle**, with percent versus ratio labels and rise/run units | **Qualify after core angle modes.** A useful construction/math bridge with additional semantics; demand remains unknown. |
| 5 | **Bearing/azimuth conversion and coordinate table export** | **Retain as a surveying/navigation follow-up.** Specify axis, direction and ranges; no unsupported magnetic-declination or surveying accuracy claim. |

**Reason to return:** preserve exact mathematical expressions and real measurement notation in the same workspace. Qualification: DMS carry, negative zero, π-expression bounds, tangent singularities and normalization must each have defined behavior.

### currency-converter

**Currency Converter**

**Current:** current dated ECB reference snapshot. **Demand:** M19 **4.09M** establishes a large existing category; M20 identifies a major existing pair. They do **not** rank historical conversion above batches. The order below is **provisional F/P**. [Xe's Currency Tables](https://www.xe.com/currencytables/) explicitly offers chosen-date/base-currency tables. The [ECB primary feed page](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) provides historical time series, publishes on working days and describes its values as informational reference rates.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Historical-date conversion with visible effective rate date**, bounded date range, rate-source attribution and downloadable receipt | **Build.** Substantial new job for expenses and historical comparisons. The provider already exposes historical data; demand superiority over batches remains unmeasured. |
| 2 | **Multi-currency amount table / travel price card**, with one snapshot, many currencies and user-defined price increments | **Build.** Lets users compare a basket or carry a conversion table. Data remain local after acquisition of the public rate snapshot. |
| 3 | **Batch/CSV conversions including a date per row**, exact arithmetic and per-row rate provenance | **Build on ranks 1–2.** A differentiated no-upload workflow for invoice/expense files. Export must preserve requested date versus actual publication date. |
| 4 | **User-entered exchange spread and fixed fee**, comparing a reference estimate with a quoted rate | **Qualify next.** Helps explain a travel or exchange quote without presenting ECB output as a bank transaction price. |
| 5 | **Broader currency/provider coverage and simple history chart** | **Research provider contract before committing.** Missing currencies may be useful, but existing USD/INR demand does not prove demand for an unmeasured new currency. Avoid merely switching to an opaque “live” feed. |
| 6 | **Rate alerts, account sync and actual transfer initiation** | **Defer.** These add persistent services and product obligations; they are not necessary to improve a local converter. |

**Reason to return:** reproduce a conversion on the requested date, process an expense file privately, and retain an audit-friendly rate record. Qualification: weekends/holidays and unavailable currencies remain explicit; no silent previous-date substitution. Preserve reference-rate wording, deterministic rounding and cancellation. Historical source use must be checked against the actual feed/data terms during implementation.

### calculator

**Calculator**

**Current:** basic arithmetic with expression URL sharing. **Demand order is materially different from the previous roadmap.** M02 **graphing 1.83M**, M03 **scientific 1.5M**, M05 **ratio 1.5M**, M04 **fraction 823K** provide task-level signals. A local calculation sheet is useful, but its demand was not measured and it must not replace these candidates merely because it is easy to build. [Calculator.net's scientific interface](https://www.calculator.net/scientific-calculator.html) and [fraction interface](https://www.calculator.net/fraction-calculator.html) demonstrate concrete function sets.

| Demand rank | Candidate | Recommendation and implementation decision |
| --- | --- | --- |
| 1 | **Graphing mode**: multiple explicit functions, table of values, pan/zoom, intercept inspection and graph/image export | **Keep as a real roadmap deliverable.** Largest measured new-task signal here. Ship after the expression/function kernel and graphical accessibility/performance qualification; do not claim all of Desmos or symbolic algebra is included. |
| 2 (tie) | **Scientific mode**: trig/inverse trig, DEG/RAD, logs, powers/roots, constants, scientific notation and expression editing | **Build first as a foundation.** M03 1.5M. This ordering is a dependency decision, not a claim that scientific is more popular than graphing. |
| 2 (tie) | **Ratio/proportion solver** with missing terms, simplification and scaling | **Build as a distinct math mode or tightly integrated Percentage continuation.** M05 1.5M. Choose one owner; do not create duplicate implementations. |
| 4 | **Exact fractions and mixed numbers**, decimal/fraction conversion, simplification and optional worked transformations | **Build alongside the scientific foundation with explicit exact/approximate modes.** M04 823K. Share the parser/rational logic with Length, Volume and Angle where appropriate. |
| Unmeasured | **Local calculation notebook**, named values, history, copy/export and explicit sharing | **Bundle as workflow improvement.** Useful differentiation and repeat use, but not a substitute for the measured feature families. Keep ordinary calculations out of automatic URL updates. |
| Unmeasured | **Programmer mode**: bases, bitwise operations and fixed-width signed values | **Coordinate with existing developer tools before adding.** Avoid duplicating a base converter. A dedicated numeric-semantics contract is required. |
| Unmeasured | **CAS, symbolic calculus, matrix suite and automatic word-problem AI** | **Defer separate large scopes.** Graphing popularity does not establish demand for all of these; do not imply they ship with a basic plotter. |

**Reason to return:** combine exact fractions, scientific calculations and graphs with reusable local notes; this is a substantial capability upgrade. Qualification: bounded parsing, operator precedence, angle mode, numerical precision, singularities and graph sampling need contracts. No arbitrary JavaScript evaluation. A graph is an approximation unless a separate symbolic result proves otherwise.

### percentage-calculator

**Percentage Calculator**

**Current:** five exact-decimal percentage modes. **Demand:** M06 **3.35M** validates the core task, while M07 **tip calculator 1.83M** identifies a specific new workflow. [CalculatorSoup's percentage family](https://www.calculatorsoup.com/calculators/percent-calculators.php) covers distinct percentage tasks; its [discount calculator](https://www.calculatorsoup.com/calculators/financial/discount-calculator.php) solves for price, discount or original amount.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 by measured adjacent-task signal | **Tip and bill split**, with tax inclusion explicitly chosen, people count, rounding and amount per person | **Build if Percentage remains the owner.** M07 is direct demand, unlike a generic “more modes” claim. It must not displace or relabel the five existing modes. |
| 2, provisional | **Reverse percentage / discount / tax-inclusive amount**, solving the original amount from the final amount | **Build.** Completes a common inverse task with provider precedent; exact submode volume unknown. |
| 3, provisional | **Sequential adjustments**, showing each discount/increase, final amount and equivalent net change | **Build.** Two 10% reductions are not 20%; a transparent chain is more useful than a black-box result. |
| 4, provisional | **Percentage points versus relative percent change**, side-by-side with clear base | **Build.** Addresses recurring interpretation errors. Do not count existing change mode as wholly new. |
| 5, provisional | **Margin versus markup and break-even selling price**, with costs and target percentage | **Retain as a business mode after validating search demand.** Different denominators must remain explicit. |
| 6, provisional | **Row/column percentage table**, share-of-total, change comparisons, export and error handling | **Bundle after modes.** Valuable workflow output, but no evidence it is the highest-demand addition. |

**Reason to return:** solve a practical bill or pricing question and see how the result was built. Qualification: zero bases, 100% inverse discounts, negative inputs, row totals, rounding residuals and tax/tip ordering must have explicit rules. Do not silently use a jurisdiction's tax rate.

### time-arithmetic

**Time Arithmetic**

**Current:** two nonnegative H:MM durations. **Demand:** M14 **450K**, M15 **74K**, M16 **60.5K** and M17 **8.1K** identify several related jobs. [Calculator.net's time calculator](https://www.calculator.net/time-calculator.html) includes seconds and expression arithmetic; its [hours calculator](https://www.calculator.net/hours-calculator.html) handles start/end times and dates.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1, direct work-hours signal | **Work-hours/time-card mode**: start, end, breaks, overnight date, daily/weekly total and decimal hours | **Build.** M15 74K/M16 60.5K support a complete task beyond adding two durations. Do not turn it into unqualified payroll or overtime-law advice. |
| 2, direct addition signal | **Multiple durations and expression/list input**, days/hours/minutes/seconds, signed subtraction, decimal hours, multiplication/division | **Build.** M17 8.1K directly supports addition; M14 is broader. Preserve existing simple input and let totals exceed 24 hours. |
| 3, provisional | **Elapsed time between date-times**, named zone and explicit DST-aware versus wall-clock interpretation | **Build on Timestamp's common time-zone kernel.** It prevents overnight/DST mistakes without duplicating zone logic. |
| 4, provisional | **Schedule/segment worksheet**, starting time plus task durations, breaks, end times and CSV | **Retain after ranks 1–3.** Useful for work logs, events and media segments; no independent volume retrieved. |
| 5, provisional | **Frame/timecode arithmetic for video** | **Defer until media users validate it.** Frame rates, rational rates and drop-frame notation are separate semantics, not just an H:M:S input mask. |

**Reason to return:** total a real day or a long list once, then export both clock and decimal representations. Qualification: a duration day can be defined as 24 hours, but a named-zone calendar day need not be; state which mode is active. Use user-entered break and overtime parameters without inventing employment rules.

### timestamp-date-converter

**Timestamp / Date Converter**

**Current:** seconds/milliseconds with explicit UTC offsets. **Demand:** M09 **time-zone converter 1.83M**, M11 **date calculator 450K**, M12 **90 days from today 201K**, then M18 **epoch converter 8.1K**. These justify broader named-zone and calendar tasks rather than only adding CSV. [Timeanddate's zone converter](https://www.timeanddate.com/worldclock/converter.html), [business-day tool](https://www.timeanddate.com/date/workdays.html), [Calculator.net's date calculator](https://www.calculator.net/date-calculator.html) and [EpochConverter](https://www.epochconverter.com/) supply the concrete precedents.

| Rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **IANA-zone conversion and multi-city comparison**, showing date rollover, DST and ambiguous/nonexistent local times | **Build.** M09 1.83M is the strongest measured adjacent task. Named locations should resolve to explicit zone identifiers; abbreviation guesses require confirmation. |
| 2 | **Date arithmetic and difference**: add/subtract days/months/years, inclusive/exclusive end, days-until/from and displayed calendar interpretation | **Build as a clearly named Date mode.** M11/M12/M13 directly support it. Do not hide this under a developer-only epoch input. |
| 3, broader date proxy | **Business days**, configurable weekends and user-entered holidays; later versioned regional calendars | **Build the custom-calendar version after date semantics.** Exact feature volume unavailable. A jurisdiction's holiday calendar requires its own source/freshness contract. |
| 4, epoch proxy | **Microsecond/nanosecond support with integer precision**, ISO 8601/RFC 3339 input, explicit unit override and format explanations | **Build.** EpochConverter already supports all four granularities. More digits alone must not be used as infallible unit detection. |
| 5, provisional | **Batch log/CSV timestamp conversion**, date parsing preview, row-level errors, time-zone columns and Excel/Unix format modes | **Build after the precision kernel.** Distinct practical workflow; reject ambiguous local dates instead of guessing from locale. |
| 6, provisional | **Meeting overlap and calendar export**, or developer formats such as .NET ticks and database IDs | **Qualify separately.** Meeting comparison can follow rank 1; do not bundle every epoch-origin format or ID decoder into the first pass. |

**Reason to return:** diagnose a timestamp, compare real local times and calculate a deadline in one workspace. Qualification: record zone database/browser support, preserve submillisecond data rather than round through JavaScript Date, define month-end handling, and distinguish Unix time from leap-second-aware time scales. All dates and logs remain local unless a deliberate share action says otherwise.

### age-calculator

**Age Calculator**

**Current:** calendar age, elapsed periods and next birthday. **Demand:** M08 **1.22M** supports the existing task; **none of the added features has an independently measured popularity rank**. [Calculator.net's age tool](https://www.calculator.net/age-calculator.html) highlights cultural/calendar conventions and month-end ambiguity; [Timeanddate's special-age calculator](https://www.timeanddate.com/date/birthday.html) provides milestone-date precedent. Do not count a “next birthday” label as a new feature when it already exists.

| Provisional rank | Candidate | Recommendation and why |
| --- | --- | --- |
| 1 | **Milestone date planner**, selected age in years/months or a number of days; local calendar-file export | **Build.** Meaningfully extends existing next-birthday output. Keep calendar-age milestones separate from elapsed-second anniversaries. F/P. |
| 2 | **Age gap / multiple people on one reference date**, local labels, comparison and sortable table | **Build after a small privacy-preserving table design.** A concrete multi-input use case; no online account or birthdate telemetry. U. |
| 3 | **Date-of-birth range from a stated age**, rather than pretending an age uniquely determines a birthday | **Retain as a bounded inverse mode.** Show the possible date interval and inclusivity rules. U. |
| 4 | **Age on a series of dates / age timeline**, useful for forms and event planning | **Build only if not already covered by existing as-of input.** The addition is a multi-date comparison, not basic age-at-date functionality. U. |
| 5 | **Alternative cultural age-counting systems or jurisdictional eligibility checks** | **Defer.** Each requires named conventions or changing legal rules. Do not infer legal eligibility from generic elapsed age. |

**Reason to return:** plan and export future milestones or compare a small local roster without exposing birthdates. Qualification: preserve the current February-29/month-end convention, show it, and avoid asserting that one convention determines legal age everywhere.

### Cross-tool implementation boundaries and differentiated workflows

The research supports complete jobs rather than automatically making every converter a spreadsheet. A shared batch component is an enabling capability, not proof of demand for 18 different CSV features.

| Shared capability | Owners and consumers | Why it matters |
| --- | --- | --- |
| Exact decimal/rational and mixed-measure parser | Calculator foundation; Length, Weight, Volume, Angle, Percentage | Scientific approximation and exact fractions must be explicit; do not independently implement conflicting fraction semantics. |
| Dimension-aware geometry | Area and Volume; consume Length input | A dimension-to-capacity/area workflow directly matches measured tasks. Separate volume/area from existing known-value conversion. |
| Recipe session | Volume owns ingredient/recipe rows; Weight supplies mass; Temperature supplies oven settings | This is a concrete cross-tool reason to return. Curated ingredient data and approximate oven settings need different accuracy labels from exact unit conversions. |
| Power/energy model | Power owns electrical/shaft quantities; Energy owns consumption/cost; Fuel owns transport consumption | Prevent duplicated formulas, ambiguous W/Wh/Ah and inconsistent tariff handling. |
| Date/time kernel | Timestamp owns zones/calendar semantics; Time Arithmetic owns durations/work-hours; Age owns birthday conventions | Enables time cards, dates and milestones without silently mixing elapsed time, wall-clock time and calendar age. |
| Local table/export | Shared shell with per-tool schemas, bounds and provenance | Preserve row errors and original values; do not silently discard malformed rows. No automatic private data in URLs. |

**The strongest new-task signals in this group** are graphing, named-zone conversion, scientific/ratio calculation, area/volume calculation, fractions, date arithmetic, tip splitting, pace and work-hours. They should be visible in the roadmap. **Historical currency, recipe conversion, energy/electrical calculation and reference-aware pressure** are useful differentiated hypotheses, with their weaker quantitative evidence stated honestly. A large category volume must not be used to manufacture precise priority among those unmeasured features.

For future refinement, obtain actual site query/impression data and a consistent keyword export for the unmeasured candidates. Compare the same country, reporting period and intent. Use that to update provisional orders, not to delay well-evidenced tasks or erase them from the roadmap. This report intentionally contains no fabricated keyword difficulty, conversion rate, revenue projection or claim that a rare feature is inherently popular.

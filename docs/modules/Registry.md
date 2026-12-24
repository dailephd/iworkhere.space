# Module: Registry

## v0.5.0 utility contracts

`src/module/tool/registry.ts` owns the tool identities (35 in v0.7.0;
30 in v0.6.1), display names,
categories and metadata. Since v0.6.1 M3 it holds no component registrations: the
implementations are bound to these ids by `componentRegistry.client.tsx`. The nine v0.5.0 additions occupy
seven Developer entries and two Text entries. Text / HTML Converter expands an
existing entry. The slug in each row resolves through `/tool/[slug]`.

v0.6.0 B1 appends Timestamp / Date Converter · `timestamp-date-converter`
(category `time`, SEO title "Unix Timestamp and Date Converter",
`client-only` + `offline`, `statePolicy: { persist: "none", shareableQuery:
false }`, `adsEligible: false`) after the 27 v0.5.0 entries, whose order is
unchanged. Its tags use the registry's lowercase hyphenated form (`utc`,
`time-zone`). Processing is owned by `timestampDateConverter.ts` and
`calendarDate.ts`; see [TimestampDateConverter](TimestampDateConverter.md).

v0.6.0 B2 appends Age Calculator (`age-calculator`) after Timestamp / Date
Converter: category `time`, SEO title "Age Calculator by Birth Date", tags
`age`, `birthday`, `birth-date`, `calendar`, `years`, `months`, `days`,
`weeks`, `client-only` + `offline`, `statePolicy: { persist: "none",
shareableQuery: false }`, `adsEligible: false`. Processing is owned by
`ageCalculator.ts` and the unchanged `calendarDate.ts`; see
[AgeCalculator](AgeCalculator.md).

v0.6.0 B3 appends Percentage Calculator (`percentage-calculator`) after Age
Calculator: category `math`, SEO title "Percentage Calculator", description
"Calculate percentages, percentage change, increases, decreases and percentage
differences.", tags `percentage`, `percent`, `discount`, `increase`,
`decrease`, `change`, `difference`, `ratio`, `client-only` + `offline`,
`statePolicy: { persist: "none", shareableQuery: false }`, `adsEligible:
false`. Processing, including the private exact rational arithmetic, is owned by
`percentageCalculator.ts`; see [PercentageCalculator](PercentageCalculator.md).
No earlier registration moves.

v0.7.0 B1 appends Temperature Converter (`temperature-converter`) after
Percentage Calculator: category `converter`, SEO title "Temperature
Converter", description "Convert temperatures between Celsius, Fahrenheit and
Kelvin.", tags `temperature`, `celsius`, `fahrenheit`, `kelvin`, `weather`,
`unit-conversion`, `client-only` + `offline`,
`statePolicy: { persist: "none", shareableQuery: false }`, `adsEligible:
false`. Processing is owned by `temperatureConverter.ts` and the converter
family's `converterArithmetic.ts`; see
[TemperatureConverter](TemperatureConverter.md). No earlier registration moves.

v0.7.0 B2 appends Volume Converter (`volume-converter`) and then Area
Converter (`area-converter`), both category `converter`, `client-only` +
`offline`, `statePolicy: { persist: "none", shareableQuery: false }` and
`adsEligible: false`. Volume: description "Convert metric, US liquid and
Imperial volume units.", tags `volume`, `liter`, `litre`, `milliliter`,
`gallon`, `fluid-ounce`, `unit-conversion`; see
[VolumeConverter](VolumeConverter.md). Area: description "Convert metric and
customary area measurements.", SEO description "Convert square metres, square
feet, hectares, international acres and other supported area units locally in
your browser.", tags `area`, `square-meter`, `square-foot`, `hectare`, `acre`,
`unit-conversion`; see [AreaConverter](AreaConverter.md). No earlier
registration moves.

v0.7.0 B3 appends Speed Converter (`speed-converter`), category `converter`,
`client-only` + `offline`, `statePolicy: { persist: "none", shareableQuery:
false }` and `adsEligible: false`: description "Convert speed between metric,
customary and nautical units.", SEO title "Speed Converter", SEO description
"Convert metres per second, kilometres per hour, miles per hour, feet per second
and knots locally in your browser.", tags `speed`, `velocity`, `mph`, `km-h`,
`knot`, `unit-conversion`; see [SpeedConverter](SpeedConverter.md). The
registry now holds 34 tools, six of them converters. No earlier registration
moves.

v0.7.0 B4 appends Data Storage Converter (`data-storage-converter`), category
`converter`, `client-only` + `offline`, `statePolicy: { persist: "none",
shareableQuery: false }` and `adsEligible: false`: description "Convert bits,
bytes, and decimal or binary data storage units.", SEO title "Data Storage
Converter", SEO description "Convert bits, bytes, kilobytes, gigabytes and
binary storage units locally in your browser with exact arithmetic.", tags
`data-storage`, `bits`, `bytes`, `kilobyte`, `gigabyte`, `binary-prefix`,
`unit-conversion`; see [DataStorageConverter](DataStorageConverter.md). The
registry now holds 35 tools, seven of them converters, which completes the
v0.7.0 catalog. No earlier registration moves.

| Tool and slug | Processing owner | Contract |
|---|---|---|
| Password Generator · `password-generator` | `passwordGenerator.ts`, `PasswordGeneratorTool.tsx` | Browser `crypto.getRandomValues` and rejection sampling. Length 8–128, default 20. Lowercase, uppercase, digits and symbols are selectable. Output starts masked. Secure-random failure produces an error. |
| UUID Generator · `uuid-generator` | `uuidGenerator.ts` | Native secure-context `crypto.randomUUID`. Generates 1–100 canonical hyphenated UUID v4 identifiers, default one. |
| Base64 Encoder / Decoder · `base64-encoder-decoder` | `base64Codec.ts` | Standard padded and URL-safe unpadded alphabets, with strict canonical validation including unused bits. UTF-8 encoding rejects unpaired surrogates. Decoding rejects invalid UTF-8 and preserves a leading BOM. Raw input and decoded text are bounded by 1,048,576 UTF-8 bytes. The encoded input/output bound is 1,398,104 characters. |
| URL Encoder / Decoder · `url-encoder-decoder` | `urlCodec.ts` | Component and Whole URI percent transforms use the respective browser URI functions. Decoding leaves literal plus signs as plus signs and rejects malformed escapes or invalid percent-encoded UTF-8. Encoding rejects invalid Unicode. Input limit 1,048,576 and output limit 3,145,728 UTF-16 units. The result is text and processing never navigates. |
| JWT Decoder · `jwt-decoder` | `jwtDecode.ts`, `jsonFormat.ts` | Handles compact three-segment tokens, including an empty signature segment. Rejects five-segment encrypted tokens. Maximum 65,536 UTF-16 units per token and 32,768 decoded bytes each for header and payload. Displays token-preserving JSON formatting. Signature, issuer, expiry and claim verification are outside this decoder's contract. |
| Regex Tester · `regex-tester` | `regexEngine.ts`, `regex.worker.ts`, `regexRunner.client.ts` | JavaScript regular expressions with flags `g`, `i`, `m`, `s`, `u`. Pattern limit 512 and test text limit 32,768 UTF-16 units. Up to 100 matches, 20 capture groups per match and 65,536 units of measured result data. A zero-width global match advances by one UTF-16 unit or by a Unicode code point with `u`. Offsets are UTF-16 indices. A two-second watchdog terminates the dedicated worker. Cancellation and identity checks discard stale responses. |
| Hash Generator · `hash-generator` | `hashText.ts`, `HashGeneratorTool.tsx` | Browser Web Crypto SHA-256, SHA-384 and SHA-512 over up to 1 MiB of UTF-8 text. Output is lowercase hexadecimal. Async generation checks suppress stale results. The tool provides general-purpose text digests only. Password storage is outside its contract. |
| Text Diff · `text-diff` | `textDiff.ts`, `TextDiffTool.tsx` | Deterministic line-based longest common subsequence with a delete-first tie break. Normalizes CRLF and CR to LF. Up to 128 KiB UTF-8 and 600 lines per side. The 361,201-cell guard is defensive because the line limits imply a maximum of `(600 + 1)²` cells. Accessible row markers identify additions, removals and unchanged lines. |
| Markdown / HTML Converter · `markdown-to-html` | `markdownHtml.ts`, `htmlMarkdown.ts`, `markdown.worker.ts` | Converts both ways using CommonMark-oriented processing. See the pipeline and safeguards below. |
| Text / HTML Converter · `html-text-extractor` | `extractHtmlText.ts`, `textToHtml.ts`, `textHtml.worker.ts` | Converts HTML structure to text and plain text to escaped HTML. See [processing and file handling](ExtractHtmlText.md#v050-text--html-processing). |

### Markdown / HTML processing

Markdown → HTML uses micromark 4.0.3 with CommonMark behavior, raw HTML and
dangerous protocols disabled, and no GFM extensions. HTML → Markdown parses
to a tree with hast-util-from-html 2.1.0 (parse5 8.1.1), filters structures and destinations,
then converts the safe tree with hast-util-to-mdast 10.1.2 and serializes it
with mdast-util-to-markdown 2.1.2. The reverse path inspects at most 32,768
nodes and 256 levels. It removes active, embedded and hidden content, filters
unsafe and protocol-relative URLs and preserves readable text or image alt
text when dropping an invalid destination. Unsupported formatting or structure
can be lost. Both directions show source only, with up to 128 KiB of UTF-8
input and 1,048,576 UTF-16 output units. The worker has a three-second watchdog.

The parser dependencies sit behind the dedicated worker imports. Turbopack
uses the package-specific browser alias in `next.config.ts` to select the
DOM-independent `decode-named-character-reference/index.js`. The accepted
production graph excluded parser assets from initial Home and Discover loads.
See [third-party notices](../../THIRD_PARTY_NOTICES.md) and the internal
[worker protocols](../SCHEMA.md#browser-local-worker-messages).

**Kind:** Module
**Scope:** Multi-file logical unit (2 source files)
**Group:** src/module

<!-- section-id: representative-file -->
v0.8.0 appends five converters in this order, after Data Storage Converter:
Pressure (`pressure-converter`), Energy (`energy-converter`), Power
(`power-converter`), Fuel Economy (`fuel-economy-converter`) and Angle
(`angle-converter`). Each is category `converter`, `client-only` + `offline`,
`statePolicy: { persist: "none", shareableQuery: false }`, `adsEligible: false`,
with a literal lazy binding:

| Tool | Description | Tags (besides `unit-conversion`) | Specification |
|---|---|---|---|
| Pressure | Convert between metric and customary pressure units. | `pressure`, `pascal`, `psi`, `bar`, `atmosphere`, `torr` | [PressureConverter](PressureConverter.md) |
| Energy | Convert between joules, watt-hours, calories and British thermal units. | `energy`, `joule`, `kwh`, `calorie`, `btu` | [EnergyConverter](EnergyConverter.md) |
| Power | Convert between watts, kilowatts, megawatts and distinct horsepower units. | `power`, `watt`, `kilowatt`, `megawatt`, `horsepower` | [PowerConverter](PowerConverter.md) |
| Fuel Economy | Convert vehicle fuel efficiency and consumption between US, Imperial and metric units. | `fuel-economy`, `fuel-consumption`, `mpg`, `imperial-gallon`, `km-l`, `l-100km` | [FuelEconomyConverter](FuelEconomyConverter.md) |
| Angle | Convert between degrees, radians, gradians, turns and angular subdivisions. | `angle`, `degree`, `radian`, `gradian`, `arcminute`, `arcsecond` | [AngleConverter](AngleConverter.md) |

The registry now holds 40 tools, twelve of them converters. No earlier
registration moves.

## Representative File

`src/module/tool/registry.ts`

This is the primary anchor file for the logical unit. It is the canonical reference for retrieval and context-pack consumers.

<!-- section-id: contract -->
## Contract (added 2026-08-07 reconciliation)

The single source of truth for tool data — `tool_definition_list`, an array
of `ToolDefinition` (`src/module/tool/type.ts`). Batch 5 registers ten
tools: `slugify`, `calculator`, `length-converter`, `html-text-extractor`,
`weight-converter`, `time-arithmetic`, `image-resizer`, `image-compressor`, `image-converter`, `heic-converter`.
There are four image tools. The dedicated HEIC worker contract and separate release-license gate are specified in `HeicConverter.md`.

The preceding ten-tool count records the historical image Batch 5 baseline.
The historical v0.3.0 document release added `merge-pdf`, `split-pdf`,
`images-to-pdf`, `pdf-to-image` and `compress-pdf`, all in `document`, bringing
the registry to 15 tools and six populated categories. The v0.4.0 release
added `json-formatter` in the canonical `developer` category, `word-character-
counter` in `text` and `qr-code-generator` in `everyday`, for 18 tools and
seven populated categories; the registry remains the authority on population
while `category.ts` owns category definitions. Each has explicit
component, SEO metadata, client-only/offline capability, no persistent state
and no shareable query. These statements describe historical release-day
membership; the current v0.4.1 category migration is recorded below.

```typescript
function getToolBySlug(slug: string): ToolDefinition | undefined
function getToolByCategory(category: string): ToolDefinition[]
```

- `ToolDefinition` fields (see `docs/SCHEMA.md` §2 for the corrected table):
  `id`, `slug`, `name`, `description`, `category`, `seo`, `capability`
  (singular), optional `tag`, optional `popularity`, optional `adsEligible` and
  optional `statePolicy`.
- Each metadata entry is explicit. The client binding in
  `componentRegistry.client.tsx` names each tool ID and its lazy import.
- `getToolByCategory`/`getToolBySlug` are used directly by route handlers
  (`app/tool/[slug]/page.tsx`, `app/category/[category]/page.tsx`); broader
  queries (tags, popularity, SEO listing) go through `metadata.ts`
  (`docs/modules/Metadata.md`), which wraps this module and must not duplicate
  its data.

<!-- section-id: member-files -->
## Member Files

- `src/module/tool/registry.test.ts` [test-companion]
- `src/module/tool/registry.ts` [implementation] *(representative)*

<!-- section-id: inferred-role -->
## Inferred Role

- Logical unit spanning 2 source files (module).
- Representative file: src/module/tool/registry.ts
- Merge signals: shared-name-prefix
- file-role: utility
- default-classification: utility
- Derived from multi-file merged unit "Registry" (2 member files).

<!-- section-id: merge-context -->
## Merge Context

This logical unit was identified by the following merge signals:

- shared-name-prefix

<!-- section-id: notes -->
## Notes

This document was generated from the Milestone 12 merged-unit ingestion pass.
It describes a logical unit that may span multiple source files. File-level detail is preserved in the member list above.
Manual review and updates are encouraged to add implementation details.

## v0.4.1 released category migration — 2026-10-11

The v0.4 assignment above remains a historical record. The new migration uses
converter for Length/Weight and developer for QR Code Generator. Eighteen tools,
seven populated categories and all existing tool URLs remain. Internal everyday
source directories are retained; directory names do not define public identity.

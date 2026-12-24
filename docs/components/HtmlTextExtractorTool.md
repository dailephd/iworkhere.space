# Component: HtmlTextExtractorTool

The registered Text / HTML Converter retains the canonical
`/tool/html-text-extractor` route. HTML → Text accepts local `.html` or `.htm`
files. Text → HTML accepts `.txt`. Imports are limited to 128 KiB, decoded as
strict UTF-8 and preserve a leading BOM. Conversion and file reads discard
stale results when their inputs change. The component offers exact UTF-8
downloads of the displayed result using a local Blob, then revokes its URL.
Files and results stay in the browser. See the
[processing contract](../modules/ExtractHtmlText.md#v050-text--html-processing).

**Kind:** Component

<!-- section-id: representative-file -->
## Representative File

`src/module/tool/text/HtmlTextExtractorTool.tsx`

This is the primary anchor file for the logical unit. It is the canonical reference for retrieval and context-pack consumers.

<!-- section-id: member-files -->
## Member Files

- `src/module/tool/text/HtmlTextExtractorTool.tsx` [implementation]

<!-- section-id: inferred-role -->
## Inferred Role

- Representative file: src/module/tool/text/HtmlTextExtractorTool.tsx
- file-role: component
- extension: .tsx
- filename: PascalCase (HtmlTextExtractorTool)
- Derived from single-file merged unit "HtmlTextExtractorTool".
- Merge signals: single-file-unit

<!-- section-id: notes -->
## Notes

This document was generated from the Milestone 12 merged-unit ingestion pass.
It describes a logical unit that may span multiple source files. File-level detail is preserved in the member list above.
Manual review and updates are encouraged to add implementation details.

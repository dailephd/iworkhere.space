# Module: ExtractHtmlText

## v0.5.0 Text / HTML processing

`extractHtmlText.ts` parses HTML structurally with hast-util-from-html 2.1.0 (parse5 8.1.1).
It can preserve line breaks, collapse whitespace, and optionally extract the
title and description metadata, permitted hyperlink destinations or image
alternative text. It excludes hidden nodes and active or embedded content.
The default preserves line breaks and collapses whitespace, with the three
optional additions disabled. CSS visibility and browser-rendered formatting
are outside the structural extraction contract.

`textToHtml.ts` escapes plain text and generates paragraphs or line breaks.
Optional HTTP/HTTPS linkification accepts only eligible destinations. Optional
full-document output adds a fixed HTML document wrapper. Paragraph mode is on
by default. Linkification and the wrapper are off by default. Results appear
as source text.

`textHtml.worker.ts` owns both processors. Input is limited to 128 KiB of UTF-8,
output to 1,048,576 UTF-16 units, and HTML trees to 32,768 nodes and 256 levels.
The client runner terminates the worker on completion, cancellation or the
three-second watchdog. [Component documentation](../components/HtmlTextExtractorTool.md)
covers import and download behavior.

**Kind:** Module
**Scope:** Multi-file logical unit (2 source files)
**Group:** src/module

<!-- section-id: representative-file -->
## Representative File

`src/module/tool/text/extractHtmlText.ts`

This is the primary anchor file for the logical unit. It is the canonical reference for retrieval and context-pack consumers.

<!-- section-id: member-files -->
## Member Files

- `src/module/tool/text/extractHtmlText.test.ts` [test-companion]
- `src/module/tool/text/extractHtmlText.ts` [implementation] *(representative)*

<!-- section-id: inferred-role -->
## Inferred Role

- Logical unit spanning 2 source files (module).
- Representative file: src/module/tool/text/extractHtmlText.ts
- Merge signals: shared-name-prefix
- file-role: utility
- default-classification: utility
- Derived from multi-file merged unit "ExtractHtmlText" (2 member files).

<!-- section-id: merge-context -->
## Merge Context

This logical unit was identified by the following merge signals:

- shared-name-prefix

<!-- section-id: notes -->
## Notes

This document was generated from the Milestone 12 merged-unit ingestion pass.
It describes a logical unit that may span multiple source files. File-level detail is preserved in the member list above.
Manual review and updates are encouraged to add implementation details.

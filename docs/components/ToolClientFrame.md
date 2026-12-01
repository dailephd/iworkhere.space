# Component: ToolClientFrame

The frame reads route query parameters, fills missing defaults from the
server-supplied `defaultQuery` and passes `query` and `setQuery` to the tool.
The callback replaces the route query when invoked. The frame does not gate
the callback on `shareableQuery` or implement `persist`. Private tools own
their input and output state and skip URL writes and persistence for content.

**Kind:** Component

<!-- section-id: representative-file -->
## Representative File

`src/component/tool/ToolClientFrame.tsx`

This is the primary anchor file for the logical unit. It is the canonical reference for retrieval and context-pack consumers.

<!-- section-id: member-files -->
## Member Files

- `src/component/tool/ToolClientFrame.tsx` [implementation]

<!-- section-id: inferred-role -->
## Inferred Role

- Representative file: src/component/tool/ToolClientFrame.tsx
- file-role: component
- extension: .tsx
- filename: PascalCase (ToolClientFrame)
- path-segment: components
- Derived from single-file merged unit "ToolClientFrame".
- Merge signals: single-file-unit

<!-- section-id: notes -->
## Notes

This document was generated from the Milestone 12 merged-unit ingestion pass.
It describes a logical unit that may span multiple source files. File-level detail is preserved in the member list above.
Manual review and updates are encouraged to add implementation details.

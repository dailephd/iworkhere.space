# Unknown: Layout

**Kind:** Unknown

<!-- section-id: representative-file -->
## Representative File

`src/app/layout.tsx`

This is the primary anchor file for the logical unit. It is the canonical reference for retrieval and context-pack consumers.

<!-- section-id: member-files -->
## Member Files

- `src/app/layout.tsx` [implementation]

<!-- section-id: inferred-role -->
## Inferred Role

- Representative file: src/app/layout.tsx
- file-role: unknown
- default-classification: unknown
- Derived from single-file merged unit "Layout".
- Merge signals: single-file-unit

<!-- section-id: notes -->
## Notes

This document was generated from the Milestone 12 merged-unit ingestion pass.
It describes a logical unit that may span multiple source files. File-level detail is preserved in the member list above.
Manual review and updates are encouraged to add implementation details.

### Current scroll contract

`AppShell` owns a natural-flow page with a single `main#main-content`; the browser document owns vertical scrolling. Advertising/footer content follows the full workspace. The retired `.MainScroll` stylesheet is not used. See `docs/DESIGN.md`.

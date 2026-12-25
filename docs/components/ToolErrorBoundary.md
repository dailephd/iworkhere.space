# Component: ToolErrorBoundary

**Kind:** Component

<!-- section-id: representative-file -->
## Representative File

`src/component/tool/ToolErrorBoundary.tsx`

This is the primary anchor file for the logical unit. It is the canonical reference for retrieval and context-pack consumers.

<!-- section-id: member-files -->
## Member Files

- `src/component/tool/ToolErrorBoundary.tsx` [implementation]

<!-- section-id: inferred-role -->
## Inferred Role

- Representative file: src/component/tool/ToolErrorBoundary.tsx
- file-role: component
- extension: .tsx
- filename: PascalCase (ToolErrorBoundary)
- path-segment: components
- Derived from single-file merged unit "ToolErrorBoundary".
- Merge signals: single-file-unit

<!-- section-id: notes -->
## Notes

This document was generated from the Milestone 12 merged-unit ingestion pass.
It describes a logical unit that may span multiple source files. File-level detail is preserved in the member list above.
Manual review and updates are encouraged to add implementation details.


## Diagnostic hotfix

componentDidCatch supplies React componentStack, boundary, tool and tool-render-error category to canonical diagnostic capture. Independent metric projection and public fallback UI are unchanged.

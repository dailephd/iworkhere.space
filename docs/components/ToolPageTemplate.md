# Component: ToolPageTemplate

**Kind:** Component

<!-- section-id: representative-file -->
## Representative File

`src/component/tool/ToolPageTemplate.tsx`

This is the primary anchor file for the logical unit. It is the canonical reference for retrieval and context-pack consumers.

<!-- section-id: member-files -->
## Member Files

- `src/component/tool/ToolPageTemplate.tsx` [implementation]

<!-- section-id: inferred-role -->
## Inferred Role

- Representative file: src/component/tool/ToolPageTemplate.tsx
- file-role: component
- extension: .tsx
- filename: PascalCase (ToolPageTemplate)
- path-segment: components
- Derived from single-file merged unit "ToolPageTemplate".
- Merge signals: single-file-unit

<!-- section-id: notes -->
## Notes

This document was generated from the Milestone 12 merged-unit ingestion pass.
It describes a logical unit that may span multiple source files. File-level detail is preserved in the member list above.
Manual review and updates are encouraged to add implementation details.

## Delivery 2 server presentation contract

The shared server template renders compact truthful breadcrumbs before the title and optional guide sections after the interactive workspace. Its route supplies display-ready breadcrumb items, guide data, and resolved related tool definitions. Ancestor links use canonical public paths. Guides render in server HTML for every tool that has guide data; tools without guide data receive breadcrumbs only. No structured-data family is introduced.

### Related-tools heading

The related-tools heading is derived from the actual related tools, never from the source tool's own category. When the resolved related set is non-empty and every related tool has the same category, the heading is `Related <that category> tools` (for example the JSON Formatter, a `developer` tool, shows `Related text tools` above its two text-tool links). When the related tools span more than one category, or the set is empty, the heading is the neutral `Related tools`. The template adds no category-label registry and no per-guide heading string.

## v0.4.3 optional worked example

`ToolPageTemplate` accepts one optional `example?: ValueExample` (type from `src/module/tool/valueExamples.ts`). The tool route resolves it with `getValueExample(tool.id)`; the template never looks it up and the route never lists tool ids. When supplied, the template renders `ToolExamplePanel` after the working tool UI and before the guide, as a sibling of the guide section and inside the existing `ToolErrorBoundary` and `AdSenseEligiblePage`. When absent, the output is identical to the previous structure, with no placeholder. The panel adds no H1, boundary, advertising slot or telemetry. See [ToolExamplePanel](ToolExamplePanel.md).

## v0.4.4 Batch 5 task-guide links

`ToolPageTemplate` accepts an optional display-ready `taskGuideLink?: TaskGuideLink[]` (a type-only import from `src/component/content/TaskGuidePage.tsx`; the component never imports `taskGuide.ts`). When the list is not empty it renders a separately labelled section "Use this tool in a workflow" (`data-task-guide-link`) after the tool guide, inside the same `AdSenseEligiblePage` and `ToolErrorBoundary`, so a failing tool still replaces the whole page with the ad-free fallback and advertising eligibility is unchanged. `src/app/tool/[slug]/page.tsx` builds the list from `getTaskGuideForTool(tool.id)` with `/guide/<slug>` addresses. Nine tools receive links; the other nine receive none.

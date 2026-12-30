"use client";

import { ToolSurface } from "@/component/tool/ToolSurface";
import type { MultipageInventory, TiffCreationSource } from "./imageMultipage";

export const tiffThumbnailGroup = 12;

interface PagePreviewButtonProp {
    number: number;
    id: string;
    previewId: string;
    thumbnail?: string;
    onPreview(id: string): void;
}

function PagePreviewButton({ number, id, previewId, thumbnail, onPreview }: PagePreviewButtonProp) {
    return <button type="button" className="tool-action-secondary flex w-full flex-col gap-1 aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-accent"
        aria-pressed={previewId === id} aria-label={`Preview page ${number}`} onClick={() => onPreview(id)}>
        <span className="flex h-16 w-full items-center justify-center">
            {thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbnail} alt="" className="h-full w-full object-contain" />
            ) : <span aria-hidden="true">{number}</span>}
        </span>
        <span>Page {number}</span>
    </button>;
}

interface CreationPageSelectorProp {
    pages: readonly TiffCreationSource[];
    previewId: string;
    thumbnails: Readonly<Record<string, string>>;
    group: number;
    onGroup(group: number): void;
    onPreview(id: string): void;
    onMove(id: string, direction: -1 | 1): void;
    onRemove(id: string): void;
}

export function ImageCreationPageSelector({ pages, previewId, thumbnails, group,
    onGroup, onPreview, onMove, onRemove }: CreationPageSelectorProp) {
    const first = group * tiffThumbnailGroup;
    const visible = pages.slice(first, first + tiffThumbnailGroup);
    return <ToolSurface kind="work" title="Page order" className="min-w-0">
        <ol aria-label="TIFF creation page order" start={first + 1}
            className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] gap-2">
            {visible.map((page, index) => {
                const number = first + index + 1;
                return <li key={page.id} className="min-w-0 space-y-2 rounded-lg border border-panel-border p-2">
                    <PagePreviewButton number={number} id={page.id} previewId={previewId} thumbnail={thumbnails[page.id]} onPreview={onPreview} />
                    <p className="break-all text-sm">{page.file.name}</p>
                    <p className="text-xs text-text-muted">{page.display.width} × {page.display.height} px</p>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className="tool-action-secondary" disabled={number === 1}
                            aria-label={`Move page ${number} up`} onClick={() => onMove(page.id, -1)}>Up</button>
                        <button type="button" className="tool-action-secondary" disabled={number === pages.length}
                            aria-label={`Move page ${number} down`} onClick={() => onMove(page.id, 1)}>Down</button>
                        <button type="button" className="tool-action-secondary"
                            aria-label={`Remove page ${number}`} onClick={() => onRemove(page.id)}>Remove</button>
                    </div>
                </li>;
            })}
        </ol>
        {pages.length > tiffThumbnailGroup && <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="tool-action-secondary" disabled={group === 0} onClick={() => onGroup(group - 1)}>Previous pages</button>
            <p className="text-sm text-text-muted">Pages {first + 1}–{first + visible.length} of {pages.length}</p>
            <button type="button" className="tool-action-secondary" disabled={first + visible.length === pages.length}
                onClick={() => onGroup(group + 1)}>Next pages</button>
        </div>}
    </ToolSurface>;
}

interface ImagePageSelectorProp {
    inventory: MultipageInventory;
    previewId: string;
    selected: readonly string[];
    thumbnails: Readonly<Record<string, string>>;
    group: number;
    disabled: boolean;
    onGroup(group: number): void;
    onPreview(id: string): void;
    onToggle(id: string): void;
    onSelectAll(): void;
    onClear(): void;
    onMove(id: string, direction: -1 | 1): void;
}

export function ImagePageSelector({ inventory, previewId, selected, thumbnails, group, disabled,
    onGroup, onPreview, onToggle, onSelectAll, onClear, onMove }: ImagePageSelectorProp) {
    const first = group * tiffThumbnailGroup;
    const visible = inventory.pages.slice(first, first + tiffThumbnailGroup);
    return <ToolSurface kind="work" title="TIFF pages" className="min-w-0">
        <div className="flex flex-wrap gap-2">
            <button type="button" className="tool-action-secondary" disabled={disabled} onClick={onSelectAll}>Select all</button>
            <button type="button" className="tool-action-secondary" disabled={disabled || !selected.length} onClick={onClear}>Clear selection</button>
        </div>
        <fieldset className="space-y-3" disabled={disabled}>
            <legend className="font-medium">Preview and select pages</legend>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-2">
                {visible.map(page => {
                    const number = page.ordinal + 1;
                    const thumbnail = thumbnails[page.id];
                    return <li key={page.id} className="min-w-0 space-y-2 rounded-lg border border-panel-border p-2">
                        <PagePreviewButton number={number} id={page.id} previewId={previewId} thumbnail={thumbnail} onPreview={onPreview} />
                        <p className="text-xs text-text-muted">{page.display.width} × {page.display.height} px</p>
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={selected.includes(page.id)} onChange={() => onToggle(page.id)}
                                aria-label={`Select page ${number}`} /> Include
                        </label>
                    </li>;
                })}
            </ul>
            {inventory.pageCount > tiffThumbnailGroup && <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="tool-action-secondary" disabled={!group} onClick={() => onGroup(group - 1)}>Previous pages</button>
                <p className="text-sm text-text-muted">Pages {first + 1}–{first + visible.length} of {inventory.pageCount}</p>
                <button type="button" className="tool-action-secondary" disabled={first + visible.length === inventory.pageCount}
                    onClick={() => onGroup(group + 1)}>Next pages</button>
            </div>}
        </fieldset>
        <h3 className="font-medium">Export order</h3>
        {selected.length ? <ol aria-label="Export page order" className="space-y-2">
            {selected.map((id, index) => {
                const page = inventory.pages.find(page => page.id === id);
                if (!page) return null;
                const number = page.ordinal + 1;
                return <li key={id} className="flex flex-wrap items-center gap-2 rounded-lg border border-panel-border p-2">
                    <span>{index + 1}. Page {number}</span>
                    <button type="button" className="tool-action-secondary" disabled={disabled || index === 0}
                        aria-label={`Move page ${number} up`} onClick={() => onMove(id, -1)}>Move up</button>
                    <button type="button" className="tool-action-secondary" disabled={disabled || index === selected.length - 1}
                        aria-label={`Move page ${number} down`} onClick={() => onMove(id, 1)}>Move down</button>
                </li>;
            })}
        </ol> : <p className="text-sm text-text-muted">Choose pages to export.</p>}
    </ToolSurface>;
}

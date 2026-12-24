"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

interface EditorPoint { x: number; y: number }
interface BackgroundMaskEditorProps {
    preview: ImageData | null;
    width: number;
    height: number;
    radius: number;
    zoom: number;
    disabled: boolean;
    onStroke: (points: readonly EditorPoint[]) => void;
    mapPoint: (point: EditorPoint, rect: DOMRect) => EditorPoint | null;
}

export function BackgroundMaskEditor({ preview, width, height, radius, zoom, disabled, onStroke, mapPoint }: BackgroundMaskEditorProps) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const stroke = useRef<{ pointer: number; points: EditorPoint[] } | null>(null);
    const [cursor, setCursor] = useState<EditorPoint>({ x: 0.5, y: 0.5 });
    useEffect(() => {
        if (preview) canvas.current?.getContext("2d")?.putImageData(preview, 0, 0);
    }, [preview]);

    function cancelStroke(element: HTMLElement) {
        const pointer = stroke.current?.pointer;
        stroke.current = null;
        if (pointer !== undefined && element.hasPointerCapture(pointer)) element.releasePointerCapture(pointer);
    }

    function handleKey(event: KeyboardEvent<HTMLDivElement>) {
        if (event.key === "Escape") {
            cancelStroke(event.currentTarget);
            return;
        }
        if (disabled || !preview) return;
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onStroke([cursor]);
            return;
        }
        const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const direction = directions[event.key];
        if (!direction) return;
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        setCursor(current => ({
            x: Math.max(0.5, Math.min(width - 0.5, Math.floor(current.x) + 0.5 + direction[0] * step)),
            y: Math.max(0.5, Math.min(height - 0.5, Math.floor(current.y) + 0.5 + direction[1] * step)),
        }));
    }

    function sample(event: PointerEvent<HTMLDivElement>) {
        if (!canvas.current) return null;
        return mapPoint({ x: event.clientX, y: event.clientY }, canvas.current.getBoundingClientRect());
    }

    return <div className="space-y-2">
        <p className="text-sm text-text-muted">Use the arrow keys to move the brush, Shift for 10 pixels, and Enter or Space to apply it.</p>
        <div className="max-h-[60vh] overflow-auto">
            <div role="group" aria-label={`Mask canvas. Brush at pixel ${Math.floor(cursor.x) + 1}, ${Math.floor(cursor.y) + 1}`}
                aria-disabled={disabled} tabIndex={0} onKeyDown={handleKey}
                className="relative touch-none focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
                style={{ width: `${zoom * 100}%` }}
                onPointerDown={event => {
                    if (disabled || !event.isPrimary || event.button !== 0 || stroke.current) return;
                    const point = sample(event);
                    if (!point) return;
                    event.currentTarget.focus({ preventScroll: true });
                    event.currentTarget.setPointerCapture(event.pointerId);
                    stroke.current = { pointer: event.pointerId, points: [point] };
                    setCursor(point);
                }}
                onPointerMove={event => {
                    const active = stroke.current;
                    if (!active || active.pointer !== event.pointerId || disabled) return;
                    const point = sample(event);
                    if (point) {
                        active.points.push(point);
                        setCursor(point);
                    }
                }}
                onPointerUp={event => {
                    const active = stroke.current;
                    if (!active || active.pointer !== event.pointerId) return;
                    const point = sample(event);
                    if (point) active.points.push(point);
                    cancelStroke(event.currentTarget);
                    if (!disabled) onStroke(active.points);
                }}
                onPointerCancel={event => cancelStroke(event.currentTarget)}
                onLostPointerCapture={() => { stroke.current = null; }}>
                <canvas ref={canvas} aria-label="Mask preview" width={preview?.width ?? 1} height={preview?.height ?? 1} className="block h-auto w-full" />
                <span aria-hidden="true" className="pointer-events-none absolute rounded-full border-2 border-focus-ring ring-1 ring-text"
                    style={{ left: `${(cursor.x - radius) / width * 100}%`, top: `${(cursor.y - radius) / height * 100}%`,
                        width: `${2 * radius / width * 100}%`, height: `${2 * radius / height * 100}%` }} />
            </div>
        </div>
    </div>;
}

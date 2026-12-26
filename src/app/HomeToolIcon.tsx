import type { ReactElement, ReactNode } from "react"
import type { RegisteredToolId } from "@/module/tool/registry"

/*
 * Presentation-only line icons for the homepage catalog, keyed by the canonical tool slug.
 * No tool name, description or category lives here, and the registry carries no icon metadata.
 * The registered IDs require dedicated glyphs. Unknown identities use the generic tile.
 */
export const ICON_SHAPE = {
    "password-generator": <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
    "uuid-generator": <><path d="M9 3H5L3 5v4m12-6h4l2 2v4M3 15v4l2 2h4m12-6v4l-2 2h-4M7 9h4m2 0h4M7 15h3m4 0h3M10 12h4" /></>,
    "base64-encoder-decoder": <><path d="M3 5h13m-3-3 3 3-3 3M21 19H8m3-3-3 3 3 3" /><path d="M8 9H5v6h3v-3H5m10 0V9m0 3h4m0-3v6" /></>,
    "url-encoder-decoder": <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 8h18m-6 3-6 6" /><circle cx="9" cy="12" r="1" /><circle cx="15" cy="16" r="1" /></>,
    "jwt-decoder": <><path d="M4 4h16v12H4zM4 8h16M8 12h3m3 0h2M9 16l-2 5 5-2 5 2-2-5" /></>,
    "regex-tester": <><path d="M5 5v14m-2 0h4m14-14v14m-2 0h4M14 8v8m-3-6 6 4m0-4-6 4" /><circle cx="9" cy="15" r=".55" /></>,
    "hash-generator": <><path d="M10 3 7 21m10-18-3 18M4 9h16M3 15h16" /></>,
    "text-diff": <><path d="M3 6h8M3 12h6M3 18h8m4-12h6m-3-3v6m-3 9h6" /></>,
    "markdown-to-html": <><path d="M3 16V8l4 4 4-4v8m6-8v8m-3-3 3 3 3-3" /></>,
    "exif-viewer-remover": <><path d="M3 7h4l2-3h5l2 3h5v13H3z" /><circle cx="11" cy="13" r="3" /><path d="M17 10h1" /></>,
    "image-to-text": <><path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M8 9h8m-4 0v7" /></>,
    "background-remover": <><path strokeDasharray="2 2" d="M3 3h18v18H3z" /><path d="M6 17l4-5 3 3 2-2 3 4z" /><circle cx="15" cy="8" r="1.5" /></>,
    "currency-converter": <><path d="M3 7h17m-3-3 3 3-3 3M21 17H4m3-3-3 3 3 3M12 10v4" /><circle cx="12" cy="12" r="4" /></>,

    // stacked pages
    "merge-pdf": <><rect x="8" y="3" width="12" height="14" rx="2" /><path d="M16 21H7a3 3 0 0 1-3-3V8" /><path d="M12 8h4M12 12h4" /></>,
    // separated pages
    "split-pdf": <><rect x="3" y="4" width="7" height="16" rx="1.5" /><rect x="14" y="4" width="7" height="16" rx="1.5" /><path d="M6 9h1M17 9h1M6 13h1M17 13h1" /></>,
    // image inside a document
    "images-to-pdf": <><path d="M6 3h8l5 5v13H6z" /><path d="M14 3v5h5" /><circle cx="10" cy="13" r="1.2" /><path d="M8 19l4-4 3 3 2-2 2 3" /></>,
    // document yielding a picture
    "pdf-to-image": <><path d="M3 4h7l3 3v9H3z" /><path d="M10 4v3h3" /><path d="M14 18h6M17 15l3 3-3 3" /><rect x="15" y="4" width="6" height="8" rx="1" /></>,
    // inward compression arrows
    "compress-pdf": <><path d="M12 3v6M9 6.5l3 3 3-3" /><path d="M12 21v-6M9 17.5l3-3 3 3" /><path d="M4 12h16" /></>,
    // chain link
    "slugify": <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 10 18.7l1-1" /></>,
    // markup with text lines
    "html-text-extractor": <><path d="M8 5L3 10l5 5M16 5l5 5-5 5" /><path d="M7 19h10M9 22h6" /></>,
    // text lines with count marks
    "word-character-counter": <><path d="M3 6h18M3 11h11M3 16h18" /><path d="M17 9v4M20 9v4M16 20h5" /></>,
    // numeric keypad
    "calculator": <><rect x="5" y="3" width="14" height="18" rx="2" /><rect x="8" y="6" width="8" height="3" rx="0.5" /><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 17h.01M12 17h.01M15.5 17h.01" /></>,
    // percent sign
    "percentage-calculator": <><path d="M19 5L5 19" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></>,
    // ruler
    "length-converter": <><rect x="2" y="8" width="20" height="8" rx="1.5" /><path d="M6 8v3M10 8v4M14 8v3M18 8v4" /></>,
    // weighing scale
    "weight-converter": <><path d="M12 4v16M7 20h10M5 7h14" /><path d="M5 7l-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z" /></>,
    // thermometer
    "temperature-converter": <><path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z" /><path d="M12 9v8" /></>,
    // measuring jug: a vessel with a spout, handle and graduation marks
    "volume-converter": <><path d="M6 4h10l-1 16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z" /><path d="M16 7h1.5a2.5 2.5 0 0 1 0 5H15.6" /><path d="M8 9h3M8 12.5h4M8 16h3" /></>,
    "area-converter": <><rect x="5" y="5" width="14" height="14" rx="1" /><path d="M5 9h4M5 13h2M9 19v-4M13 19v-2" /><path d="M13 5l6 6M9 5l10 10" /></>,
    // speed gauge: a dial with tick marks and a needle
    "speed-converter": <><path d="M4 17a8 8 0 1 1 16 0" /><path d="M6.3 11.3l1.1.9M12 9v1.4M17.7 11.3l-1.1.9" /><path d="M12 17l4-5" /><path d="M8 20h8" /></>,
    // pressure gauge: a round dial with a short needle, mounted on a threaded connector stem
    "pressure-converter": <><circle cx="12" cy="10" r="7" /><path d="M8.5 10h1M12 6.5v1M15.5 10h-1" /><path d="M12 10l2.5-2.5" /><path d="M12 17v4M10 19h4" /></>,
    // lightning bolt: a single zigzag flash
    "energy-converter": <><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></>,
    // electrical plug: two prongs above a rounded plug body with its cable
    "power-converter": <><path d="M9 3v5M15 3v5" /><path d="M6 8h12v3a6 6 0 0 1-12 0z" /><path d="M12 17v4" /></>,
    // fuel pump: a pump body with its display window, a base, and a hose running to the nozzle
    "fuel-economy-converter": <><rect x="4" y="3" width="10" height="18" rx="1" /><path d="M7 7h4v4H7z" /><path d="M3 21h12" /><path d="M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3" /></>,
    // angle: two radial lines from a common vertex with the arc that measures the angle between them
    "angle-converter": <><path d="M4 20h16" /><path d="M4 20L16 7" /><path d="M12 20a8 8 0 0 0-2.6-5.9" /></>,
    // storage device: a drive case with two bays, each with a label slot and a status light
    "data-storage-converter": <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 12h16" /><path d="M8 8h5M8 16h5" /><circle cx="16.5" cy="8" r="0.8" /><circle cx="16.5" cy="16" r="0.8" /></>,
    // clock
    "time-arithmetic": <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
    // clock and calendar with exchange arrows
    "timestamp-date-converter": <><circle cx="7" cy="7" r="4.5" /><path d="M7 4.8V7l1.5 1" /><rect x="12.5" y="12.5" width="9" height="8.5" rx="1.5" /><path d="M12.5 15.5h9M15 11v2.5M19 11v2.5" /><path d="M14 4h5l-2-2M10 20H5l2 2" /></>,
    // calendar with a birthday candle
    "age-calculator": <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 9.5h18M8 3v4M16 3v4" /><path d="M12 12c.9.8.9 1.8 0 2.4-.9-.6-.9-1.6 0-2.4zM12 14.4V18M9 18h6" /></>,
    // resize handles
    "image-resizer": <><rect x="5" y="5" width="14" height="14" /><path d="M3 3h4v4H3zM17 3h4v4h-4zM3 17h4v4H3zM17 17h4v4h-4z" /></>,
    // image with compression arrows
    "image-compressor": <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M6 6l4 4M10 7v3H7M18 18l-4-4M14 17v-3h3" /></>,
    // bidirectional format arrows
    "image-converter": <><path d="M4 8h14M15 5l3 3-3 3" /><path d="M20 16H6M9 13l-3 3 3 3" /></>,
    // image file
    "heic-converter": <><path d="M5 3h9l5 5v13H5z" /><path d="M14 3v5h5" /><circle cx="10" cy="12" r="1.2" /><path d="M7 19l4-4 3 3 2-2 1 1" /></>,
    "mp4-to-mp3": <><path d="M10 17V5l10-2v12" /><ellipse cx="7" cy="17" rx="3" ry="2" /><ellipse cx="17" cy="15" rx="3" ry="2" /></>,
    // curly braces
    "json-formatter": <><path d="M8 4c-2 0-3 1-3 3v2c0 1.5-1 3-2 3 1 0 2 1.5 2 3v2c0 2 1 3 3 3" /><path d="M16 4c2 0 3 1 3 3v2c0 1.5 1 3 2 3-1 0-2 1.5-2 3v2c0 2-1 3-3 3" /></>,
    // QR matrix
    "qr-code-generator": <><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zM19 14h2M14 20h2M19 19v2M17 17h2" /></>,
} satisfies Record<RegisteredToolId, ReactElement>

const FALLBACK_SHAPE: ReactNode = <rect x="4" y="4" width="16" height="16" rx="3" />

export interface HomeToolIconProp {
    slug: string
}

export function HomeToolIcon({ slug }: HomeToolIconProp) {
    const shape = Object.hasOwn(ICON_SHAPE, slug) ? ICON_SHAPE[slug as RegisteredToolId] : undefined
    return (
        <svg
            aria-hidden="true"
            focusable="false"
            data-tool-icon={shape ? slug : "fallback"}
            viewBox="0 0 24 24"
            width="28"
            height="28"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="home-card-icon shrink-0"
        >
            {shape ?? FALLBACK_SHAPE}
        </svg>
    )
}

/* Decorative multi-step workflow glyph (stacked pages with a forward arrow) shared by the guide cards. */
export function HomeWorkflowIcon() {
    return (
        <svg aria-hidden="true" focusable="false" data-workflow-icon viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="home-card-icon shrink-0">
            <rect x="3" y="4" width="9" height="12" rx="1.5" />
            <path d="M7 20h7a2 2 0 0 0 2-2V9" />
            <path d="M15 5h6M18 2l3 3-3 3" />
        </svg>
    )
}

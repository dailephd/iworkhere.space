import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { HomeToolIcon, ICON_SHAPE } from "@/app/HomeToolIcon";
import { searchToolItem } from "@/component/common/toolSearchMatch";
import { getCatalogSearchItem } from "./metadata";
import { getImageCapability } from "./image/imageFormatCapabilities";
import { MAX_PIXEL_AREA, MAX_SOURCE_BYTES } from "./image/imageFile";
import { tool_definition_list, type RegisteredToolId } from "./registry";
import type { ToolDefinition } from "./type";

const intent: Record<RegisteredToolId, string> = {
    "merge-pdf": "join PDF documents",
    "split-pdf": "extract page ranges",
    "images-to-pdf": "photos into PDF document",
    "pdf-to-image": "render PDF pages",
    "compress-pdf": "lossless document optimization",
    slugify: "friendly permalink",
    calculator: "evaluate math expressions",
    "length-converter": "feet to meters",
    "html-text-extractor": "strip tags from HTML",
    "weight-converter": "pounds to kilograms",
    "time-arithmetic": "sum time durations",
    "image-resizer": "crop image",
    "image-compressor": "compress to target size",
    "image-converter": "trace PNG to SVG",
    "heic-converter": "convert HEIF WebP photos",
    "json-formatter": "pretty print JSON",
    "word-character-counter": "count characters in text",
    "qr-code-generator": "scannable QR barcode",
    "password-generator": "random password length",
    "uuid-generator": "random UUID identifier",
    "base64-encoder-decoder": "decode base64 text",
    "url-encoder-decoder": "URL percent encoding",
    "jwt-decoder": "inspect token claims",
    "regex-tester": "regular expression matching",
    "hash-generator": "generate SHA checksum",
    "text-diff": "compare differences in text",
    "markdown-to-html": "render Markdown to HTML",
    "timestamp-date-converter": "convert epoch seconds",
    "age-calculator": "birth date age difference",
    "percentage-calculator": "calculate percentage increase",
    "temperature-converter": "fahrenheit to celsius",
    "volume-converter": "gallons to liters",
    "area-converter": "hectares to acres",
    "speed-converter": "kmh to mph",
    "data-storage-converter": "kibibytes to bytes",
    "pressure-converter": "psi to bar",
    "energy-converter": "calories to joules",
    "power-converter": "horsepower to watts",
    "fuel-economy-converter": "MPG to liters per 100 kilometers",
    "angle-converter": "radians to degrees",
    "exif-viewer-remover": "remove JPEG EXIF location",
    "image-to-text": "OCR printed English text",
    "background-remover": "restore mask with brush",
    "mp4-to-mp3": "save MP4 soundtrack",
    "currency-converter": "convert USD to EUR",
};

const auditIntent = {
    avif: "image-converter", bmp: "image-converter", ico: "image-converter", svg: "image-converter",
    "animated GIF": "image-converter", "mp4 to gif": "image-converter", "png to tiff": "image-converter", "create multipage tiff": "image-converter",
    batch: "image-compressor", zip: "heic-converter", crop: "image-resizer", rotate: "image-to-text",
    "lossless png": "image-compressor", "target size": "image-compressor", mask: "background-remover",
    brush: "background-remover", restore: "background-remover", variants: "image-resizer",
    "heic webp": "heic-converter",
};

function missingGlyph(keys: readonly string[]) {
    return tool_definition_list.map(({ id }) => id).filter(id => !keys.includes(id));
}

function validOperation(tool: { publicOperations?: readonly ToolDefinition["publicOperations"][number][] }) {
    const operations = tool.publicOperations ?? [];
    return operations.length > 0 && new Set(operations.map(({ id }) => id)).size === operations.length &&
        operations.every(({ id, label, searchTerms, availability, condition }) =>
            /^[a-z]+(?:-[a-z]+)*$/.test(id) && label.trim() && searchTerms.length &&
            searchTerms.every(term => term.trim()) &&
            (availability === "conditional" ? condition?.trim() : condition === undefined));
}

test("every registry identity renders a distinct dedicated glyph and has operation metadata", () => {
    const keys = Object.keys(ICON_SHAPE);
    const ids = tool_definition_list.map(({ id }) => id);
    expect(missingGlyph(keys)).toEqual([]);
    expect(keys.sort()).toEqual([...ids].sort());
    const shape = tool_definition_list.map(({ slug }) => {
        const markup = renderToStaticMarkup(createElement(HomeToolIcon, { slug }));
        expect(markup).toContain(`data-tool-icon="${slug}"`);
        return markup.replace(`data-tool-icon="${slug}"`, "");
    });
    expect(new Set(shape).size).toBe(ids.length);
    expect(tool_definition_list.filter(tool => !validOperation(tool))).toEqual([]);
    expect(missingGlyph(keys.filter(id => id !== "merge-pdf"))).toEqual(["merge-pdf"]);
    expect(validOperation({ publicOperations: [] })).toBe(false);
    expect(validOperation({})).toBe(false);
    expect(renderToStaticMarkup(createElement(HomeToolIcon, { slug: "constructor" })))
        .toContain('data-tool-icon="fallback"');
});

const capabilityCase = [
    ...Object.entries(intent).map(([slug, query]) => [query, slug]),
    ...Object.entries(auditIntent),
];

test.each(capabilityCase)("search %s includes %s", (query, id) => {
    expect(searchToolItem(getCatalogSearchItem(), query).map(item => item.slug)).toContain(id);
});

test("deferred operations stay undiscoverable and aliases do not become tag filters", () => {
    const items = getCatalogSearchItem();
    for (const query of ["HEIC output", "manual rotation", "JPEG XL"]) {
        expect(searchToolItem(items, query), query).toEqual([]);
    }
    // The tool-wide matcher can combine SVG and animation terms from separate supported operations.
    const converter = items.find(item => item.slug === "image-converter")!;
    for (const operation of converter.publicOperations) {
        expect(searchToolItem([{ ...converter, description: "", publicOperations: [operation] }], "SVG animation")).toEqual([]);
    }
    expect(searchToolItem(items, "mask editor", "mask editor")).toEqual([]);
});


test("conditional image catalog claims agree with format and source contracts", () => {
    const converter = tool_definition_list.find(tool => tool.id === "image-converter");
    const operation = converter?.publicOperations;
    expect(operation?.find(item => item.id === "trace")?.condition).toContain("JPEG or PNG");
    expect(operation?.find(item => item.id === "ico")?.condition).toContain("selected ICO frames");
    expect(operation?.find(item => item.id === "avif")?.condition).toContain("available encoder");
    expect(getImageCapability({
        operation: "converter-trace", source: "webp", target: "svg", kind: "still-raster", selectedItem: false,
    })).toBe("unsupported");
    expect(getImageCapability({
        operation: "converter-extract-frame", source: "ico", target: "png", kind: "image-collection", selectedItem: false,
    })).toBe("requires-item-selection");
    expect(getImageCapability({
        operation: "converter-raster", source: "avif", target: "bmp", kind: "still-raster", selectedItem: false,
    })).toBe("unsupported");

    const heic = tool_definition_list.find(tool => tool.id === "heic-converter");
    const condition = heic?.publicOperations.find(item => item.id === "single")?.condition;
    expect(condition).toContain(`${MAX_SOURCE_BYTES / 1024 ** 2} MiB`);
    expect(condition).toContain(`${MAX_PIXEL_AREA / 1_000_000} megapixels`);
});

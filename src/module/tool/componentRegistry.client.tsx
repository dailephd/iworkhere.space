"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { RegisteredToolId } from "./registry";
import type { ToolComponentProp } from "./type";

/*
 * Runtime binding owner (v0.6.1 M3, DEF-03). Catalog metadata lives in registry.ts and never imports this file.
 * Each binding is a top-level dynamic import with a literal path, so a tool's implementation is delivered only
 * where that tool renders. The Record type makes the table exhaustive: a registered id without a binding, or a
 * binding without a registered id, fails type checking.
 */
const tool_component: Record<RegisteredToolId, ComponentType<ToolComponentProp>> = {
    "merge-pdf": dynamic(() => import("./document/MergePdfTool").then(module => module.MergePdfTool)),
    "split-pdf": dynamic(() => import("./document/SplitPdfTool").then(module => module.SplitPdfTool)),
    "images-to-pdf": dynamic(() => import("./document/ImagesToPdfTool").then(module => module.ImagesToPdfTool)),
    "pdf-to-image": dynamic(() => import("./document/PdfToImageTool").then(module => module.PdfToImageTool)),
    "compress-pdf": dynamic(() => import("./document/CompressPdfTool").then(module => module.CompressPdfTool)),
    "slugify": dynamic(() => import("./text/SlugifyTool").then(module => module.SlugifyTool)),
    "calculator": dynamic(() => import("./math/CalculatorTool").then(module => module.CalculatorTool)),
    "length-converter": dynamic(() => import("./everyday/LengthConverterTool").then(module => module.LengthConverterTool)),
    "html-text-extractor": dynamic(() => import("./text/HtmlTextExtractorTool").then(module => module.HtmlTextExtractorTool)),
    "weight-converter": dynamic(() => import("./everyday/WeightConverterTool").then(module => module.WeightConverterTool)),
    "time-arithmetic": dynamic(() => import("./time/TimeArithmeticTool").then(module => module.TimeArithmeticTool)),
    "image-resizer": dynamic(() => import("./image/ImageResizerTool").then(module => module.ImageResizerTool)),
    "image-compressor": dynamic(() => import("./image/ImageCompressorTool").then(module => module.ImageCompressorTool)),
    "image-converter": dynamic(() => import("./image/ImageConverterTool").then(module => module.ImageConverterTool)),
    "heic-converter": dynamic(() => import("./image/HeicConverterTool").then(module => module.HeicConverterTool)),
    "json-formatter": dynamic(() => import("./developer/JsonFormatterTool").then(module => module.JsonFormatterTool)),
    "word-character-counter": dynamic(() => import("./text/WordCharacterCounterTool").then(module => module.WordCharacterCounterTool)),
    "qr-code-generator": dynamic(() => import("./everyday/QrCodeGeneratorTool").then(module => module.QrCodeGeneratorTool)),
    "password-generator": dynamic(() => import("./developer/PasswordGeneratorTool").then(module => module.PasswordGeneratorTool)),
    "uuid-generator": dynamic(() => import("./developer/UuidGeneratorTool").then(module => module.UuidGeneratorTool)),
    "base64-encoder-decoder": dynamic(() => import("./developer/Base64Tool").then(module => module.Base64Tool)),
    "url-encoder-decoder": dynamic(() => import("./developer/UrlCodecTool").then(module => module.UrlCodecTool)),
    "jwt-decoder": dynamic(() => import("./developer/JwtDecoderTool").then(module => module.JwtDecoderTool)),
    "regex-tester": dynamic(() => import("./developer/RegexTesterTool").then(module => module.RegexTesterTool)),
    "hash-generator": dynamic(() => import("./developer/HashGeneratorTool").then(module => module.HashGeneratorTool)),
    "text-diff": dynamic(() => import("./text/TextDiffTool").then(module => module.TextDiffTool)),
    "markdown-to-html": dynamic(() => import("./text/MarkdownToHtmlTool").then(module => module.MarkdownToHtmlTool)),
    "timestamp-date-converter": dynamic(() => import("./time/TimestampDateConverterTool").then(module => module.TimestampDateConverterTool)),
    "age-calculator": dynamic(() => import("./time/AgeCalculatorTool").then(module => module.AgeCalculatorTool)),
    "percentage-calculator": dynamic(() => import("./math/PercentageCalculatorTool").then(module => module.PercentageCalculatorTool)),
    "temperature-converter": dynamic(() => import("./converter/TemperatureConverterTool").then(module => module.TemperatureConverterTool)),
    "volume-converter": dynamic(() => import("./converter/VolumeConverterTool").then(module => module.VolumeConverterTool)),
    "area-converter": dynamic(() => import("./converter/AreaConverterTool").then(module => module.AreaConverterTool)),
    "speed-converter": dynamic(() => import("./converter/SpeedConverterTool").then(module => module.SpeedConverterTool)),
    "data-storage-converter": dynamic(() => import("./converter/DataStorageConverterTool").then(module => module.DataStorageConverterTool)),
    "pressure-converter": dynamic(() => import("./converter/PressureConverterTool").then(module => module.PressureConverterTool)),
    "energy-converter": dynamic(() => import("./converter/EnergyConverterTool").then(module => module.EnergyConverterTool)),
    "power-converter": dynamic(() => import("./converter/PowerConverterTool").then(module => module.PowerConverterTool)),
    "fuel-economy-converter": dynamic(() => import("./converter/FuelEconomyConverterTool").then(module => module.FuelEconomyConverterTool)),
    "angle-converter": dynamic(() => import("./converter/AngleConverterTool").then(module => module.AngleConverterTool)),
    "exif-viewer-remover": dynamic(() => import("./image/ExifMetadataTool").then(module => module.ExifMetadataTool)),
    "image-to-text": dynamic(() => import("./image/ImageOcrTool").then(module => module.ImageOcrTool)),
    "background-remover": dynamic(() => import("./image/BackgroundRemovalTool").then(module => module.BackgroundRemovalTool)),
    "mp4-to-mp3": dynamic(() => import("./media/Mp4ToMp3Tool").then(module => module.Mp4ToMp3Tool)),
    "currency-converter": dynamic(() => import("./converter/CurrencyConverterTool").then(module => module.CurrencyConverterTool)),
};

/** Returns the bound implementation for a registered tool id, or undefined for any other string. */
export function resolveToolComponent(toolId: string): ComponentType<ToolComponentProp> | undefined {
    return Object.hasOwn(tool_component, toolId) ? tool_component[toolId as RegisteredToolId] : undefined;
}

/** The registered ids that have a binding, for parity tests. */
export function getBoundToolId(): string[] {
    return Object.keys(tool_component);
}

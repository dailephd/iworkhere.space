import { micromark } from "micromark";
import { isMarkdownInputTooLarge, MARKDOWN_MAX_OUTPUT_UNITS, type MarkdownResult } from "./markdown.workerType";

export function convertMarkdownToHtml(source: string): MarkdownResult {
    if (isMarkdownInputTooLarge(source)) return { ok: false, code: "input-too-large" };

    try {
        const html = micromark(source, {
            allowDangerousHtml: false,
            allowDangerousProtocol: false,
            defaultLineEnding: "\n",
        });
        if (html.length > MARKDOWN_MAX_OUTPUT_UNITS) return { ok: false, code: "output-too-large" };
        return { ok: true, value: html };
    } catch {
        return { ok: false, code: "processing-failed" };
    }
}

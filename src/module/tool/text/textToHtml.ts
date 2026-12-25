import {
    DEFAULT_TEXT_TO_HTML_OPTIONS, isTextHtmlOutputTooLarge, validateTextHtmlInput,
    type TextHtmlResult, type TextToHtmlOptions,
} from "./textHtml.workerType";

const ENTITY: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};

function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, character => ENTITY[character]);
}

function encodeText(text: string, linkify: boolean): string {
    if (!linkify) return escapeHtml(text);
    const pieces: string[] = [];
    let end = 0;
    for (const match of text.matchAll(/(^|\s)(https?:\/\/[^\s<>"']+)/gi)) {
        const position = match.index + match[1].length;
        const candidate = match[2];
        let last = candidate.length;
        while (last > 0 && ".,!?;:)}".includes(candidate[last - 1])) last--;
        const url = candidate.slice(0, last);
        if (!/^https?:\/\/[^/]/i.test(url) || /[\\\p{Cc}]/u.test(url) || !URL.canParse(url)) continue;
        const destination = new URL(url);
        if (destination.username || destination.password) continue;
        pieces.push(escapeHtml(text.slice(end, position)), '<a href="' + escapeHtml(url) + '">' +
            escapeHtml(url) + "</a>", escapeHtml(candidate.slice(url.length)));
        end = position + candidate.length;
    }
    pieces.push(escapeHtml(text.slice(end)));
    return pieces.join("");
}

export function convertTextToHtml(text: string, options: TextToHtmlOptions = DEFAULT_TEXT_TO_HTML_OPTIONS): TextHtmlResult {
    const invalid = validateTextHtmlInput(text);
    if (invalid) return { ok: false, code: invalid };
    try {
        const normalized = text.replace(/\r\n?/g, "\n");
        const encodeLines = (source: string) => encodeText(source, options.linkify).replace(/\n/g, "<br>\n");
        const fragment = options.paragraphs
            ? normalized.split(/\n{2,}/).filter(Boolean).map(part => "<p>" + encodeLines(part) + "</p>").join("\n")
            : encodeLines(normalized);
        const value = options.fullDocument
            ? '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Converted text</title>\n</head>\n<body>\n' +
                fragment + "\n</body>\n</html>"
            : fragment;
        return isTextHtmlOutputTooLarge(value) ? { ok: false, code: "output-too-large" } : { ok: true, value };
    } catch {
        return { ok: false, code: "processing-failed" };
    }
}

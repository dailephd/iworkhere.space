import type { Element, Root, RootContent } from "hast";
import { fromHtml } from "hast-util-from-html";
import {
    DEFAULT_HTML_TO_TEXT_OPTIONS, isTextHtmlOutputTooLarge, TEXT_HTML_MAX_TREE_DEPTH,
    TEXT_HTML_MAX_TREE_NODES, validateTextHtmlInput, type HtmlToTextOptions, type TextHtmlResult,
} from "./textHtml.workerType";

const BLOCK_TAG = new Set([
    "div", "p", "section", "article", "header", "footer", "main", "nav",
    "aside", "ul", "ol", "li", "table", "thead", "tbody", "tfoot", "tr",
    "td", "th", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "blockquote", "hr",
]);
const SKIP_TAG = new Set([
    "script", "style", "template", "noscript", "iframe", "object", "embed", "svg", "math",
    "input", "textarea", "select", "button", "base", "title", "meta", "link", "audio", "video",
    "canvas", "source", "track", "option", "applet",
]);

function withinTreeLimits(root: Root): boolean {
    let count = 0;
    function inspect(node: Root | RootContent, depth: number): boolean {
        if (++count > TEXT_HTML_MAX_TREE_NODES || depth > TEXT_HTML_MAX_TREE_DEPTH) return false;
        if (node.type === "root") return node.children.every(child => inspect(child, depth + 1));
        if (node.type !== "element") return true;
        // The parser stores template children in a separate root.
        const content = (node as Element & { content?: Root }).content;
        return node.children.every(child => inspect(child, depth + 1)) && (!content || inspect(content, depth + 1));
    }
    return inspect(root, 0);
}

function permittedHref(value: unknown): string | null {
    if (typeof value !== "string" || !value || /[\s\p{Cc}\\]/u.test(value) || value.startsWith("//")) return null;
    if (!/^[^/?#]*:/.test(value) || /^mailto:.+/i.test(value)) return value;
    if (!/^https?:\/\/[^/]/i.test(value) || !URL.canParse(value)) return null;
    return value;
}

function element(parent: Root | Element | undefined, tag: string): Element | undefined {
    const children: readonly RootContent[] = parent?.children ?? [];
    return children.find((node): node is Element => node.type === "element" && node.tagName === tag);
}

function isHidden(node: Element | undefined): boolean {
    return node !== undefined && Object.hasOwn(node.properties, "hidden");
}

function metadata(head: Element | undefined): string {
    if (!head || isHidden(head)) return "";
    const titleNode = element(head, "title");
    const title = !isHidden(titleNode) ? titleNode?.children.map(child => child.type === "text" ? child.value : "").join("") : "";
    const description = head.children.find((node): node is Element => node.type === "element" &&
        node.tagName === "meta" && typeof node.properties.name === "string" &&
        node.properties.name.toLowerCase() === "description");
    const values = [["Title", title], ["Description", isHidden(description) ? "" : description?.properties.content]] as const;
    return values.flatMap(([label, raw]) => {
        const value = typeof raw === "string" ? raw.replace(/[\s\u0085]+/g, " ").trim() : "";
        return value ? [label + ": " + value] : [];
    }).join("\n");
}

function extractBody(body: Element | undefined, options: HtmlToTextOptions): string {
    const parts: string[] = [];
    function emit(node: RootContent): void {
        if (node.type === "text") {
            parts.push(node.value);
            return;
        }
        if (node.type !== "element" || SKIP_TAG.has(node.tagName) || isHidden(node)) return;
        if (node.tagName === "img") {
            const alt = node.properties.alt;
            if (options.includeImageAltText && typeof alt === "string" && alt.trim()) parts.push(alt);
            return;
        }
        const start = parts.length;
        node.children.forEach(emit);
        if (node.tagName === "a" && options.includeLinkDestinations &&
            parts.slice(start).some(text => text.trim())) {
            const href = permittedHref(node.properties.href);
            if (href) parts.push(" (" + href + ")");
        }
        if (node.tagName === "br" || BLOCK_TAG.has(node.tagName)) parts.push("\n");
    }
    body?.children.forEach(emit);
    return parts.join("");
}

export function extractHtmlText(html: string, options: HtmlToTextOptions = DEFAULT_HTML_TO_TEXT_OPTIONS): TextHtmlResult {
    const invalid = validateTextHtmlInput(html);
    if (invalid) return { ok: false, code: invalid };
    try {
        let reparentedNoscript = false;
        let root = fromHtml(html, {
            onerror(error) {
                if (error.ruleId === "disallowed-content-in-noscript-in-head") reparentedNoscript = true;
            },
        });
        if (!withinTreeLimits(root)) return { ok: false, code: "tree-limit" };
        // An inert document parse can move malformed head-noscript text into the body.
        if (reparentedNoscript) {
            const wrapper = element(root, "html");
            if (root.children.some(node => node.type === "doctype") || wrapper?.position ||
                element(wrapper, "head")?.position || element(wrapper, "body")?.position) {
                return { ok: false, code: "processing-failed" };
            }
            root = fromHtml("<body>" + html);
            if (!withinTreeLimits(root)) return { ok: false, code: "tree-limit" };
        }

        const document = element(root, "html");
        if (isHidden(document)) return { ok: true, value: "" };
        const bodyElement = element(document, "body");
        const body = isHidden(bodyElement) ? "" : extractBody(bodyElement, options);
        const head = options.includeMetadata ? metadata(element(document, "head")) : "";
        let value = head && body ? head + "\n\n" + body : head || body;
        if (!options.preserveLineBreaks) value = value.replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n");
        if (options.preserveLineBreaks && options.collapseWhitespace) {
            value = value.split("\n").map(line => line.replace(/[ \t]+/g, " ").trimEnd()).join("\n").trim();
        } else {
            const lines = value.split("\n");
            let first = 0;
            let last = lines.length;
            while (first < last && lines[first] === "") first++;
            while (first < last && lines[last - 1] === "") last--;
            const content = lines.slice(first, last);
            if (options.preserveLineBreaks) value = content.join("\n");
            else if (options.collapseWhitespace) {
                value = content.map(line => line.replace(/[ \t]+/g, " ").trim()).filter(Boolean).join(" ");
            } else value = content.join("\n").replace(/\n+/g, " ");
        }
        value = value.replace(/\n{3,}/g, "\n\n");
        return isTextHtmlOutputTooLarge(value) ? { ok: false, code: "output-too-large" } : { ok: true, value };
    } catch {
        return { ok: false, code: "processing-failed" };
    }
}

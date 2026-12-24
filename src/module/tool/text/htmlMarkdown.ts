import type { Element, Root, RootContent, Text } from "hast";
import { fromHtml } from "hast-util-from-html";
import { toMdast } from "hast-util-to-mdast";
import { toMarkdown } from "mdast-util-to-markdown";
import { isMarkdownInputTooLarge, isMarkdownOutputTooLarge, type MarkdownResult } from "./markdown.workerType";

const MAX_TREE_NODES = 32_768;
const MAX_TREE_DEPTH = 256;
const OMITTED_TAG = new Set([
    "head", "title", "meta", "link", "base", "script", "style", "template", "noscript",
    "iframe", "frame", "frameset", "object", "embed", "applet", "svg", "math", "canvas",
    "audio", "video", "source", "track", "input", "button", "select", "textarea",
    "option", "optgroup", "datalist", "output", "meter", "progress", "keygen",
]);
const SUPPORTED_TAG = new Set([
    "p", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "ol", "ul", "li",
    "blockquote", "code", "pre", "hr", "br", "div", "a", "img", "td", "th",
]);
const BLOCK_WRAPPER = new Set([
    "html", "body", "main", "section", "article", "aside", "header", "footer", "nav",
    "figure", "figcaption", "address", "form", "fieldset",
]);

function destination(value: unknown, allowMail: boolean): string | null {
    if (typeof value !== "string" || !value || /[\s\p{Cc}\\]/u.test(value) || value.startsWith("//")) return null;

    if (!/^[^/?#]*:/.test(value)) return value;
    if (allowMail && /^mailto:.+/i.test(value)) return value;
    if (!/^https?:\/\/[^/]/i.test(value)) return null;
    try {
        new URL(value);
        return value;
    } catch {
        return null;
    }
}

function readableText(node: RootContent): string {
    if (node.type === "text") return node.value;
    if (node.type !== "element") return "";
    if (node.tagName === "img") return String(node.properties.alt ?? "");
    if (node.tagName === "br") return " ";
    const content = node.children.map(readableText).join("");
    return node.tagName === "p" || node.tagName === "div" ? ` ${content} ` : content;
}

function filterTree(root: Root): Root {
    let inspected = 1;

    function visit(node: RootContent, depth: number): (Element | Text)[] {
        if (++inspected > MAX_TREE_NODES || depth > MAX_TREE_DEPTH) {
            throw new RangeError();
        }

        if (node.type === "text") return [{ type: "text", value: node.value }];
        if (node.type !== "element" || OMITTED_TAG.has(node.tagName) || Object.hasOwn(node.properties, "hidden")) return [];

        const { tagName, properties } = node;
        const children = node.children.flatMap(child => visit(child, depth + 1));
        if (tagName === "tr") {
            const value = children
                .filter(child => child.type === "element" && (child.tagName === "td" || child.tagName === "th"))
                .map(cell => readableText(cell).replace(/\s+/g, " ").trim())
                .join(" | ");
            return [{ type: "element", tagName: "p", properties: {}, children: [{ type: "text", value }] }];
        }

        const filtered: Element["properties"] = {};
        if (tagName === "a") {
            const href = destination(properties.href, true);
            if (href === null) return children;
            filtered.href = href;
        }
        if (tagName === "img") {
            const alt = typeof properties.alt === "string" ? properties.alt : "";
            const src = destination(properties.src, false);
            if (src === null) return [{ type: "text", value: alt }];
            filtered.src = src;
            filtered.alt = alt;
        }
        if ((tagName === "a" || tagName === "img") && typeof properties.title === "string") {
            filtered.title = properties.title;
        }
        if (tagName === "ol" && typeof properties.start === "number" &&
            Number.isInteger(properties.start) && properties.start >= 0 && properties.start <= 999_999_999) {
            filtered.start = properties.start;
        }
        if (SUPPORTED_TAG.has(tagName)) return [{ type: "element", tagName, properties: filtered, children }];
        if (BLOCK_WRAPPER.has(tagName)) return [{ type: "element", tagName: "div", properties: {}, children }];
        return children;
    }

    return { type: "root", children: root.children.flatMap(child => visit(child, 1)) };
}

export function convertHtmlToMarkdown(source: string): MarkdownResult {
    if (isMarkdownInputTooLarge(source)) return { ok: false, code: "input-too-large" };

    try {
        let invalidHeadNoscript = false;
        const documentTree = fromHtml(source, {
            onerror(error) {
                if (error.ruleId === "disallowed-content-in-noscript-in-head") invalidHeadNoscript = true;
            },
        });
        if (invalidHeadNoscript) {
            // The document parser can reparent readable text out of a head noscript.
            // Parse fragments in body context, and fail closed for ambiguous documents.
            const html = documentTree.children.find(node => node.type === "element" && node.tagName === "html");
            if (documentTree.children.some(node => node.type === "doctype") ||
                (html?.type === "element" && (html.position ||
                    html.children.some(node => node.type === "element" &&
                        (node.tagName === "head" || node.tagName === "body") && node.position)))) {
                return { ok: false, code: "processing-failed" };
            }
        }
        const tree = filterTree(invalidHeadNoscript ? fromHtml(source, { fragment: true }) : documentTree);
        const markdown = toMarkdown(toMdast(tree), {
            bullet: "-",
            emphasis: "*",
            strong: "*",
            fences: true,
            setext: false,
            rule: "-",
            listItemIndent: "one",
        });
        if (isMarkdownOutputTooLarge(markdown)) return { ok: false, code: "output-too-large" };
        return { ok: true, value: markdown };
    } catch {
        return { ok: false, code: "processing-failed" };
    }
}

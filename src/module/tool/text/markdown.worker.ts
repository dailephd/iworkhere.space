import { convertHtmlToMarkdown } from "./htmlMarkdown";
import { convertMarkdownToHtml } from "./markdownHtml";
import {
    isMarkdownInputTooLarge, isMarkdownOutputTooLarge, readMarkdownId,
    readMarkdownRequest, readMarkdownRequestFields, type MarkdownWorkerResponse,
} from "./markdown.workerType";

const scope = self as unknown as {
    onmessage: ((event: MessageEvent<unknown>) => void) | null;
    postMessage(response: MarkdownWorkerResponse): void;
};

let used = false;
scope.onmessage = ({ data }) => {
    if (used) return;
    used = true;

    const request = readMarkdownRequest(data);
    if (!request) {
        const id = readMarkdownId(data);
        if (id === null) return;
        const fields = readMarkdownRequestFields(data);
        const category = fields && isMarkdownInputTooLarge(fields.source) ? "input-too-large" : "processing-failed";
        scope.postMessage({ id, status: "error", category });
        return;
    }

    const { id, source, direction } = request;
    const result = direction === "markdown-to-html" ? convertMarkdownToHtml(source) : convertHtmlToMarkdown(source);
    if (result.ok) {
        if (isMarkdownOutputTooLarge(result.value)) {
            scope.postMessage({ id, status: "error", category: "output-too-large" });
        } else {
            scope.postMessage({ id, status: "success", output: result.value });
        }
    } else {
        const { code } = result;
        const category = code === "input-too-large" || code === "output-too-large" ? code : "processing-failed";
        scope.postMessage({ id, status: "error", category });
    }
};

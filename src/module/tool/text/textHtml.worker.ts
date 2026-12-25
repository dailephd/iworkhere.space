import { extractHtmlText } from "./extractHtmlText";
import { convertTextToHtml } from "./textToHtml";
import {
    isTextHtmlOutputTooLarge, isTextHtmlProcessingError, readTextHtmlId, readTextHtmlRequestFields,
    validateTextHtmlInput, type TextHtmlWorkerResponse,
} from "./textHtml.workerType";

const scope = self as unknown as {
    onmessage: ((event: MessageEvent<unknown>) => void) | null;
    postMessage(response: TextHtmlWorkerResponse): void;
};

let used = false;
scope.onmessage = ({ data }) => {
    if (used) return;
    used = true;
    const id = readTextHtmlId(data);
    if (id === null) return;

    const request = readTextHtmlRequestFields(data);
    const failure = request ? validateTextHtmlInput(request.source) : "processing-failed";
    if (!request || failure) {
        scope.postMessage({ id, status: "error", category: failure ?? "processing-failed" });
        return;
    }

    try {
        const result = request.direction === "html-to-text"
            ? extractHtmlText(request.source, request.options)
            : convertTextToHtml(request.source, request.options);
        if (!result.ok) {
            scope.postMessage({ id, status: "error", category: isTextHtmlProcessingError(result.code) ? result.code : "processing-failed" });
        } else if (isTextHtmlOutputTooLarge(result.value)) {
            scope.postMessage({ id, status: "error", category: "output-too-large" });
        } else {
            scope.postMessage({ id, status: "success", output: result.value });
        }
    } catch {
        scope.postMessage({ id, status: "error", category: "processing-failed" });
    }
};

import { executeRegex } from "./regexEngine";
import { readRegexId, readRegexRequest, readRegexRequestFields, regexInputFailure, type RegexWorkerResponse } from "./regex.workerType";

const scope = self as unknown as {
    onmessage: ((event: MessageEvent<unknown>) => void) | null;
    postMessage(response: RegexWorkerResponse): void;
};

let used = false;
scope.onmessage = ({ data }) => {
    if (used) return;
    used = true;

    const request = readRegexRequest(data);
    if (!request) {
        const id = readRegexId(data);
        if (id === null) return;
        const fields = readRegexRequestFields(data);
        const failure = fields && regexInputFailure(fields.pattern, fields.flags, fields.text);
        scope.postMessage({ id, status: "error", category: failure ?? "processing-failed" });
        return;
    }

    const { id, pattern, flags, text } = request;
    const result = executeRegex(pattern, flags, text);
    if (result.ok) scope.postMessage({ id, status: "success", ...result.value });
    else scope.postMessage({ id, status: "error", category: result.code });
};

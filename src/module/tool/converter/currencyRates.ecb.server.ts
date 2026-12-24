import "server-only";

import { buildRateSnapshot, type EcbRateDocument, type EcbRateEntry, type RateSnapshot } from "./currencyRates";

export type RateAcquisitionErrorCode =
    | "provider-timeout" | "provider-unreachable" | "provider-status" | "provider-content-type"
    | "provider-too-large" | "provider-invalid";
export type RateAcquisitionResult =
    | { readonly ok: true; readonly snapshot: RateSnapshot }
    | { readonly ok: false; readonly code: RateAcquisitionErrorCode };

export type EcbXmlErrorCode =
    | "xml-too-large" | "xml-not-utf8" | "xml-forbidden-construct" | "xml-malformed" | "xml-unexpected-structure";
export type EcbXmlResult =
    | { readonly ok: true; readonly document: EcbRateDocument }
    | { readonly ok: false; readonly code: EcbXmlErrorCode };

export interface EcbAcquisitionDependency {
    readonly fetch: typeof fetch;
    readonly nowMs: () => number;
}

const URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const BYTE_LIMIT = 16_384;
const DEADLINE_MS = 5_000;
const NODE_LIMIT = 128;
const DEPTH_LIMIT = 4;
const GESMES = "http://www.gesmes.org/xml/2002-08-01";
const EUROFXREF = "http://www.ecb.int/vocabulary/2002-08-01/eurofxref";
const DECLARATION = /^<\?xml[ \t\r\n]+version[ \t\r\n]*=[ \t\r\n]*(["'])1\.0\1(?:[ \t\r\n]+encoding[ \t\r\n]*=[ \t\r\n]*(["'])[Uu][Tt][Ff]-8\2)?[ \t\r\n]*\?>/;

interface XmlNode {
    readonly name: string;
    readonly attributes: Map<string, string>;
    readonly children: XmlNode[];
    text: string;
}

function isWhitespace(character: string | undefined): boolean {
    return character === " " || character === "\t" || character === "\r" || character === "\n";
}

function trimXml(value: string): string {
    let start = 0;
    let end = value.length;
    while (start < end && isWhitespace(value[start])) start += 1;
    while (end > start && isWhitespace(value[end - 1])) end -= 1;
    return value.slice(start, end);
}

function tokenize(body: string): XmlNode | null {
    const stack: XmlNode[] = [];
    const namePattern = /[A-Za-z][A-Za-z0-9._-]*(?::[A-Za-z][A-Za-z0-9._-]*)?/y;
    let root: XmlNode | null = null;
    let position = 0;
    let nodeCount = 0;

    function readName(): string | undefined {
        namePattern.lastIndex = position;
        const name = namePattern.exec(body)?.[0];
        if (name) position += name.length;
        return name;
    }

    function skipWhitespace(): void {
        while (isWhitespace(body[position])) position += 1;
    }

    function readAttributes(): Map<string, string> | null {
        const attributes = new Map<string, string>();
        while (position < body.length) {
            const previous = position;
            skipWhitespace();
            if (body[position] === ">" || body.startsWith("/>", position)) return attributes;
            if (previous === position) return null;
            const attribute = readName();
            if (!attribute || attributes.has(attribute)) return null;
            skipWhitespace();
            if (body[position] !== "=") return null;
            position += 1;
            skipWhitespace();
            const quote = body[position];
            if (quote !== '"' && quote !== "'") return null;
            position += 1;
            const start = position;
            while (position < body.length && body[position] !== quote && body[position] !== "<") position += 1;
            if (body[position] !== quote) return null;
            attributes.set(attribute, body.slice(start, position));
            position += 1;
        }
        return null;
    }

    while (position < body.length) {
        if (body[position] !== "<") {
            const next = body.indexOf("<", position);
            const end = next === -1 ? body.length : next;
            const text = body.slice(position, end);
            const current = stack[stack.length - 1];
            if (current) current.text += text;
            else if (trimXml(text)) return null;
            position = end;
            continue;
        }
        position += 1;
        if (body[position] === "/") {
            position += 1;
            const name = readName();
            skipWhitespace();
            if (!name || body[position] !== ">" || stack.pop()?.name !== name) return null;
            position += 1;
            continue;
        }
        const name = readName();
        const parent = stack[stack.length - 1];
        nodeCount += 1;
        if (!name || (!parent && root) || nodeCount > NODE_LIMIT || stack.length >= DEPTH_LIMIT) return null;
        const attributes = readAttributes();
        if (!attributes) return null;
        const node: XmlNode = { name, attributes, children: [], text: "" };
        if (parent) parent.children.push(node);
        else root = node;
        if (body[position] === "/") position += 2;
        else {
            position += 1;
            stack.push(node);
        }
    }
    return stack.length === 0 ? root : null;
}

function textNode(node: XmlNode, name: string, text: string): boolean {
    return node.name === name && node.attributes.size === 0 && node.children.length === 0 && trimXml(node.text) === text;
}

function readDocument(root: XmlNode): EcbRateDocument | null {
    if (root.name !== "gesmes:Envelope" || root.attributes.size !== 2 ||
        root.attributes.get("xmlns:gesmes") !== GESMES || root.attributes.get("xmlns") !== EUROFXREF ||
        trimXml(root.text) || root.children.length !== 3) return null;
    const [subject, sender, outer] = root.children;
    if (!textNode(subject, "gesmes:subject", "Reference rates") ||
        sender.name !== "gesmes:Sender" || sender.attributes.size !== 0 || trimXml(sender.text) ||
        sender.children.length !== 1 || !textNode(sender.children[0], "gesmes:name", "European Central Bank") ||
        outer.name !== "Cube" || outer.attributes.size !== 0 || trimXml(outer.text) || outer.children.length !== 1) return null;
    const dated = outer.children[0];
    const rateDate = dated.attributes.get("time");
    if (dated.name !== "Cube" || dated.attributes.size !== 1 || rateDate === undefined || trimXml(dated.text)) return null;
    const entry: EcbRateEntry[] = [];
    for (const quote of dated.children) {
        const currency = quote.attributes.get("currency");
        const rate = quote.attributes.get("rate");
        if (quote.name !== "Cube" || quote.attributes.size !== 2 || currency === undefined || rate === undefined ||
            quote.children.length !== 0 || trimXml(quote.text)) return null;
        entry.push({ currency, rate });
    }
    return { rateDate, entry };
}

export function parseEcbDailyXml(bytes: Uint8Array): EcbXmlResult {
    if (bytes.byteLength > BYTE_LIMIT) return { ok: false, code: "xml-too-large" };
    let text: string;
    try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
        return { ok: false, code: "xml-not-utf8" };
    }
    const declaration = DECLARATION.exec(text);
    const body = declaration ? text.slice(declaration[0].length) : text;
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ufeff]/u.test(body)) return { ok: false, code: "xml-malformed" };
    if (body.includes("<!") || body.includes("<?") || body.includes("&")) return { ok: false, code: "xml-forbidden-construct" };
    const root = tokenize(body);
    if (!root) return { ok: false, code: "xml-malformed" };
    const document = readDocument(root);
    return document ? { ok: true, document } : { ok: false, code: "xml-unexpected-structure" };
}

function providerFailure(code: RateAcquisitionErrorCode): RateAcquisitionResult {
    return { ok: false, code };
}

function headerFailure(response: Response): RateAcquisitionErrorCode | null {
    if (response.status !== 200 || response.redirected) return "provider-status";
    const mediaType = response.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
    if (mediaType !== "application/xml" && mediaType !== "text/xml") return "provider-content-type";
    const length = response.headers.get("Content-Length");
    if (length === null) return null;
    if (!/^[0-9]+$/.test(length)) return "provider-invalid";
    const significant = length.replace(/^0+/, "");
    const limit = String(BYTE_LIMIT);
    if (significant.length > limit.length || (significant.length === limit.length && significant > limit)) return "provider-too-large";
    return null;
}

function cancelBody(body: ReadableStream<Uint8Array> | null): void {
    if (!body) return;
    void body.cancel().catch(() => {});
}

export async function acquireEcbSnapshot(dependency: EcbAcquisitionDependency): Promise<RateAcquisitionResult> {
    const controller = new AbortController();
    const expiry = performance.now() + DEADLINE_MS;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    let cancelledReader = false;
    const cancelReader = () => {
        if (!reader || cancelledReader) return;
        cancelledReader = true;
        void reader.cancel().catch(() => {});
    };
    const timeout = () => {
        timedOut = true;
        cancelReader();
        controller.abort();
        return providerFailure("provider-timeout");
    };
    const deadline = new Promise<RateAcquisitionResult>(resolve => {
        timer = setTimeout(() => resolve(timeout()), DEADLINE_MS);
    });

    async function read(): Promise<RateAcquisitionResult> {
        try {
            const response = await dependency.fetch(URL, {
                method: "GET", cache: "no-store", redirect: "error", signal: controller.signal,
                headers: { Accept: "application/xml, text/xml" },
            });
            if (timedOut || performance.now() >= expiry) {
                cancelBody(response.body);
                return timeout();
            }
            const error = headerFailure(response);
            if (error) {
                cancelBody(response.body);
                return providerFailure(error);
            }
            if (!response.body) return providerFailure("provider-invalid");
            reader = response.body.getReader();
            const bytes = new Uint8Array(BYTE_LIMIT);
            let size = 0;
            for (;;) {
                const chunk = await reader.read();
                if (timedOut || performance.now() >= expiry) return timeout();
                if (chunk.done) break;
                if (chunk.value.byteLength > BYTE_LIMIT - size) {
                    cancelReader();
                    controller.abort();
                    return providerFailure("provider-too-large");
                }
                bytes.set(chunk.value, size);
                size += chunk.value.byteLength;
            }
            const xml = parseEcbDailyXml(bytes.subarray(0, size));
            if (!xml.ok) return providerFailure("provider-invalid");
            const snapshot = buildRateSnapshot(xml.document, dependency.nowMs());
            if (performance.now() >= expiry) return timeout();
            return snapshot.ok ? snapshot : providerFailure("provider-invalid");
        } catch {
            return timedOut || performance.now() >= expiry ? timeout() : providerFailure("provider-unreachable");
        } finally {
            reader?.releaseLock();
            reader = undefined;
        }
    }

    try {
        return await Promise.race([deadline, read()]);
    } finally {
        clearTimeout(timer);
    }
}

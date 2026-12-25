import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { buildWorkerSource } from "../src/app/sw.js/workerSource";

/*
 * v0.6.1 M4 (DEF-04): the generation-aware worker evaluated in a vm with an in-memory Cache Storage.
 * Responses keep the type, URL and redirect flag of network and cached responses across clone(), as
 * browsers do. Browser lifecycle and real Cache Storage are covered by the e2e transition lane.
 */

const ORIGIN = "https://local.test";
const GENERATION = "0123456789abcdef0123456789abcdef";
const OTHER = "fedcba9876543210fedcba9876543210";
const CACHE = `iworkhere-shell-g1-${GENERATION}`;
const NONCE = "QUJDREVGR0hJSktMTU5PUA==";
const POLICY = `default-src 'self'; script-src 'self' 'nonce-${NONCE}'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`;

interface ResponseMeta { url?: string; type?: string; redirected?: boolean }
interface FakeRequest { url: string; method: string; mode: string; headers?: Headers }
interface FakeEvent {
    request?: FakeRequest;
    clientId?: string;
    resultingClientId?: string;
    respondWith: ReturnType<typeof vi.fn>;
    waitUntil: (promise: Promise<unknown>) => void;
    pending: Promise<unknown>[];
}

function decorate(response: Response, meta: ResponseMeta): Response {
    const clone = response.clone.bind(response);
    Object.defineProperty(response, "type", { value: meta.type ?? "basic" });
    Object.defineProperty(response, "url", { value: meta.url ?? "" });
    Object.defineProperty(response, "redirected", { value: meta.redirected ?? false });
    Object.defineProperty(response, "clone", { value: () => decorate(clone(), meta) });
    return response;
}

function documentBody(nonce = NONCE, extra = ""): string {
    return `<!DOCTYPE html><html><head><script nonce="${nonce}">self.__theme=1</script></head><body><main>page</main><script nonce="${nonce}" src="/_next/static/chunks/app.js"></script>${extra}</body></html>`;
}

interface DocumentOption { path?: string; generation?: string | null; policy?: string | null; body?: string; status?: number; contentType?: string; meta?: ResponseMeta }

function documentResponse(option: DocumentOption = {}): Response {
    const path = option.path ?? "/";
    const headers = new Headers({ "content-type": option.contentType ?? "text/html; charset=utf-8" });
    if (option.generation !== null) headers.set("x-offline-generation", option.generation ?? GENERATION);
    if (option.policy !== null) headers.set("content-security-policy", option.policy ?? POLICY);
    return decorate(new Response(option.body ?? documentBody(), { status: option.status ?? 200, headers }), { url: `${ORIGIN}${path}`, ...option.meta });
}

function assetResponse(path: string, contentType = "application/javascript", meta: ResponseMeta = {}, status = 200): Response {
    return decorate(new Response(`asset ${path}`, { status, headers: { "content-type": contentType } }), { url: `${ORIGIN}${path}`, ...meta });
}

class FakeCacheStorage {
    readonly store = new Map<string, Map<string, Response>>();
    readonly operation: string[] = [];

    // Like the Cache API, matching ignores the URL fragment.
    private key(request: string | { url: string }): string {
        const url = new URL(typeof request === "string" ? request : request.url, ORIGIN);
        url.hash = "";
        return url.href;
    }

    private cacheObject(name: string) {
        const entry = this.store.get(name)!;
        return {
            put: async (request: string | { url: string }, response: Response) => {
                this.operation.push(`put ${name} ${this.key(request)}`);
                entry.set(this.key(request), response);
            },
            match: async (request: string | { url: string }) => entry.get(this.key(request))?.clone(),
        };
    }

    keys = async () => { this.operation.push("keys"); return [...this.store.keys()]; };
    has = async (name: string) => this.store.has(name);
    open = async (name: string) => {
        this.operation.push(`open ${name}`);
        if (!this.store.has(name)) this.store.set(name, new Map());
        return this.cacheObject(name);
    };
    delete = async (name: string) => { this.operation.push(`delete ${name}`); return this.store.delete(name); };
    match = async (request: string | { url: string }, option?: { cacheName?: string }) => {
        this.operation.push(`match ${option?.cacheName ?? "*"} ${this.key(request)}`);
        if (!option?.cacheName) throw new Error("the worker must always name its cache");
        return this.store.get(option.cacheName)?.get(this.key(request))?.clone();
    };

    seed(name: string, path: string, response: Response) {
        if (!this.store.has(name)) this.store.set(name, new Map());
        this.store.get(name)!.set(this.key(path), response);
    }

    seedGeneration(generation: string, sequence: number | null) {
        const name = `iworkhere-shell-g1-${generation}`;
        this.store.set(name, new Map());
        if (sequence !== null) this.seed(name, "/__offline/install-record", decorate(new Response(JSON.stringify({ generation, sequence }), { headers: { "content-type": "application/json" } }), {}));
        return name;
    }

    paths(name: string): string[] {
        return [...(this.store.get(name)?.keys() ?? [])].map(key => new URL(key).pathname).sort();
    }
}

function runtime(fetchImplementation?: (input: string | FakeRequest, init?: RequestInit) => Promise<Response>) {
    const listener = new Map<string, (event: FakeEvent) => void>();
    const cacheStorage = new FakeCacheStorage();
    const fetch = vi.fn(fetchImplementation ?? (async () => { throw new TypeError("offline"); }));
    const skipWaiting = vi.fn();
    const claim = vi.fn();
    const context = vm.createContext({
        URL, Response, Headers, fetch, caches: cacheStorage,
        self: {
            addEventListener: (name: string, callback: (event: FakeEvent) => void) => listener.set(name, callback),
            location: { origin: ORIGIN },
            skipWaiting,
            clients: { claim },
        },
    });
    vm.runInContext(buildWorkerSource(GENERATION), context);
    return { listener, cacheStorage, fetch, skipWaiting, claim, context };
}

function event(request?: FakeRequest, client: { clientId?: string; resultingClientId?: string } = {}): FakeEvent {
    const pending: Promise<unknown>[] = [];
    return { request, ...client, respondWith: vi.fn(), waitUntil: promise => { pending.push(promise); }, pending };
}

function navigation(path: string, client: { clientId?: string; resultingClientId?: string } = {}): FakeEvent {
    return event({ url: `${ORIGIN}${path}`, method: "GET", mode: "navigate", headers: new Headers() }, client);
}

function subresource(path: string, clientId?: string): FakeEvent {
    return event({ url: `${ORIGIN}${path}`, method: "GET", mode: "no-cors", headers: new Headers() }, { clientId });
}

async function dispatch(worker: ReturnType<typeof runtime>, name: string, item: FakeEvent): Promise<Response | undefined> {
    worker.listener.get(name)!(item);
    const response = item.respondWith.mock.calls[0]?.[0] as Promise<Response> | undefined;
    const value = response === undefined ? undefined : await response;
    await Promise.allSettled(item.pending);
    return value;
}

describe("generation embedding", () => {
    it("names exactly one generation-scoped cache and is byte-stable per generation", () => {
        const source = buildWorkerSource(GENERATION);
        expect(source.startsWith(`var GENERATION = "${GENERATION}";\n`)).toBe(true);
        expect(buildWorkerSource(GENERATION)).toBe(source);
        expect(buildWorkerSource(OTHER)).not.toBe(source);
        expect(runtime().context.CACHE_NAME).toBe(CACHE);
    });

    it.each(["", "development", GENERATION.toUpperCase(), `${GENERATION}0`, "0123456789abcdef"])("refuses the invalid generation %j", value => {
        expect(() => buildWorkerSource(value)).toThrow(/valid offline generation/);
    });
});

describe("network-only classes (RSP-001)", () => {
    it.each([
        ["/api/metric", "GET", "same-origin", {}],
        ["/api/metric", "POST", "same-origin", {}],
        ["/_next/static/chunks/app.js", "POST", "no-cors", {}],
        ["/tool/calculator?expr=private-expression", "GET", "navigate", {}],
        ["/tool/calculator?_rsc=private-flight", "GET", "navigate", {}],
        ["/tool/calculator", "GET", "navigate", { RSC: "1" }],
        ["/tool/calculator", "GET", "navigate", { "Next-Router-Prefetch": "1" }],
        ["/tool/calculator", "GET", "navigate", { "Next-Router-Segment-Prefetch": "/_tree" }],
        ["/_next/data/build/tool/calculator.json", "GET", "same-origin", {}],
        ["/_next/static/chunks/app.js?v=private", "GET", "no-cors", {}],
        ["/sw.js", "GET", "same-origin", {}],
        ["/robots.txt", "GET", "navigate", {}],
        ["/manifest.webmanifest", "GET", "same-origin", {}],
        ["/licenses/heic-to-LICENSE.txt", "GET", "same-origin", {}],
    ])("never reads or writes the cache for %s %s (%s %j)", async (path, method, mode, header) => {
        const worker = runtime();
        const item = event({ url: `${ORIGIN}${path}`, method, mode, headers: new Headers(header) });
        await dispatch(worker, "fetch", item);
        expect(item.respondWith).not.toHaveBeenCalled();
        expect(worker.cacheStorage.operation).toEqual([]);
        expect(worker.fetch).not.toHaveBeenCalled();
    });

    it("leaves cross-origin requests to the browser", async () => {
        const worker = runtime();
        const item = event({ url: "https://cdn.example/_next/static/chunks/app.js", method: "GET", mode: "no-cors" });
        await dispatch(worker, "fetch", item);
        expect(item.respondWith).not.toHaveBeenCalled();
        expect(worker.cacheStorage.operation).toEqual([]);
    });
});

describe("document admission (RSP-002)", () => {
    it("stores a valid document of this generation under its clean pathname", async () => {
        const network = documentResponse({ path: "/privacy" });
        const worker = runtime(async () => network);
        const response = await dispatch(worker, "fetch", navigation("/privacy"));
        expect(response).toBe(network);
        expect(worker.cacheStorage.paths(CACHE)).toEqual(["/privacy"]);
        const stored = (await worker.cacheStorage.match("/privacy", { cacheName: CACHE }))!;
        expect(stored.headers.get("content-security-policy")).toBe(POLICY);
        expect(await stored.text()).toBe(documentBody());
    });

    it.each<[string, DocumentOption]>([
        ["another generation", { generation: OTHER }],
        ["no generation header", { generation: null }],
        ["no document policy", { policy: null }],
        ["a policy without a nonce", { policy: "default-src 'self'; script-src 'self'" }],
        ["a policy with two nonces", { policy: `script-src 'self' 'nonce-${NONCE}' 'nonce-QUFBQUFBQUFBQUFBQUFBQQ=='` }],
        ["two script-src directives", { policy: `script-src 'nonce-${NONCE}'; script-src 'self'` }],
        ["two combined policies", { policy: `${POLICY}, script-src 'self'` }],
        ["a body nonce from another response", { body: documentBody("QUFBQUFBQUFBQUFBQUFBQQ==") }],
        ["a body with one foreign nonce", { body: documentBody(NONCE, `<script nonce="QUFBQUFBQUFBQUFBQUFBQQ==">x()</script>`) }],
        ["a body without nonces", { body: "<!DOCTYPE html><html><body>plain</body></html>" }],
        ["a missing page", { status: 404 }],
        ["a server error", { status: 500 }],
        ["a redirected response", { meta: { redirected: true } }],
        ["an opaque redirect", { meta: { type: "opaqueredirect", url: "" } }],
        ["a non-HTML response", { contentType: "application/json" }],
        ["a response for another path", { meta: { url: `${ORIGIN}/about` } }],
    ])("returns but never stores %s", async (_label, option) => {
        const network = documentResponse({ path: "/privacy", ...option });
        const worker = runtime(async () => network);
        const response = await dispatch(worker, "fetch", navigation("/privacy"));
        expect(response).toBe(network);
        expect(worker.cacheStorage.paths(CACHE)).toEqual([]);
    });

    it("replaces an older stored copy only with a newer valid document", async () => {
        const worker = runtime(async () => documentResponse({ path: "/privacy", body: documentBody(NONCE, "<p>fresh</p>") }));
        worker.cacheStorage.seed(CACHE, "/privacy", documentResponse({ path: "/privacy" }));
        await dispatch(worker, "fetch", navigation("/privacy"));
        expect(await (await worker.cacheStorage.match("/privacy", { cacheName: CACHE }))!.text()).toContain("fresh");
    });
});

describe("offline replay (RSP-003)", () => {
    it("replays the stored body together with its own stored policy", async () => {
        const worker = runtime();
        worker.cacheStorage.seed(CACHE, "/privacy", documentResponse({ path: "/privacy" }));
        const response = (await dispatch(worker, "fetch", navigation("/privacy")))!;
        expect(response.status).toBe(200);
        expect(response.headers.get("content-security-policy")).toBe(POLICY);
        expect(response.headers.get("x-offline-generation")).toBe(GENERATION);
        expect(await response.text()).toBe(documentBody());
    });

    it.each<[string, DocumentOption]>([
        ["another generation's document", { generation: OTHER }],
        ["a document without a policy", { policy: null }],
        ["a document whose body nonce mismatches its policy", { body: documentBody("QUFBQUFBQUFBQUFBQUFBQQ==") }],
        ["a synthetic page without provenance", { generation: null, policy: null, body: "<title>Stale copy</title>" }],
    ])("answers 503 instead of replaying %s", async (_label, option) => {
        const worker = runtime();
        worker.cacheStorage.seed(CACHE, "/privacy", documentResponse({ path: "/privacy", ...option }));
        const response = (await dispatch(worker, "fetch", navigation("/privacy")))!;
        expect(response.status).toBe(503);
        expect(await response.text()).toContain("not available offline");
    });

    it("never substitutes another route or another generation's cache", async () => {
        const worker = runtime();
        worker.cacheStorage.seed(CACHE, "/", documentResponse({ path: "/" }));
        const otherCache = worker.cacheStorage.seedGeneration(OTHER, 1);
        worker.cacheStorage.seed(otherCache, "/about", documentResponse({ path: "/about", generation: OTHER }));
        for (const path of ["/about", "/tool/calculator", "/__offline/install-record"]) {
            const response = (await dispatch(worker, "fetch", navigation(path)))!;
            expect(response.status, path).toBe(503);
        }
        expect(worker.cacheStorage.operation.filter(item => item.startsWith("match")).every(item => item.startsWith(`match ${CACHE} `))).toBe(true);
    });
});

describe("installation (RSP-004, RSP-005)", () => {
    function shellFetch(override: Record<string, DocumentOption> = {}) {
        return async (input: string | FakeRequest) => {
            const path = typeof input === "string" ? input : new URL(input.url).pathname;
            return documentResponse({ path, ...override[path] });
        };
    }

    it("stores exactly the verified shell and an install record, without skipping the wait", async () => {
        const worker = runtime(shellFetch());
        const install = event();
        await dispatch(worker, "install", install);
        await expect(Promise.all(install.pending)).resolves.toBeDefined();
        expect(worker.cacheStorage.paths(CACHE)).toEqual(["/", "/__offline/install-record", "/discover"]);
        const record = await (await worker.cacheStorage.match("/__offline/install-record", { cacheName: CACHE }))!.json();
        expect(record).toEqual({ generation: GENERATION, sequence: 1 });
        expect(worker.fetch.mock.calls.map(call => [call[0], call[1]])).toEqual([
            ["/", { cache: "no-store", credentials: "same-origin", redirect: "error" }],
            ["/discover", { cache: "no-store", credentials: "same-origin", redirect: "error" }],
        ]);
        expect(worker.skipWaiting).not.toHaveBeenCalled();
    });

    it("orders the new installation after every recorded generation", async () => {
        const worker = runtime(shellFetch());
        worker.cacheStorage.seedGeneration(OTHER, 4);
        worker.cacheStorage.seedGeneration("00000000000000000000000000000000", 2);
        await dispatch(worker, "install", event());
        expect((await (await worker.cacheStorage.match("/__offline/install-record", { cacheName: CACHE }))!.json()).sequence).toBe(5);
    });

    it.each<[string, Record<string, DocumentOption>]>([
        ["a shell document without a policy", { "/discover": { policy: null } }],
        ["a shell document of another generation", { "/": { generation: OTHER } }],
        ["a failing shell document", { "/discover": { status: 500 } }],
    ])("writes nothing and deletes nothing when installation meets %s", async (_label, override) => {
        const worker = runtime(shellFetch(override));
        const active = worker.cacheStorage.seedGeneration(OTHER, 1);
        worker.cacheStorage.seed(active, "/tool/calculator", documentResponse({ path: "/tool/calculator", generation: OTHER }));
        const install = event();
        await dispatch(worker, "install", install);
        await expect(Promise.all(install.pending)).rejects.toThrow();
        expect(worker.cacheStorage.store.has(CACHE)).toBe(false);
        expect(worker.cacheStorage.paths(active)).toEqual(["/__offline/install-record", "/tool/calculator"]);
        expect(worker.cacheStorage.operation.some(item => item.startsWith("put") || item.startsWith("delete") || item.startsWith("open"))).toBe(false);
    });

    it("fails the installation when the network itself fails", async () => {
        const worker = runtime();
        const install = event();
        await dispatch(worker, "install", install);
        await expect(Promise.all(install.pending)).rejects.toThrow();
        expect(worker.cacheStorage.store.size).toBe(0);
    });
});

describe("activation and retirement (RSP-005, RSP-006)", () => {
    // Generation values are chosen so lexical order contradicts install order.
    const OLDER = "ffffffffffffffffffffffffffffffff";
    const NEWER = "00000000000000000000000000000000";

    it("retires legacy, malformed, older and unrecorded owned caches and keeps newer and unrelated ones", async () => {
        const worker = runtime();
        worker.cacheStorage.seedGeneration(GENERATION, 5);
        const older = worker.cacheStorage.seedGeneration(OLDER, 3);
        const newer = worker.cacheStorage.seedGeneration(NEWER, 7);
        const unrecorded = worker.cacheStorage.seedGeneration("abababababababababababababababab", null);
        for (const name of ["app-shell-v1", "iworkhere-shell-v0.4.4", "iworkhere-shell-v0.4.3", "iworkhere-shell-g1-NOT-A-GENERATION", "unrelated-cache-v1", "other-app-shell-v1", "iworkhere-other"]) worker.cacheStorage.store.set(name, new Map());
        const activate = event();
        await dispatch(worker, "activate", activate);
        await Promise.all(activate.pending);
        expect([...worker.cacheStorage.store.keys()].sort()).toEqual([CACHE, newer, "iworkhere-other", "other-app-shell-v1", "unrelated-cache-v1"].sort());
        expect(worker.cacheStorage.store.has(older)).toBe(false);
        expect(worker.cacheStorage.store.has(unrecorded)).toBe(false);
        expect(worker.claim).not.toHaveBeenCalled();
        expect(worker.skipWaiting).not.toHaveBeenCalled();
    });

    it("keeps every generation cache when its own install record is missing", async () => {
        const worker = runtime();
        const older = worker.cacheStorage.seedGeneration(OLDER, 1);
        worker.cacheStorage.store.set("app-shell-v1", new Map());
        await dispatch(worker, "activate", event());
        expect(worker.cacheStorage.store.has(older)).toBe(true);
        expect(worker.cacheStorage.store.has("app-shell-v1")).toBe(false);
    });
});

describe("static assets and client lineage (RSP-007, RSP-008)", () => {
    it("stores complete same-origin non-HTML assets on use and serves them cache-first", async () => {
        const worker = runtime(async input => assetResponse(new URL((input as FakeRequest).url).pathname));
        const first = await dispatch(worker, "fetch", subresource("/vendor/qpdf/12.4.2/qpdf.wasm", "client-a"));
        expect(await first!.text()).toBe("asset /vendor/qpdf/12.4.2/qpdf.wasm");
        expect(worker.cacheStorage.paths(CACHE)).toEqual(["/vendor/qpdf/12.4.2/qpdf.wasm"]);
        worker.fetch.mockClear();
        const second = await dispatch(worker, "fetch", subresource("/vendor/qpdf/12.4.2/qpdf.wasm", "client-a"));
        expect(await second!.text()).toBe("asset /vendor/qpdf/12.4.2/qpdf.wasm");
        expect(worker.fetch).not.toHaveBeenCalled();
    });

    it.each<[string, Response]>([
        ["an HTML body", assetResponse("/_next/static/chunks/a.js", "text/html; charset=utf-8")],
        // A byte body, unlike a string body, gets no implicit content type.
        ["no content type", decorate(new Response(new Uint8Array([1, 2, 3]), { status: 200 }), { url: `${ORIGIN}/_next/static/chunks/a.js` })],
        ["an opaque response", assetResponse("/_next/static/chunks/a.js", "application/javascript", { type: "opaque", url: "" })],
        ["a redirected response", assetResponse("/_next/static/chunks/a.js", "application/javascript", { redirected: true })],
        ["a missing file", assetResponse("/_next/static/chunks/a.js", "text/plain", {}, 404)],
        ["a partial response", assetResponse("/_next/static/chunks/a.js", "application/javascript", {}, 206)],
    ])("returns but never stores %s", async (_label, network) => {
        const worker = runtime(async () => network);
        const response = await dispatch(worker, "fetch", subresource("/_next/static/chunks/a.js", "client-a"));
        expect(response).toBe(network);
        expect(worker.cacheStorage.paths(CACHE)).toEqual([]);
    });

    it("keeps a page that received another generation's document on the network only", async () => {
        const worker = runtime(async input => {
            const path = typeof input === "string" ? input : new URL(input.url).pathname;
            return path.startsWith("/_next/") ? assetResponse(path) : documentResponse({ path, generation: OTHER });
        });
        worker.cacheStorage.seed(CACHE, "/_next/static/chunks/shared.js", assetResponse("/_next/static/chunks/shared.js"));
        await dispatch(worker, "fetch", navigation("/tool/calculator", { resultingClientId: "client-b" }));
        expect(worker.cacheStorage.paths(CACHE)).toEqual(["/_next/static/chunks/shared.js"]);
        worker.cacheStorage.operation.length = 0;
        for (const path of ["/_next/static/chunks/shared.js", "/_next/static/chunks/b-only.js"]) {
            const item = subresource(path, "client-b");
            await dispatch(worker, "fetch", item);
            expect(item.respondWith, path).not.toHaveBeenCalled();
        }
        expect(worker.cacheStorage.operation).toEqual([]);
    });

    it("uses this generation's cache for its own pages, replayed pages and unknown clients", async () => {
        const worker = runtime(async input => {
            const path = typeof input === "string" ? input : new URL(input.url).pathname;
            return path.startsWith("/_next/") ? assetResponse(path) : documentResponse({ path });
        });
        await dispatch(worker, "fetch", navigation("/tool/calculator", { resultingClientId: "client-a" }));
        for (const clientId of ["client-a", "client-unknown", undefined]) {
            const item = subresource("/_next/static/chunks/a.js", clientId);
            await dispatch(worker, "fetch", item);
            expect(item.respondWith, String(clientId)).toHaveBeenCalled();
        }
        worker.fetch.mockImplementation(async () => { throw new TypeError("offline"); });
        await dispatch(worker, "fetch", navigation("/tool/calculator", { resultingClientId: "client-replayed" }));
        const item = subresource("/_next/static/chunks/a.js", "client-replayed");
        expect(await (await dispatch(worker, "fetch", item))!.text()).toBe("asset /_next/static/chunks/a.js");
    });

    it("forgets the oldest lineage entries beyond its bound", async () => {
        const worker = runtime(async input => documentResponse({ path: new URL((input as FakeRequest).url).pathname, generation: OTHER }));
        for (let index = 0; index < 70; index += 1) await dispatch(worker, "fetch", navigation("/privacy", { resultingClientId: `client-${index}` }));
        const lineage = worker.context.clientLineage as Map<string, string>;
        expect(lineage.size).toBe(64);
        expect(lineage.has("client-0")).toBe(false);
        expect([...lineage.values()].every(value => value === "foreign")).toBe(true);
    });

    it("retains cached bootstrap body and headers without the stale response URL", async () => {
        const worker = runtime();
        worker.cacheStorage.seed(CACHE, "/_next/static/chunks/turbopack-worker-entry.js", assetResponse("/_next/static/chunks/turbopack-worker-entry.js", "application/javascript", { url: `${ORIGIN}/_next/static/chunks/turbopack-worker-entry.js#first-entry` }));
        for (const fragment of ["A", "B"]) {
            const response = (await dispatch(worker, "fetch", subresource(`/_next/static/chunks/turbopack-worker-entry.js#params=${fragment}`, "client-a")))!;
            expect(response.url).toBe("");
            expect(response.status).toBe(200);
            expect(response.headers.get("content-type")).toBe("application/javascript");
            expect(await response.text()).toBe("asset /_next/static/chunks/turbopack-worker-entry.js");
        }
        expect(worker.fetch).not.toHaveBeenCalled();
    });
});

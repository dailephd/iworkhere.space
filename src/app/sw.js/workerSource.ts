/*
 * Offline generation contract and service-worker source (v0.6.1 M4, DEF-04).
 *
 * Every production build has one immutable offline generation: 16 random bytes as 32 lowercase hex
 * characters, created by `npm run build` (script/build.ts) and compiled into server code by
 * next.config.ts (compiler.defineServer). It identifies a built artifact, not a request, a process or a
 * source revision, and contains no secret. It reaches three boundaries:
 *   - the document proxy (src/proxy.ts) sends it as the x-offline-generation response header;
 *   - /sw.js (route.ts) embeds it in the worker script, so every new artifact is a byte change that the
 *     browser installs as a replacement worker;
 *   - the worker names its only cache after it and stores a document only when the document's header
 *     matches it.
 */

export const OFFLINE_GENERATION_VARIABLE = "IWORKHERE_OFFLINE_GENERATION";
export const OFFLINE_GENERATION_HEADER = "x-offline-generation";

const OFFLINE_GENERATION_PATTERN = /^[0-9a-f]{32}$/;

export function isOfflineGeneration(value: unknown): value is string {
    return typeof value === "string" && OFFLINE_GENERATION_PATTERN.test(value);
}

/**
 * The generation of the running artifact, or undefined when it has none (development, unit tests
 * without a stub). Production builds replace this exact `process.env` expression at compile time, so the
 * value never comes from the environment of `next start` or of a container.
 */
export function readOfflineGeneration(): string | undefined {
    const value = process.env.IWORKHERE_OFFLINE_GENERATION;
    return isOfflineGeneration(value) ? value : undefined;
}

/** The complete worker script of one generation: byte-stable for that generation, different for any other. */
export function buildWorkerSource(generation: string): string {
    if (!isOfflineGeneration(generation)) throw new Error("A service worker needs a valid offline generation.");
    return `var GENERATION = ${JSON.stringify(generation)};\n${WORKER_BODY}`;
}

// The worker body is plain browser JavaScript evaluated in the ServiceWorkerGlobalScope. It contains no
// backslash, backtick or template placeholder, so the raw string is the exact script.
const WORKER_BODY = String.raw`// Generation-aware service worker (v0.6.1 M4, DEF-04). GENERATION is declared above by the
// server and identifies the deployment this script belongs to.
//
// Lifecycle: a replacement worker installs, then waits while pages controlled by the previous worker
// are open; it never calls skipWaiting or clients.claim and never reloads a page. A first-visit page
// therefore stays uncontrolled until its next navigation, and an open page keeps the worker and the
// cache it started with.
//
// Request classification, in order:
//   Non-GET, cross-origin, /api/, Next RSC/prefetch/data, query-bearing and root control files:
//   network only; Cache Storage is never read or written.
//   Clean navigations: network first. A response is stored only when it proves this generation and
//   carries a coherent nonce policy; offline, only the same path of this generation is replayed.
//   Allowlisted static prefixes: cache first, except for a page that received another generation's
//   document from this worker, whose assets are network only.
//   Everything else: network only.

var CACHE_FAMILY_PREFIX = "iworkhere-shell-g1-";
var CACHE_NAME = CACHE_FAMILY_PREFIX + GENERATION;
var OWNED_CACHE_PREFIX = "iworkhere-shell-";
var LEGACY_CACHE_NAME = "app-shell-v1";
var GENERATION_HEADER = "x-offline-generation";
var INSTALL_RECORD_KEY = "/__offline/install-record";
var SHELL_PATH_LIST = ["/", "/discover"];

var STATIC_PREFIX_LIST = [
    "/_next/static/",
    "/vendor/pdfjs/6.4.299/",
    "/vendor/qpdf/12.4.2/",
    "/examples/v0.4.3/",
    "/examples/v0.4.4/",
];

var NETWORK_ONLY_PATH_LIST = ["/robots.txt", "/sitemap.xml", "/ads.txt", "/sw.js", "/manifest.webmanifest"];

var NEXT_ROUTER_HEADER_LIST = ["RSC", "Next-Router-Prefetch", "Next-Router-Segment-Prefetch"];

var OFFLINE_MESSAGE = "This page is not available offline. Reconnect and try again.";

var OWN = "own";
var FOREIGN = "foreign";
var CLIENT_LINEAGE_LIMIT = 64;

// Window client id -> OWN or FOREIGN, learned from the documents this worker delivered. It holds only
// opaque client ids and lives only as long as this worker process; after a restart every client is
// unknown again and uses this generation's cache.
var clientLineage = new Map();

// ---- Installation -------------------------------------------------------------------------------

self.addEventListener("install", function (event) {
    event.waitUntil(installShell());
});

// Every shell document is fetched and verified before anything is written, so a rejected
// installation leaves Cache Storage untouched and the active worker keeps its cache. The install
// record is written before the documents, so a concurrently activating older worker already sees
// this cache as newer. The final check fails the installation if the cache did not survive.
function installShell() {
    return Promise.all(SHELL_PATH_LIST.map(fetchShellDocument)).then(function (entryList) {
        return nextInstallSequence().then(function (sequence) {
            return caches.open(CACHE_NAME).then(function (cache) {
                return cache.put(INSTALL_RECORD_KEY, installRecord(sequence)).then(function () {
                    return Promise.all(entryList.map(function (entry) {
                        return cache.put(entry.path, entry.response);
                    }));
                });
            });
        });
    }).then(confirmInstalledShell);
}

function fetchShellDocument(path) {
    return fetch(path, { cache: "no-store", credentials: "same-origin", redirect: "error" }).then(function (response) {
        return isAdmissibleDocument(response.clone(), path).then(function (admissible) {
            if (!admissible) throw new Error("Offline shell document rejected: " + path);
            return { path: path, response: response };
        });
    });
}

function confirmInstalledShell() {
    var keyList = [INSTALL_RECORD_KEY].concat(SHELL_PATH_LIST);
    return Promise.all(keyList.map(function (key) {
        return caches.match(key, { cacheName: CACHE_NAME });
    })).then(function (entryList) {
        var complete = entryList.every(function (entry) {
            return Boolean(entry);
        });
        if (!complete) throw new Error("Offline shell cache is incomplete.");
    });
}

function installRecord(sequence) {
    return new Response(JSON.stringify({ generation: GENERATION, sequence: sequence }), {
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
}

// The install sequence orders generations by installation, never by the random generation value.
function nextInstallSequence() {
    return caches.keys().then(function (nameList) {
        return Promise.all(nameList.filter(isGenerationCacheName).map(readInstallSequence));
    }).then(function (sequenceList) {
        var highest = 0;
        sequenceList.forEach(function (sequence) {
            if (sequence !== null && sequence > highest) highest = sequence;
        });
        return highest + 1;
    });
}

function readInstallSequence(cacheName) {
    return caches.match(INSTALL_RECORD_KEY, { cacheName: cacheName }).then(function (record) {
        if (!record) return null;
        return record.json().then(function (value) {
            if (!value || !Number.isInteger(value.sequence) || value.sequence < 1) return null;
            return value.sequence;
        }, function () {
            return null;
        });
    });
}

// ---- Activation and retirement ------------------------------------------------------------------

self.addEventListener("activate", function (event) {
    event.waitUntil(retireCaches());
});

// Activation happens only after every page of the previous worker has closed. It removes legacy and
// malformed owned caches and generation caches installed before this one. Caches installed after
// this one belong to an installing or waiting worker and are kept; names outside this application's
// namespace are never touched.
function retireCaches() {
    return Promise.all([readInstallSequence(CACHE_NAME), caches.keys()]).then(function (result) {
        var ownSequence = result[0];
        return Promise.all(result[1].map(function (name) {
            return shouldRetire(name, ownSequence).then(function (retire) {
                return retire ? caches.delete(name) : false;
            });
        }));
    });
}

function shouldRetire(name, ownSequence) {
    if (name === CACHE_NAME || !isOwnedCacheName(name)) return Promise.resolve(false);
    if (!isGenerationCacheName(name)) return Promise.resolve(true);
    // Without its own record this worker cannot order generations; a later activation retires them.
    if (ownSequence === null) return Promise.resolve(false);
    return readInstallSequence(name).then(function (sequence) {
        return sequence === null || sequence < ownSequence;
    });
}

function isOwnedCacheName(name) {
    return name === LEGACY_CACHE_NAME || name.startsWith(OWNED_CACHE_PREFIX);
}

function isGenerationCacheName(name) {
    if (!name.startsWith(CACHE_FAMILY_PREFIX)) return false;
    return /^[0-9a-f]{32}$/.test(name.slice(CACHE_FAMILY_PREFIX.length));
}

// ---- Document admission and replay --------------------------------------------------------------

// A document is stored and replayed only as one coherent security unit: a complete same-origin HTML
// response of this generation whose single nonce policy authorizes exactly the nonces in its body.
function isAdmissibleDocument(response, path) {
    if (!hasAdmissibleDocumentHeaders(response, path)) return Promise.resolve(false);
    var nonce = policyNonce(response.headers.get("content-security-policy"));
    return response.text().then(function (body) {
        return bodyNoncesMatch(body, nonce);
    }, function () {
        return false;
    });
}

function hasAdmissibleDocumentHeaders(response, path) {
    if (response.status !== 200 || response.redirected || response.type !== "basic") return false;
    if (response.url && new URL(response.url).pathname !== path) return false;
    if ((response.headers.get("content-type") || "").indexOf("text/html") !== 0) return false;
    if (response.headers.get(GENERATION_HEADER) !== GENERATION) return false;
    return policyNonce(response.headers.get("content-security-policy")) !== null;
}

// The policy must be one header value with exactly one script-src directive naming exactly one nonce.
function policyNonce(policy) {
    if (!policy || policy.indexOf(",") !== -1) return null;
    var scriptDirectiveList = policy.split(";").map(function (directive) {
        return directive.trim();
    }).filter(function (directive) {
        return directive.split(" ")[0] === "script-src";
    });
    if (scriptDirectiveList.length !== 1) return null;
    var nonceList = scriptDirectiveList[0].split(" ").filter(function (source) {
        return source.startsWith("'nonce-") && source.endsWith("'");
    });
    if (nonceList.length !== 1) return null;
    var nonce = nonceList[0].slice(7, -1);
    return nonce.length > 0 ? nonce : null;
}

// Every nonce attribute of the body must be the policy's nonce, and there must be at least one.
function bodyNoncesMatch(body, nonce) {
    var marker = " nonce=" + '"';
    var count = 0;
    var index = body.indexOf(marker);
    while (index !== -1) {
        var start = index + marker.length;
        var end = body.indexOf('"', start);
        if (end === -1 || body.slice(start, end) !== nonce) return false;
        count += 1;
        index = body.indexOf(marker, end);
    }
    return count > 0;
}

function storeDocument(event, path, response) {
    if (!hasAdmissibleDocumentHeaders(response, path)) return;
    var candidate = response.clone();
    var stored = response.clone();
    event.waitUntil(
        isAdmissibleDocument(candidate, path)
            .then(function (admissible) {
                if (!admissible) return undefined;
                return caches.open(CACHE_NAME).then(function (cache) {
                    return cache.put(path, stored);
                });
            })
            .catch(function () {
                // A failed cache write must never affect the page.
            }),
    );
}

// Only this generation's cache is consulted, keyed by the clean pathname, so a fallback can only be
// the same page of the same deployment, replayed with the body and headers it was stored with.
function replayDocument(path) {
    return caches.match(path, { cacheName: CACHE_NAME }).then(function (cached) {
        if (!cached) return null;
        return isAdmissibleDocument(cached.clone(), path).then(function (admissible) {
            return admissible ? cached : null;
        });
    });
}

function respondToNavigation(event, url) {
    return fetch(event.request).then(function (response) {
        rememberClient(event.resultingClientId, response.headers.get(GENERATION_HEADER) === GENERATION ? OWN : FOREIGN);
        storeDocument(event, url.pathname, response);
        return response;
    }, function () {
        return replayDocument(url.pathname).then(function (cached) {
            if (!cached) return offlineResponse();
            rememberClient(event.resultingClientId, OWN);
            return cached;
        });
    });
}

function rememberClient(clientId, lineage) {
    if (!clientId) return;
    clientLineage.delete(clientId);
    clientLineage.set(clientId, lineage);
    if (clientLineage.size > CLIENT_LINEAGE_LIMIT) clientLineage.delete(clientLineage.keys().next().value);
}

function offlineResponse() {
    return new Response(OFFLINE_MESSAGE, {
        status: 503,
        statusText: "Service Unavailable",
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
}

// ---- Static assets ------------------------------------------------------------------------------

// Allowlisted URLs are content-addressed build output or version-pathed vendor and example files,
// so one URL carries the same bytes in every generation. Only complete same-origin non-HTML
// responses are stored.
function isAdmissibleAsset(response) {
    if (response.status !== 200 || response.redirected || response.type !== "basic") return false;
    var contentType = response.headers.get("content-type") || "";
    return contentType !== "" && contentType.indexOf("text/html") === -1;
}

function storeAsset(event, request, response) {
    event.waitUntil(
        caches
            .open(CACHE_NAME)
            .then(function (cache) {
                return cache.put(request, response);
            })
            .catch(function () {
                // A failed cache write must never affect the page.
            }),
    );
}

function respondToStaticAsset(event, url) {
    return caches.match(event.request, { cacheName: CACHE_NAME }).then(function (cached) {
        if (cached) return withoutStoredUrl(cached, url);
        return fetch(event.request).then(function (response) {
            if (isAdmissibleAsset(response)) storeAsset(event, event.request, response.clone());
            return response;
        });
    });
}

// Worker entries share a bootstrap pathname with different fragments. Keep the cached bytes and
// headers for offline use, but omit the stored response URL so the worker retains its own
// constructor URL and entry fragment.
function withoutStoredUrl(cached, url) {
    if (!url.pathname.startsWith("/_next/static/chunks/turbopack-worker-")) return cached;
    return new Response(cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers: cached.headers,
    });
}

// ---- Classification -----------------------------------------------------------------------------

function isNextRouterRequest(request, url) {
    if (url.pathname.startsWith("/_next/data/")) return true;
    if (url.searchParams.has("_rsc")) return true;
    if (!request.headers) return false;
    return NEXT_ROUTER_HEADER_LIST.some(function (name) {
        return Boolean(request.headers.get(name));
    });
}

// The fragment is not part of the request sent to the network, so it is excluded: worker bootstrap
// URLs carry their parameters there.
function hasQuery(url) {
    return url.href.split("#")[0].indexOf("?") !== -1;
}

function isStaticAsset(url) {
    return STATIC_PREFIX_LIST.some(function (prefix) {
        return url.pathname.startsWith(prefix);
    });
}

self.addEventListener("fetch", function (event) {
    var request = event.request;
    var url = new URL(request.url);

    // Network only: returning without respondWith leaves the browser's own fetch untouched and never
    // reads or writes Cache Storage.
    if (request.method !== "GET") return;
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith("/api/")) return;
    if (isNextRouterRequest(request, url)) return;
    if (hasQuery(url)) return;
    if (NETWORK_ONLY_PATH_LIST.indexOf(url.pathname) !== -1) return;

    if (request.mode === "navigate") {
        event.respondWith(respondToNavigation(event, url));
        return;
    }

    if (!isStaticAsset(url)) return;
    // A page that received another generation's document from this worker uses only the network for
    // its assets: this generation's cache neither serves nor stores them.
    if (clientLineage.get(event.clientId) === FOREIGN) return;
    event.respondWith(respondToStaticAsset(event, url));
});
`;

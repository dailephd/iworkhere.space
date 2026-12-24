import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync } from "node:fs";
import { createServer, request, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from "node:http";
import path from "node:path";
import {
    ARTIFACT_LIST, FAULT_LIST, TRANSITION_CONTROL_PORT, TRANSITION_ROOT_VARIABLE, TRANSITION_ROUTER_PORT,
    type ArtifactName, type FaultMode, type RouterLogEntry, type RouterState,
} from "./transitionControl";

/*
 * v0.6.1 M4 (DEF-04) same-origin loopback router for the deployment-transition lane.
 *
 * Started by playwright.config.ts as the web server when E2E_TRANSITION_ROOT names a directory of retained
 * standalone production artifacts (generation-a, generation-b, generation-c, legacy). It forwards every
 * request on TRANSITION_ROUTER_PORT to the one active artifact's own `node server.js`, unchanged except for
 * the explicit fault mode, and never to anything but a loopback artifact server. At most two artifact
 * servers run, and both only while a switch is in progress. Artifact servers receive a decoy
 * IWORKHERE_OFFLINE_GENERATION: the generation they serve must come from their build, not the environment.
 */

const BACKEND_PORT: Record<ArtifactName, number> = { "generation-a": 3201, "generation-b": 3202, "generation-c": 3203, legacy: 3204 };
const DECOY_GENERATION = "ffffffffffffffffffffffffffffffff";
const LOG_LIMIT = 4000;
const READY_ATTEMPT_LIMIT = 120;
const READY_INTERVAL_MS = 250;

interface Backend {
    artifact: ArtifactName;
    port: number;
    child: ChildProcess;
    generation: string | null;
}

const transitionRoot = process.env[TRANSITION_ROOT_VARIABLE] ?? "";
const backendMap = new Map<ArtifactName, Backend>();
const startCount: Record<string, number> = {};
const requestLog: RouterLogEntry[] = [];
let active: Backend | null = null;
let fault: FaultMode = "none";

function isArtifact(value: string | null): value is ArtifactName {
    return ARTIFACT_LIST.some(item => item === value);
}

function isFault(value: string | null): value is FaultMode {
    return FAULT_LIST.some(item => item === value);
}

async function waitForReady(port: number): Promise<void> {
    for (let attempt = 0; attempt < READY_ATTEMPT_LIMIT; attempt += 1) {
        try {
            const response = await fetch(`http://127.0.0.1:${port}/api/health`);
            if (response.ok) return;
        } catch {
            // Not listening yet.
        }
        await new Promise(resolve => setTimeout(resolve, READY_INTERVAL_MS));
    }
    throw new Error(`Artifact server on port ${port} did not become ready.`);
}

async function readGeneration(port: number): Promise<string | null> {
    const source = await (await fetch(`http://127.0.0.1:${port}/sw.js`)).text();
    return /^var GENERATION = "([0-9a-f]{32})";/.exec(source)?.[1] ?? null;
}

async function startBackend(artifact: ArtifactName): Promise<Backend> {
    const directory = path.join(transitionRoot, artifact);
    const server = path.join(directory, "server.js");
    if (!existsSync(server)) throw new Error(`Retained artifact ${artifact} has no server.js.`);
    const logDirectory = path.join(transitionRoot, "router-log");
    mkdirSync(logDirectory, { recursive: true });
    startCount[artifact] = (startCount[artifact] ?? 0) + 1;
    const log = openSync(path.join(logDirectory, `${artifact}-${startCount[artifact]}.log`), "a");
    const port = BACKEND_PORT[artifact];
    const child = spawn(process.execPath, [server], {
        cwd: directory,
        env: { ...process.env, PORT: String(port), HOSTNAME: "127.0.0.1", NODE_ENV: "production", IWORKHERE_OFFLINE_GENERATION: DECOY_GENERATION },
        stdio: ["ignore", log, log],
        windowsHide: true,
    });
    closeSync(log);
    await waitForReady(port);
    const backend: Backend = { artifact, port, child, generation: await readGeneration(port) };
    backendMap.set(artifact, backend);
    return backend;
}

async function stopBackend(backend: Backend): Promise<void> {
    backendMap.delete(backend.artifact);
    if (backend.child.exitCode !== null) return;
    const exited = new Promise(resolve => backend.child.once("exit", resolve));
    backend.child.kill();
    await exited;
}

function state(): RouterState {
    return {
        active: active?.artifact ?? null,
        generation: active?.generation ?? null,
        fault,
        running: [...backendMap.keys()],
        startCount: { ...startCount },
    };
}

async function activate(artifact: ArtifactName, nextFault: FaultMode): Promise<RouterState> {
    const backend = backendMap.get(artifact) ?? await startBackend(artifact);
    active = backend;
    fault = nextFault;
    for (const other of [...backendMap.values()]) if (other !== backend) await stopBackend(other);
    return state();
}

async function restart(): Promise<RouterState> {
    if (active === null) throw new Error("No active artifact to restart.");
    const artifact = active.artifact;
    active = null;
    await stopBackend(backendMap.get(artifact)!);
    active = await startBackend(artifact);
    return state();
}

function forward(incoming: IncomingMessage, outgoing: ServerResponse): void {
    const backend = active;
    if (backend === null) {
        outgoing.writeHead(503, { "content-type": "text/plain; charset=utf-8" }).end("No active artifact.");
        return;
    }
    const url = new URL(incoming.url ?? "/", "http://router.invalid");
    const pathname = url.pathname;
    const isRouterRequest = url.searchParams.has("_rsc") || pathname.startsWith("/_next/data/")
        || ["rsc", "next-router-prefetch", "next-router-segment-prefetch"].some(name => incoming.headers[name] !== undefined);
    const upstream = request({ host: "127.0.0.1", port: backend.port, method: incoming.method, path: incoming.url, headers: incoming.headers }, response => {
        const headers: OutgoingHttpHeaders = { ...response.headers };
        delete headers.connection;
        if (fault === "discover-without-policy" && pathname === "/discover") delete headers["content-security-policy"];
        const status = response.statusCode ?? 502;
        requestLog.push({ method: incoming.method ?? "GET", path: pathname, router: isRouterRequest, status, artifact: backend.artifact });
        if (requestLog.length > LOG_LIMIT) requestLog.shift();
        outgoing.writeHead(status, headers);
        response.pipe(outgoing);
    });
    upstream.on("error", () => {
        if (!outgoing.headersSent) outgoing.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
        outgoing.end("Artifact server unavailable.");
    });
    incoming.pipe(upstream);
}

async function control(incoming: IncomingMessage): Promise<unknown> {
    const url = new URL(incoming.url ?? "/", "http://control.invalid");
    if (incoming.method === "GET" && url.pathname === "/state") return state();
    if (incoming.method !== "POST") throw new Error("Unsupported control request.");
    if (url.pathname === "/activate") {
        const artifact = url.searchParams.get("name");
        const nextFault = url.searchParams.get("fault") ?? "none";
        if (!isArtifact(artifact) || !isFault(nextFault)) throw new Error("Unknown artifact or fault.");
        return activate(artifact, nextFault);
    }
    if (url.pathname === "/restart") return restart();
    if (url.pathname === "/log") return requestLog.splice(0, requestLog.length);
    throw new Error("Unknown control request.");
}

async function shutdown(): Promise<void> {
    for (const backend of [...backendMap.values()]) await stopBackend(backend);
}

async function runRouter(): Promise<void> {
    if (!existsSync(transitionRoot)) throw new Error(`${TRANSITION_ROOT_VARIABLE} must name the retained artifact directory.`);
    createServer(forward).listen(TRANSITION_ROUTER_PORT, "127.0.0.1");
    createServer((incoming, outgoing) => {
        control(incoming).then(
            result => outgoing.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(result)),
            error => outgoing.writeHead(400, { "content-type": "text/plain; charset=utf-8" }).end(error instanceof Error ? error.message : String(error)),
        );
    }).listen(TRANSITION_CONTROL_PORT, "127.0.0.1");
    for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => { void shutdown().finally(() => process.exit(0)); });
    process.on("exit", () => { for (const backend of backendMap.values()) backend.child.kill(); });
    await activate("generation-a", "none");
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("test/e2e/support/generationRouter.ts")) {
    runRouter().catch(error => {
        process.stderr.write(`Transition router failed: ${error instanceof Error ? error.message : String(error)}\n`);
        process.exit(1);
    });
}

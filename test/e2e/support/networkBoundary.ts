import http from "node:http";
import type { AddressInfo } from "node:net";
import type { VariableMap } from "./providerLane";

/*
 * v0.6.1 M2-R2 (DEF-28): the network-level half of the E2E provider isolation boundary.
 *
 * Every Chromium the canonical Playwright configuration launches sends all non-loopback traffic to
 * this loopback proxy. The proxy is deny-by-default and has no forwarding code: it answers plain
 * HTTP with 403, refuses CONNECT tunnels before any TLS starts, and never opens an upstream socket,
 * so it needs no certificate and cannot deliver a request anywhere. It is launch configuration of
 * the test browser only; Windows proxy, DNS and firewall settings are untouched.
 *
 * Loopback destinations (the application under test and local fixture servers) bypass it. Requests
 * that browser routes fulfill or abort never reach the network, so they never reach it either.
 * What it does receive is, by definition, a request that escaped the browser-side boundary: it is
 * recorded (host, port, method and query-free path only) and refused.
 */

/** Environment variable through which the global setup hands the proxy origin to workers. */
export const NETWORK_BOUNDARY_ENV = "E2E_NETWORK_BOUNDARY";
/** Header the proxy puts on every refusal, so a test can prove which component refused. */
export const BOUNDARY_HEADER = "x-e2e-network-boundary";
/** A reserved name used only by the per-worker canary that proves the browser is proxied. */
export const CANARY_HOST = "network-boundary-canary.invalid";
const ATTEMPT_PATH = "/__network-boundary/attempts";
const LOOPBACK_HOST = ["127.0.0.1", "localhost", "[::1]"];

export interface BoundaryAttempt {
    sequence: number;
    method: string;
    host: string;
    port: number;
    /** Absent for CONNECT tunnels, whose path is never visible to a refusing proxy. */
    path?: string;
}

export interface DenyProxy {
    origin: string;
    attempts: BoundaryAttempt[];
    close(): Promise<void>;
}

function recordTarget(attempts: BoundaryAttempt[], method: string, host: string, port: number, path?: string): void {
    attempts.push({ sequence: attempts.length + 1, method, host, port, ...(path === undefined ? {} : { path }) });
}

/** Starts the deny-by-default proxy on an ephemeral loopback port. */
export async function startDenyProxy(): Promise<DenyProxy> {
    const attempts: BoundaryAttempt[] = [];
    const server = http.createServer((request, response) => {
        const target = request.url ?? "";
        if (target === ATTEMPT_PATH) {
            response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
            response.end(JSON.stringify(attempts));
            return;
        }
        if (!/^https?:\/\//i.test(target)) {
            response.writeHead(404, { "content-type": "text/plain" });
            response.end("Not a proxy request");
            return;
        }
        const url = new URL(target);
        recordTarget(attempts, request.method ?? "GET", url.hostname, Number(url.port) || (url.protocol === "https:" ? 443 : 80), url.pathname);
        response.writeHead(403, { "content-type": "text/plain", connection: "close", [BOUNDARY_HEADER]: "denied" });
        response.end("Blocked by the E2E network boundary");
    });
    server.on("connect", (request, socket) => {
        const [host, port] = splitAuthority(request.url ?? "");
        recordTarget(attempts, "CONNECT", host, port);
        socket.on("error", () => { /* The browser may reset a refused tunnel. */ });
        socket.end(`HTTP/1.1 403 Forbidden\r\n${BOUNDARY_HEADER}: denied\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`);
    });
    server.on("upgrade", (request, socket) => {
        const target = request.url ?? "";
        const url = /^https?:\/\//i.test(target) ? new URL(target) : null;
        recordTarget(attempts, "UPGRADE", url?.hostname ?? "unknown", Number(url?.port) || 80, url?.pathname);
        socket.destroy();
    });
    server.on("clientError", (_error, socket) => socket.destroy());
    await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => resolve());
    });
    const { port } = server.address() as AddressInfo;
    return {
        origin: `http://127.0.0.1:${port}`,
        attempts,
        close: () => new Promise<void>(resolve => {
            server.closeAllConnections();
            server.close(() => resolve());
        }),
    };
}

function splitAuthority(authority: string): [string, number] {
    const bracketed = /^\[([^\]]+)\]:(\d+)$/.exec(authority);
    if (bracketed) return [`[${bracketed[1]}]`, Number(bracketed[2])];
    const separator = authority.lastIndexOf(":");
    if (separator === -1) return [authority, 443];
    return [authority.slice(0, separator), Number(authority.slice(separator + 1))];
}

/**
 * The proxy origin for this process. A provider-enabled run without the boundary is not a valid
 * isolation configuration, so its absence is an error rather than a silent fallback.
 */
export function requireNetworkBoundary(environment: VariableMap = process.env): string {
    const origin = environment[NETWORK_BOUNDARY_ENV];
    if (!origin || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) {
        throw new Error(`Provider isolation requires the network boundary from playwright.config.ts globalSetup (${NETWORK_BOUNDARY_ENV} is ${origin ? `"${origin}"` : "unset"}).`);
    }
    return origin;
}

export async function readBoundaryAttempts(origin: string): Promise<BoundaryAttempt[]> {
    const response = await fetch(`${origin}${ATTEMPT_PATH}`);
    if (!response.ok) throw new Error(`Network boundary at ${origin} answered ${response.status}.`);
    return await response.json() as BoundaryAttempt[];
}

/** Loopback hosts plus the configured application host, which reach their destination directly. */
export function directHostList(baseURL: string | undefined): string[] {
    const host = baseURL ? new URL(baseURL).hostname : undefined;
    const bracketed = host?.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
    return bracketed && !LOOPBACK_HOST.includes(bracketed) ? [...LOOPBACK_HOST, bracketed] : [...LOOPBACK_HOST];
}

export function isDirectHost(hostname: string, baseURL: string | undefined): boolean {
    return directHostList(baseURL).includes(hostname);
}

/**
 * Chromium launch proxy for the boundary. Listing a loopback host keeps Playwright from forcing
 * `<-loopback>`, so loopback stays direct and every other host goes to the deny proxy.
 */
export function boundaryLaunchProxy(origin: string, baseURL: string | undefined): { server: string; bypass: string } {
    return { server: origin, bypass: directHostList(baseURL).join(",") };
}

/**
 * Where workers point Chromium. Before the global setup has published the proxy (the runner's own
 * configuration load) the port is the reserved discard port, which refuses every connection: the
 * fallback is closed, never open.
 */
export function configuredLaunchProxy(baseURL: string | undefined, environment: VariableMap = process.env): { server: string; bypass: string } {
    return boundaryLaunchProxy(environment[NETWORK_BOUNDARY_ENV] ?? "http://127.0.0.1:9", baseURL);
}

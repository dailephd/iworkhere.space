/*
 * v0.6.1 M4 (DEF-04) deployment-transition harness: shared constants and the control client.
 *
 * The browser always talks to one same-origin loopback router (TRANSITION_ORIGIN). The router forwards every
 * request to exactly one retained production artifact, the active one, and the test switches artifacts
 * through the control port. Origin, scope, Cache Storage and open tabs therefore survive a "deployment",
 * as they do for a real user. See generationRouter.ts.
 */

export const TRANSITION_ROUTER_PORT = 3200;
export const TRANSITION_CONTROL_PORT = 3299;
export const TRANSITION_ORIGIN = `http://127.0.0.1:${TRANSITION_ROUTER_PORT}`;
export const TRANSITION_ROOT_VARIABLE = "E2E_TRANSITION_ROOT";

/** Retained artifacts: a and c are built from the same source, b adds a Calculator resource witness, legacy is the pre-M4 build. */
export const ARTIFACT_LIST = ["generation-a", "generation-b", "generation-c", "legacy"] as const;
export type ArtifactName = (typeof ARTIFACT_LIST)[number];

/** discover-without-policy removes the document policy from /discover, which makes any worker installation invalid. */
export const FAULT_LIST = ["none", "discover-without-policy"] as const;
export type FaultMode = (typeof FAULT_LIST)[number];

export interface RouterState {
    active: ArtifactName | null;
    /** The offline generation the active artifact's worker names; null for the legacy artifact. */
    generation: string | null;
    fault: FaultMode;
    running: ArtifactName[];
    /** Server starts per artifact since the router started. */
    startCount: Record<string, number>;
}

export interface RouterLogEntry {
    method: string;
    /** Pathname only: query strings never reach the harness log. */
    path: string;
    /** A Next.js RSC, prefetch or data request (RSC/prefetch header or _rsc parameter), not a document or worker fetch. */
    router: boolean;
    status: number;
    artifact: ArtifactName;
}

async function call<Result>(method: "GET" | "POST", path: string): Promise<Result> {
    const response = await fetch(`http://127.0.0.1:${TRANSITION_CONTROL_PORT}${path}`, { method });
    const body = await response.text();
    if (!response.ok) throw new Error(`Transition router ${method} ${path} failed (${response.status}): ${body}`);
    return JSON.parse(body) as Result;
}

/** Makes `artifact` the only artifact the origin serves; starts it if needed and stops every other one. */
export function activateArtifact(artifact: ArtifactName, fault: FaultMode = "none"): Promise<RouterState> {
    return call("POST", `/activate?name=${artifact}&fault=${fault}`);
}

/** Restarts the active artifact's server process from the same retained files. */
export function restartArtifact(): Promise<RouterState> {
    return call("POST", "/restart");
}

/** Returns and clears the request log. */
export function takeRouterLog(): Promise<RouterLogEntry[]> {
    return call("POST", "/log");
}

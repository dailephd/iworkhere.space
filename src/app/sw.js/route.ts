import { buildWorkerSource, readOfflineGeneration } from "./workerSource";

/*
 * The only owner of /sw.js (v0.6.1 M4, DEF-04). The script embeds this artifact's offline generation, so
 * it is rendered per request (never prerendered) and must be revalidated by every cache: a browser update
 * check always sees the deployed bytes. ServiceWorkerRegister additionally bypasses the HTTP cache
 * (updateViaCache "none"). next.config.ts gives this path the worker security policy; the document proxy
 * does not match it.
 */
export const dynamic = "force-dynamic";

export function GET(): Response {
    const generation = readOfflineGeneration();
    if (generation === undefined) {
        // Only development and unconfigured test runtimes lack a generation; production builds refuse to
        // build without one. No worker is better than a worker that cannot tell deployments apart.
        return new Response("Service worker unavailable.", {
            status: 404,
            headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
        });
    }
    return new Response(buildWorkerSource(generation), {
        headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-cache" },
    });
}

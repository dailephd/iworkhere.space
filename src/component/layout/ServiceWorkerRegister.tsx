"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
    useEffect(() => {
        // Do not register service worker in development
        if (process.env.NODE_ENV !== "production") return;

        if (!("serviceWorker" in navigator)) return;

        // Update checks always reach the network: /sw.js embeds the build's offline generation, so each
        // deployment is a byte change. The new worker waits until pages of the previous one close; nothing
        // here reloads or takes over an open page.
        navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
            // Fail silently — SW registration is non-critical
        });
    }, []);

    return null;
}
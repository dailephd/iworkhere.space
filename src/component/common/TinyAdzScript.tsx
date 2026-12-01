"use client";

import Script from "next/script";
import { TINYADZ_SCRIPT, TINYADZ_SITE_ID, type TinyAdzMode } from "@/module/ad/config";
import { logEvent } from "@/module/observability";

export function TinyAdzScript({ mode }: { mode: Exclude<TinyAdzMode, "off"> }) {
    return (
        <Script
            id="tinyadz"
            src={TINYADZ_SCRIPT}
            data-site-id={TINYADZ_SITE_ID}
            data-test-mode={mode === "demo" ? "true" : "false"}
            strategy="afterInteractive"
            async
            onError={() => {
                try { logEvent("TinyAdz script could not load"); }
                catch { /* A logging failure must leave the catalog usable. */ }
            }}
        />
    );
}

"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { TinyAdzDocumentNavigation, navigateAcrossTinyAdzBoundary, interceptTinyAdzNavigation } from "@/module/ad/runtime.client";
import { isTinyAdzRoute, tinyAdzDocumentAllowed, type TinyAdzMode } from "@/module/ad/config";
import { TinyAdzScript } from "@/component/common/TinyAdzScript";
import { TinyAdzSlot } from "@/component/common/TinyAdzSlot";
import AppShell, { type AppShellProps } from "./AppShell";

const RIGHT_BANNER_QUERY = "(min-width: 80rem)"; // Tailwind xl, also used by AppShell.

function subscribeToViewport(notify: () => void): () => void {
    const viewport = window.matchMedia(RIGHT_BANNER_QUERY);
    viewport.addEventListener("change", notify);
    return () => viewport.removeEventListener("change", notify);
}

/** Keeps the provider and document transition policy together while using the existing shell slots. */
export function TinyAdzShell({ mode, children, ...shell }: Pick<AppShellProps, "children" | "navItem" | "categoryNavItem"> & { mode: Exclude<TinyAdzMode, "off"> }) {
    const viewport = useSyncExternalStore(
        subscribeToViewport,
        () => window.matchMedia(RIGHT_BANNER_QUERY).matches ? "wide" : "narrow",
        () => "unavailable",
    );

    useLayoutEffect(() => {
        if (!tinyAdzDocumentAllowed(mode, window.location.hostname)) return;
        document.addEventListener("click", interceptTinyAdzNavigation, true);
        return () => document.removeEventListener("click", interceptTinyAdzNavigation, true);
    }, [mode]);

    function navigate(href: string): boolean {
        return tinyAdzDocumentAllowed(mode, window.location.hostname) && navigateAcrossTinyAdzBoundary(href);
    }

    const eligible = viewport !== "unavailable" &&
        tinyAdzDocumentAllowed(mode, window.location.hostname) && isTinyAdzRoute(window.location.pathname);

    return (
        <TinyAdzDocumentNavigation.Provider value={navigate}>
            <AppShell
                {...shell}
                rightBannerSlot={eligible && viewport === "wide" ? <TinyAdzSlot placement="right" /> : undefined}
                footerBannerSlot={eligible ? <TinyAdzSlot placement="footer" /> : undefined}
            >
                {children}
            </AppShell>
            {eligible && <TinyAdzScript mode={mode} />}
        </TinyAdzDocumentNavigation.Provider>
    );
}

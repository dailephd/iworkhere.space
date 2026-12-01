"use client";

import { useCallback, useLayoutEffect, useSyncExternalStore } from "react";
import { AdvertisingDocumentNavigation, requiresAdvertisingDocument, interceptAdvertisingNavigation } from "@/module/ad/runtime.client";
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
export function TinyAdzShell({ mode, adsense, children, ...shell }: Pick<AppShellProps, "children" | "navItem" | "categoryNavItem"> & { mode: TinyAdzMode; adsense: boolean }) {
    const viewport = useSyncExternalStore(
        subscribeToViewport,
        () => window.matchMedia(RIGHT_BANNER_QUERY).matches ? "wide" : "narrow",
        () => "unavailable",
    );

    const navigate = useCallback((href: string): boolean => {
        const current = new URL(window.location.href);
        const destination = new URL(href, current);
        if (!requiresAdvertisingDocument(current, destination, adsense, tinyAdzDocumentAllowed(mode, current.hostname))) return false;
        window.location.assign(destination.href);
        return true;
    }, [adsense, mode]);

    useLayoutEffect(() => {
        if (!adsense && !tinyAdzDocumentAllowed(mode, window.location.hostname)) return;
        const onClick = (event: MouseEvent) => interceptAdvertisingNavigation(event, navigate);
        document.addEventListener("click", onClick, true);
        return () => document.removeEventListener("click", onClick, true);
    }, [adsense, mode, navigate]);

    const eligible = viewport !== "unavailable" &&
        tinyAdzDocumentAllowed(mode, window.location.hostname) && isTinyAdzRoute(window.location.pathname);

    return (
        <AdvertisingDocumentNavigation.Provider value={navigate}>
            <AppShell
                {...shell}
                rightBannerSlot={eligible && viewport === "wide" ? <TinyAdzSlot placement="right" /> : undefined}
                footerBannerSlot={eligible ? <TinyAdzSlot placement="footer" /> : undefined}
            >
                {children}
            </AppShell>
            {eligible && mode !== "off" && <TinyAdzScript mode={mode} />}
        </AdvertisingDocumentNavigation.Provider>
    );
}

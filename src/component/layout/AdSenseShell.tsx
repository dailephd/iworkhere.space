"use client";

import { useCallback, useLayoutEffect } from "react";
import { AdvertisingDocumentNavigation, requiresAdvertisingDocument, interceptAdvertisingNavigation } from "@/module/ad/runtime.client";
import AppShell, { type AppShellProps } from "./AppShell";

export function AdSenseShell(props: Pick<AppShellProps, "children" | "navItem" | "categoryNavItem">) {
    const navigate = useCallback((href: string): boolean => {
        const current = new URL(window.location.href);
        const destination = new URL(href, current);
        if (!requiresAdvertisingDocument(current, destination, true)) return false;
        window.location.assign(destination.href);
        return true;
    }, []);

    useLayoutEffect(() => {
        const onClick = (event: MouseEvent) => interceptAdvertisingNavigation(event, navigate);
        document.addEventListener("click", onClick, true);
        return () => document.removeEventListener("click", onClick, true);
    }, [navigate]);

    return (
        <AdvertisingDocumentNavigation.Provider value={navigate}>
            <AppShell {...props} />
        </AdvertisingDocumentNavigation.Provider>
    );
}

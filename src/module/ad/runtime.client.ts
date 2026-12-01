import { createContext } from "react";
import { captureError } from "@/module/observability";
import { adsenseEnabled, isTinyAdzRoute, type AdPlacement } from "./config";

declare global { interface Window { adsbygoogle?: object[] } }
const initialized = new WeakSet<HTMLElement>();
export function initializeAdSlot(element: HTMLElement, placement: AdPlacement): void {
    try {
        if (!adsenseEnabled() || typeof window === "undefined") return;
        if (initialized.has(element) || element.getAttribute("data-adsbygoogle-status") || element.getBoundingClientRect().width === 0) return;
        initialized.add(element);
        (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (error) {
        try { captureError(error, { boundary: "AdSenseSlot", failureCategory: "ad-initialization", placement }); } catch { /* Ads cannot break rendering. */ }
    }
}

/** Returns true when the navigation was delegated to the browser. */
export const AdvertisingDocumentNavigation = createContext<(href: string) => boolean>(() => false);

export function requiresAdvertisingDocument(current: URL, destination: URL, adsense: boolean, tinyAdz: boolean): boolean {
    if (destination.origin !== current.origin || destination.pathname === current.pathname) return false;
    return adsense || (tinyAdz && isTinyAdzRoute(destination.pathname) !== isTinyAdzRoute(current.pathname));
}

/** Capture before Next Link can turn the activation into a client-side transition. */
export function interceptAdvertisingNavigation(event: MouseEvent, navigate: (href: string) => boolean): void {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(anchor instanceof HTMLAnchorElement) || !anchor.href ||
        anchor.hasAttribute("download") || (anchor.target && anchor.target.toLowerCase() !== "_self")) return;
    if (navigate(anchor.href)) event.preventDefault();
}

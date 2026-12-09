import type { Metadata } from "next";
import { headers } from "next/headers";
import { DM_Sans } from "next/font/google"
import AppShell from "@/component/layout/AppShell"
import { TinyAdzShell } from "@/component/layout/TinyAdzShell"
import { ServiceWorkerRegister } from "@/component/layout/ServiceWorkerRegister"
import { ThemeProvider } from "@/component/common/ThemeProvider"
import { defaultNavItem } from "./navData"
import { getToolCategoryLabel } from "@/module/tool/category"
import { getAvailableCategory } from "@/module/tool/metadata"
import type { NavItem } from "@/component/layout/type"
import "./global.css";
import {ReactNode} from "react";
import { ADSENSE_CLIENT, adsensePageEnabled, resolveTinyAdzMode } from "@/module/ad/config";
import { WebVitals } from "@/component/common/WebVitals";
import { VercelWebAnalytics } from "@/component/observability/VercelWebAnalytics";
import { SITE_URL } from "@/lib/seo";
import { THEME_INIT_SCRIPT } from "@/module/theme/themeRuntime.client";
import { DEFAULT_APPEARANCE } from "@/module/theme/themeRegistry";
import { SupportCoordinator } from "@/module/support/SupportCoordinator";
import { contextSource } from "@/module/support/projection";

/* One self-hosted public interface typeface; theme.css maps --font-sans to this variable. */
const siteSans = DM_Sans({ subsets: ["latin"], variable: "--site-font-dm-sans", display: "swap" })

/* Site-wide metadata only. Every page owns its title, description, canonical, social fields and robots,
   so a missing resource never inherits the Home page's indexable identity. */
export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  metadataBase: new URL(SITE_URL),
  other: { "google-adsense-account": ADSENSE_CLIENT },
};

/* The document nonce comes only from src/proxy.ts, which replaces any caller-supplied value. A missing
   or malformed value leaves the theme script without a nonce, so the policy blocks it (fail closed).
   Reading request headers renders every page per request, which nonces require. */
const NONCE_PATTERN = /^[A-Za-z0-9+/]{22}==$/

async function readDocumentNonce(): Promise<string | undefined> {
    const nonce = (await headers()).get("x-nonce")
    return nonce !== null && NONCE_PATTERN.test(nonce) ? nonce : undefined
}

export default async function RootLayout({
                                       children,
                                   }: {
    children: ReactNode
}) {
    const nonce = await readDocumentNonce()
    const categoryNavItem: NavItem[] = getAvailableCategory().map((category) => ({
        id: `category-${category}`,
        label: getToolCategoryLabel(category),
        href: `/category/${encodeURIComponent(category)}`,
    }))
    // Public enable flag defaults off; the registry projection is built only when reporting is enabled.
    const supportEnabled = process.env.NEXT_PUBLIC_SUPPORT_ENABLED === "true"
    const adsense = adsensePageEnabled()
    const tinyAdzMode = resolveTinyAdzMode({
        mode: process.env.TINYADZ_MODE,
        nodeEnvironment: process.env.NODE_ENV,
        deploymentEnvironment: process.env.VERCEL_ENV,
        supportEnabled,
        // Live delivery requires a verified consent integration at this boundary.
    })
    return (
        <html lang="en" className={siteSans.variable} data-palette={DEFAULT_APPEARANCE.palette} data-theme="light" data-theme-preference={DEFAULT_APPEARANCE.mode} suppressHydrationWarning>
        <head>
            <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        </head>
        <body className="antialiased">
        <ThemeProvider>
            {tinyAdzMode === "off" && !adsense ? <AppShell
                navItem={defaultNavItem}
                categoryNavItem={categoryNavItem}
                footerActionSlot={supportEnabled ? <SupportCoordinator source={contextSource()} siteKey={process.env.NEXT_PUBLIC_SUPPORT_TURNSTILE_SITE_KEY} /> : undefined}
            >
                {children}
            </AppShell> : <TinyAdzShell mode={tinyAdzMode} adsense={adsense} navItem={defaultNavItem} categoryNavItem={categoryNavItem}>
                {children}
            </TinyAdzShell>}
            <ServiceWorkerRegister />
            <WebVitals />
            <VercelWebAnalytics />
        </ThemeProvider>
        </body>
        </html>
    )
}

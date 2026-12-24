import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./global.css";

export const metadata: Metadata = {
    title: "iworkhere.space Observability",
    robots: { index: false, follow: false, noarchive: true },
};
// Every document is rendered per request, so each one carries its own nonce (src/proxy.ts).
export const dynamic = "force-dynamic";
export default function RootLayout({ children }: { children: ReactNode }) {
    return <html lang="en"><body><a className="skip" href="#main">Skip to dashboard</a>{children}</body></html>;
}

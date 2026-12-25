import type { ReactNode } from "react";

// Every page is rendered per request, so each one carries its own nonce (src/proxy.ts).
export const dynamic = "force-dynamic";

export default function Layout({ children }: { children: ReactNode }) {
    return <html lang="en"><body>{children}</body></html>;
}

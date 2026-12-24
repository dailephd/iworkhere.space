import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { chromium } from "@playwright/test";

const runId = `dashboard-runtime-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
const report = path.resolve("test-report", runId);
mkdirSync(report, { recursive: true });

// Independently written expectation of the v0.6.1 M2/M2-R1 (DEF-02) response security headers.
// "'nonce'" stands for the request-specific nonce after its format is checked.
const NONCE_SOURCE = /'nonce-([A-Za-z0-9+/]{22}==)'/;
const EXPECTED_POLICY: Record<string, string> = {
    "default-src": "'self'", "script-src": "'self' 'nonce'", "style-src": "'self' 'unsafe-inline'",
    "img-src": "'self'", "font-src": "'self'", "connect-src": "'self'", "worker-src": "'none'", "frame-src": "'none'",
    "object-src": "'none'", "base-uri": "'self'", "form-action": "'self'", "frame-ancestors": "'none'", "manifest-src": "'self'",
};
const RESOURCE_POLICY: Record<string, string> = { "default-src": "'none'", "frame-ancestors": "'none'" };
const DISABLED_FEATURE = ["bluetooth", "camera", "display-capture", "geolocation", "hid", "microphone", "midi", "payment", "serial", "usb", "xr-spatial-tracking"];

function assertSecurityHeaders(response: Response, label: string, expectedPolicy: Record<string, string> = EXPECTED_POLICY): void {
    const policy = (response.headers.get("content-security-policy") ?? "").replace(NONCE_SOURCE, "'nonce'");
    if (response.headers.get("content-security-policy-report-only") !== null) throw new Error(`${label}: unexpected report-only policy`);
    const directive: Record<string, string> = {};
    for (const part of policy.split(";").map(item => item.trim()).filter(Boolean)) {
        const [name, ...source] = part.split(/\s+/);
        if (name in directive) throw new Error(`${label}: duplicate directive ${name}`);
        directive[name] = source.join(" ");
    }
    const sorted = (value: Record<string, string>) => JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
    if (sorted(directive) !== sorted(expectedPolicy)) throw new Error(`${label}: unexpected policy ${policy}`);
    const exact: [string, string][] = [["x-content-type-options", "nosniff"], ["x-frame-options", "DENY"], ["referrer-policy", "same-origin"], ["x-robots-tag", "noindex, nofollow, noarchive"]];
    for (const [name, value] of exact) if (response.headers.get(name) !== value) throw new Error(`${label}: ${name} is ${response.headers.get(name)}`);
    const feature = (response.headers.get("permissions-policy") ?? "").split(",").map(item => item.trim());
    if (JSON.stringify(feature.map(item => item.split("=")[0]).sort()) !== JSON.stringify(DISABLED_FEATURE) || feature.some(item => !item.endsWith("=()"))) {
        throw new Error(`${label}: unexpected permissions policy`);
    }
}

async function smoke(): Promise<void> {
    const portServer = createServer();
    await new Promise<void>(resolve => portServer.listen(0, "127.0.0.1", resolve));
    const address = portServer.address();
    if (!address || typeof address === "string") throw new Error("Failed to reserve runtime port");
    const port = address.port;
    await new Promise<void>(resolve => portServer.close(() => resolve()));
    const env: NodeJS.ProcessEnv = { ...process.env, OBSERVABILITY_DASHBOARD_DATABASE_URL: "", NEXT_TELEMETRY_DISABLED: "1" };
    const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { env, windowsHide: true, shell: false, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", chunk => { output += chunk.toString(); });
    child.stderr.on("data", chunk => { output += chunk.toString(); });
    const closed = new Promise<void>(resolve => child.once("close", () => resolve()));
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
        const url = `http://127.0.0.1:${port}/`;
        let ready = false;
        for (let attempt = 0; attempt < 60; attempt++) {
            try { await fetch(url); ready = true; break; } catch { /* Only this local server. */ }
            if (child.exitCode !== null) throw new Error("Dashboard runtime exited before ready");
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        if (!ready) throw new Error("Dashboard runtime did not become ready");
        const response = await fetch(url);
        if (response.status !== 500) throw new Error(`Unconfigured dashboard must return 500, received ${response.status}`);
        if (response.headers.get("x-robots-tag") !== "noindex, nofollow, noarchive") throw new Error("Missing crawler response header");
        const html = await response.text();
        if (!html.includes('name="robots" content="noindex, nofollow, noarchive"')) throw new Error("Missing crawler metadata");
        assertSecurityHeaders(response, "document");
        if (/\bpublic\b/.test(response.headers.get("cache-control") ?? "")) throw new Error("Dashboard document must not be publicly cacheable");
        // Two independent documents carry different nonces, and every script carries its own document's nonce.
        const second = await fetch(url);
        const secondHtml = await second.text();
        const nonce = [response, second].map(item => NONCE_SOURCE.exec(item.headers.get("content-security-policy") ?? "")?.[1]);
        if (!nonce[0] || !nonce[1] || nonce[0] === nonce[1]) throw new Error("Documents must carry distinct request nonces");
        for (const [index, body] of [html, secondHtml].entries()) {
            const tag = [...body.matchAll(/<script\b[^>]*>/g)].map(match => match[0]);
            if (!tag.length || tag.some(item => !item.includes(`nonce="${nonce[index]}"`))) throw new Error("Every script must carry the document nonce");
        }
        const script = html.match(/\/_next\/static\/[^"']+\.js/)?.[0];
        if (!script) throw new Error("Dashboard document references no static script");
        const asset = await fetch(new URL(script, url));
        if (asset.status !== 200 || !(asset.headers.get("content-type") ?? "").startsWith("application/javascript")) throw new Error("Static script type changed");
        assertSecurityHeaders(asset, "static script", RESOURCE_POLICY);
        const missing = await fetch(new URL("/missing-dashboard-route", url));
        if (missing.status !== 404) throw new Error(`Missing route must return 404, received ${missing.status}`);
        assertSecurityHeaders(missing, "missing route");
        browser = await chromium.launch({ headless: true });
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
        const browserFailure: string[] = [];
        page.on("console", message => { if (message.type() === "error") browserFailure.push(message.text()); });
        page.on("pageerror", error => browserFailure.push(error.message));
        await page.addInitScript(() => document.addEventListener("securitypolicyviolation", event => console.error(`CSP violation ${event.effectiveDirective} ${event.blockedURI}`)));
        await page.goto(url);
        await page.getByRole("heading", { name: "Dashboard unavailable" }).waitFor();
        if (await page.getByRole("heading", { name: "Overview", exact: true }).count()) throw new Error("Unconfigured dashboard rendered metrics");
        // The unconfigured page is a deliberate server error: the browser logs the 500 and React forwards
        // the server-rendering error to the client as production error #441. Anything else, including any
        // policy violation, is a failure.
        const unexpected = browserFailure.filter(text => !/status of 500/.test(text) && !/Minified React error #441;/.test(text));
        if (unexpected.length) throw new Error(`Browser errors under the response policy: ${unexpected.join(" | ")}`);
        // Negative control: an injected inline script without the nonce never runs (violation expected).
        const injected = await page.evaluate(() => new Promise<{ ran: boolean; violation: string[] }>(resolve => {
            const violation: string[] = [];
            document.addEventListener("securitypolicyviolation", event => violation.push(event.effectiveDirective));
            setTimeout(() => {
                const element = document.createElement("script");
                element.textContent = "window.__injected = true;";
                document.body.append(element);
                setTimeout(() => resolve({ ran: (window as unknown as { __injected?: boolean }).__injected === true, violation }), 200);
            }, 0);
        }));
        if (injected.ran || !injected.violation.includes("script-src-elem")) throw new Error("Injected inline script must be blocked by the document policy");
        await page.screenshot({ path: path.join(report, "missing-configuration.png"), fullPage: true });
        writeFileSync(path.join(report, "summary.json"), JSON.stringify({ runId, passed: true, status: response.status, securityHeaders: "verified", documentNonce: "distinct-and-enforced", productionDatabaseUsed: false }, null, 2));
    } finally {
        await browser?.close();
        child.kill();
        await closed;
        writeFileSync(path.join(report, "server.log"), output);
    }
    process.stdout.write(`DASHBOARD_RUNTIME_RUN_ID: ${runId}\nReport: ${report}\n`);
}
smoke().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });

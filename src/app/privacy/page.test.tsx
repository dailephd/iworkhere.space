import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrivacyPage, { metadata } from "./page";

describe("public privacy policy", () => {
    it("uses the canonical page metadata and a semantic heading hierarchy", () => {
        expect(metadata.title).toBe("Privacy Policy - iworkhere");
        expect(metadata.description).toContain("diagnostics");
        expect(metadata.alternates).toEqual({ canonical: "https://iworkhere.space/privacy" });
        const html = renderToStaticMarkup(<PrivacyPage />);
        expect(html.match(/<h1\b/g)).toHaveLength(1);
        expect(html).toContain(">Privacy Policy</h1>");
        expect(html.match(/<h2\b/g)).toHaveLength(8);
        expect(html).not.toContain("<h3");
    });

    it("discloses conditional advertising cookies, prior visits, personalization and choices", () => {
        const html = renderToStaticMarkup(<PrivacyPage />);
        for (const text of ["currently disabled", "Third-party vendors, including Google", "advertising cookies", "prior visits", "personalize ads", "does not collect consent", "Google-certified"]) expect(html).toContain(text);
        expect(html).toContain('href="https://adssettings.google.com/"');
        expect(html).toContain('href="https://www.aboutads.info/"');
    });

    it("describes the bounded telemetry, diagnostic, storage and URL-sharing contracts", () => {
        const html = renderToStaticMarkup(<PrivacyPage />);
        for (const text of ["internal use", "stack traces", "Neon", "90 days", "30 days", "indefinitely", "Vercel Web Analytics", "query strings and fragments", "including IP addresses", "recently used tool names", "calculator", "unprocessed records"]) expect(html).toContain(text);
        expect(html).not.toContain("No data is collected");
        expect(html).not.toContain("IP addresses are never processed");
    });

    it("discloses voluntary problem reports, their separation, providers and pending retention", () => {
        const html = renderToStaticMarkup(<PrivacyPage />);
        for (const text of ["Problem reports and suggestions", "agree to follow-up", "separately in Neon", "private GitHub issue", "Neither includes your description or email address", "Resend", "Cloudflare Turnstile", "180 days", "90 days of our last correspondence", "not yet in effect"]) expect(html).toContain(text);
        expect(html).toContain('href="https://www.cloudflare.com/privacypolicy/"');
        expect(html).toContain('href="https://resend.com/legal/privacy-policy"');
    });
    it("discloses Contact Us as a voluntary, non-anonymous email path separate from reports and telemetry", () => {
        const html = renderToStaticMarkup(<PrivacyPage />);
        for (const text of ["Contact Us messages", "email address, a title and your message", "Resend", "reply address", "stays out of analytics, diagnostic logs, GitHub and the problem-report database", "no deletion schedule", "delivery records"]) expect(html).toContain(text);
    });
    it("discloses that the offline cache excludes query-bearing requests and no longer claims URL parameters are cached", () => {
        const html = renderToStaticMarkup(<PrivacyPage />);
        expect(html).toContain("offline copies");
        expect(html).toContain("excludes requests that include query strings");
        expect(html).not.toContain("cached page addresses can include URL parameters");
        expect(html).toContain("save the address in its history or send it to the server");
    });
});
describe("privacy in-page navigation (AUD-034)", () => {
    const html = renderToStaticMarkup(<PrivacyPage />);
    const nav = html.match(/<nav aria-label="On this page"[\s\S]*?<\/nav>/)![0];
    const target = [...nav.matchAll(/href="#([^"]+)"/g)].map((one) => one[1]);

    it("lists every H2 section once, in page order, in a labelled navigation landmark", () => {
        const heading = [...html.matchAll(/<h2 id="([^"]+)"[^>]*>([^<]+)<\/h2>/g)].map((one) => ({ id: one[1], title: one[2] }));
        expect(heading).toHaveLength(8);
        expect(target).toEqual(heading.map((one) => one.id));
        expect(new Set(target).size).toBe(target.length);
        for (const one of heading) expect(nav).toContain(`>${one.title}</a>`);
        expect(html.match(/<nav\b/g)).toHaveLength(1);
    });

    it("gives every target a stable id, fixed-header clearance and focusability, and keeps all policy paragraphs and links", () => {
        for (const id of target) {
            expect(html.match(new RegExp(`id="${id}"`, "g")), id).toHaveLength(1);
            const open = html.match(new RegExp(`<h2 id="${id}"[^>]*>`))![0];
            expect(open).toContain('tabindex="-1"');
            expect(open).toContain("scroll-mt-24");
        }
        expect(html.match(/<section\b/g)).toHaveLength(8);
        expect(html).toContain("web beacons, IP addresses and other identifiers");
        expect(html).toContain('href="https://policies.google.com/technologies/partner-sites"');
        expect(html).not.toMatch(/Owner activity|owner-activity-description|type="checkbox"|\/api\/(metric|log)/i);
        expect(html).toContain("dailephd LLC");
        expect(html).toContain('href="/contact"');
        for (const url of ["https://www.cloudflare.com/privacypolicy/", "https://resend.com/legal/privacy-policy", "https://vercel.com/legal/privacy-policy", "https://neon.com/privacy-policy", "https://adssettings.google.com/", "https://www.aboutads.info/"]) expect(html).toContain(`href="${url}"`);
    });
});

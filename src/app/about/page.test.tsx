/** @vitest-environment jsdom */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AboutPage, { metadata } from "./page";

const approvedHeading = ["Finding a tool", "Working in your browser", "About the publisher"];

describe("about page", () => {
    const html = renderToStaticMarkup(<AboutPage />);
    const page = new DOMParser().parseFromString(html, "text/html");

    it("explains local processing without duplicating paragraphs", () => {
        const paragraph = [...page.querySelectorAll("p")].map(element => element.textContent);
        expect(new Set(paragraph).size).toBe(paragraph.length);
        expect(paragraph.some(text => /process files on your device.*calculator.*shareable URL/.test(text ?? ""))).toBe(true);
    });

    it("has one article, exactly one H1 and exactly the three approved H2 headings in order", () => {
        expect(html.match(/<article\b/g)).toHaveLength(1);
        expect([...page.querySelectorAll("h1")].map(element => element.textContent)).toEqual(["About iworkhere.space"]);
        expect([...page.querySelectorAll("h2")].map(element => element.textContent)).toEqual(approvedHeading);
        expect(html).not.toContain("<h3");
    });

    it("links to the HEIC decoder licenses and existing routes with the shared focus style", () => {
        const link = [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/g)].map(match => ({ text: match[2], href: /href="([^"]*)"/.exec(match[1])?.[1], attribute: match[1] }));
        expect(link.map(({ text, href }) => ({ text, href }))).toEqual([
            { text: "All tools", href: "/discover" },
            { text: "HEIC decoder licenses", href: "/licenses/heic-to-1.5.2-rebuild.2/NOTICE.txt" },
            { text: "Privacy Policy", href: "/privacy" },
            { text: "contact us", href: "/contact" },
        ]);
        for (const { attribute } of link) expect(attribute).toContain("focus-visible:outline");
    });

    it("identifies the product and the publisher", () => {
        expect(html).toContain("iworkhere.space");
        expect(html).toContain("dailephd LLC");
    });

    it("keeps none of the obsolete sections or dynamic content", () => {
        for (const heading of ["Who publishes it", "What the tools do", "How it is maintained", "Limits", "Release history", "Contact and privacy"]) expect(html, heading).not.toContain(heading);
        expect(html).not.toMatch(/v0\.\d+\.\d+/);
        expect(html).not.toMatch(/\d+ tools in \d+ categories/);
        expect(html).not.toMatch(/type checking|linting|unit tests|browser tests|production-container/i);
        expect(html).not.toMatch(/<ul|<li/);
    });

    it("shows no private address, advertising frame, script or form", () => {
        expect(html).not.toContain("@");
        expect(html).not.toMatch(/Advertisement|adsbygoogle|<script|<form|<button|<input/);
    });

    it("keeps the canonical page metadata and updates the description", () => {
        expect(metadata.title).toBe("About - iworkhere");
        expect(metadata.description).toBe("Learn about iworkhere.space, its browser-based tools for files and data, local processing, and the company behind the site.");
        expect(metadata.alternates).toEqual({ canonical: "https://iworkhere.space/about" });
        expect(metadata.openGraph).toMatchObject({ url: "https://iworkhere.space/about", title: "About — iworkhere.space" });
    });
});

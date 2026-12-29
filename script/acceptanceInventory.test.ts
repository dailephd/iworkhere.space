import { describe, expect, it } from "vitest";
import sitemap from "../src/app/sitemap";
import { buildToolMetadata } from "../src/lib/seo";
import { getAllTaskGuide } from "../src/module/content/taskGuide";
import { GUIDE_ROOT_NODE_ID, getAllGuideNode, getGuideNode } from "../src/module/content/toolFinder";
import { listColorModes, listPalettes } from "../src/module/theme/themeRegistry";
import { getAllTool, getAvailableCategory } from "../src/module/tool/metadata";
import { getAllValueExample } from "../src/module/tool/valueExamples";
import { getAllOperationalWorkflow } from "../src/module/workflow/registry";
import { missingResourceRobotsViolation } from "../test/e2e/support/robots";
import {
    AD_INELIGIBLE_TOOL_SLUG, CATEGORY_ID, GUIDE_ROOT_CHOICE, LEGACY_REDIRECT, PUBLIC_PAGE_TITLE, PUBLIC_PATH,
    RESOLVED_APPEARANCE, TOOL_SLUG, VALUE_EXAMPLE_TOOL_SLUG, WORKFLOW_SLUG,
} from "../test/acceptance/inventory";

// v0.6.1 M6 (DEF-16): production owners are judged against the hand-written inventory, never the other way round.
const sorted = (value: readonly string[]) => [...value].sort();

interface RegisteredIdentity { slug: string; canonicalPath: string; title: string }

/** Every way the registered utilities can differ from the inventory. */
function registrationViolation(registered: readonly RegisteredIdentity[]): string[] {
    const slug = registered.map(value => value.slug);
    return [
        ...TOOL_SLUG.filter(value => !slug.includes(value)).map(value => `missing utility ${value}`),
        ...slug.filter(value => !TOOL_SLUG.includes(value)).map(value => `unexpected utility ${value}`),
        ...slug.filter((value, index) => slug.indexOf(value) !== index).map(value => `duplicate utility ${value}`),
        ...registered.filter(value => value.canonicalPath !== `/tool/${value.slug}`).map(value => `wrong canonical route ${value.slug} ${value.canonicalPath}`),
        ...registered.filter(value => TOOL_SLUG.includes(value.slug) && value.title !== PUBLIC_PAGE_TITLE[`/tool/${value.slug}`]).map(value => `wrong title ${value.slug}`),
    ];
}

const registered: RegisteredIdentity[] = getAllTool().map(tool => ({
    slug: tool.slug, canonicalPath: tool.seo.canonicalPath, title: String(buildToolMetadata(tool.seo).title),
}));

describe("acceptance inventory", () => {
    it("has unique titles for the canonical routes", () => {
        expect(new Set(Object.values(PUBLIC_PAGE_TITLE)).size).toBe(PUBLIC_PATH.length);
    });

    it("matches the registered utilities, categories and workflows", () => {
        expect(registrationViolation(registered)).toEqual([]);
        expect(sorted(getAvailableCategory())).toEqual(sorted(CATEGORY_ID));
        expect(sorted(getAllOperationalWorkflow().map(workflow => workflow.slug))).toEqual(sorted(WORKFLOW_SLUG));
    });

    it("matches the published sitemap and lists no redirect source", () => {
        const path = sitemap().map(entry => new URL(entry.url).pathname);
        expect(sorted(path)).toEqual(sorted(PUBLIC_PATH));
        for (const [source, target] of Object.entries(LEGACY_REDIRECT)) {
            expect(path, source).not.toContain(source);
            expect(PUBLIC_PATH, target).toContain(target);
        }
        expect(sorted(getAllTaskGuide().map(guide => `/guide/${guide.slug}`))).toEqual(sorted(Object.keys(LEGACY_REDIRECT).filter(source => source.startsWith("/guide/"))));
    });

    it("matches the advertising-ineligible utilities and the file-value examples", () => {
        expect(sorted(getAllTool().filter(tool => tool.adsEligible === false).map(tool => tool.slug))).toEqual(sorted(AD_INELIGIBLE_TOOL_SLUG));
        expect(sorted(getAllValueExample().map(example => example.toolId))).toEqual(sorted(VALUE_EXAMPLE_TOOL_SLUG));
    });

    it("matches the Guide decision graph: every utility and workflow is recommended and reachable", () => {
        const root = getGuideNode(GUIDE_ROOT_NODE_ID)!;
        expect(root.kind === "question" && root.choice.map(choice => choice.id)).toEqual(GUIDE_ROOT_CHOICE);
        const reached = new Set<string>();
        const visit = (id: string) => {
            if (reached.has(id)) return;
            reached.add(id);
            const node = getGuideNode(id);
            expect(node, id).toBeDefined();
            if (node?.kind === "question") node.choice.forEach(choice => visit(choice.nextNodeId));
        };
        visit(GUIDE_ROOT_NODE_ID);
        expect(getAllGuideNode().filter(node => !reached.has(node.id))).toEqual([]);
        const recommendation = getAllGuideNode().filter(node => node.kind === "recommendation");
        const target = recommendation.map(node => node.target);
        const toolIdToSlug = new Map(getAllTool().map(tool => [tool.id, tool.slug]));
        const imageConverterNode = recommendation.filter(node =>
            node.target.kind === "tool" && toolIdToSlug.get(node.target.toolId) === "image-converter");
        expect(sorted(imageConverterNode.map(node => node.id))).toEqual(sorted([
            "recommend-tool-image-converter",
            "recommend-tool-image-converter-extended-formats",
            "recommend-tool-image-converter-extract-animation-frames",
            "recommend-tool-image-converter-create-animation",
            "recommend-tool-image-converter-convert-animation",
            "recommend-tool-image-converter-edit-animation",
            "recommend-tool-image-converter-mp4-to-gif",
            "recommend-tool-image-converter-extract-tiff-pages",
            "recommend-tool-image-converter-create-tiff",
        ]));
        const otherToolSlug = target.flatMap(value => {
            if (value.kind !== "tool") return [];
            const slug = toolIdToSlug.get(value.toolId);
            expect(slug, value.toolId).toBeDefined();
            return slug === "image-converter" ? [] : [slug!];
        });
        expect(sorted(otherToolSlug)).toEqual(sorted(TOOL_SLUG.filter(slug => slug !== "image-converter")));
        expect(sorted(target.flatMap(value => value.kind === "workflow" ? [value.workflowSlug] : []))).toEqual(sorted(WORKFLOW_SLUG));
    });

    it("matches the resolved appearances", () => {
        const mode = listColorModes().map(value => value.id).filter(id => id !== "system");
        const resolved = listPalettes().flatMap(palette => palette.id === "onedark" ? ["onedark-dark"] : mode.map(value => `${palette.id}-${value}`));
        expect(sorted(resolved)).toEqual(sorted(RESOLVED_APPEARANCE));
    });
});

describe("acceptance negative controls", () => {
    const [first, ...rest] = registered;

    it("rejects a missing, an unexpected and a duplicated registration", () => {
        expect(registrationViolation(rest)).toEqual([`missing utility ${first.slug}`]);
        expect(registrationViolation([...registered, { slug: "new-tool", canonicalPath: "/tool/new-tool", title: "New" }])).toEqual(["unexpected utility new-tool"]);
        expect(registrationViolation([...registered, first])).toEqual([`duplicate utility ${first.slug}`]);
    });

    it("rejects an incorrect canonical route identity or title", () => {
        expect(registrationViolation([{ ...first, canonicalPath: `/tools/${first.slug}` }, ...rest])).toEqual([`wrong canonical route ${first.slug} /tools/${first.slug}`]);
        expect(registrationViolation([{ ...first, title: "Other" }, ...rest])).toEqual([`wrong title ${first.slug}`]);
    });

    it("rejects conflicting robots directives on a missing resource", () => {
        expect(missingResourceRobotsViolation(["noindex, nofollow"])).toEqual([]);
        expect(missingResourceRobotsViolation(["noindex, nofollow", "index, follow"])).not.toEqual([]);
    });
});

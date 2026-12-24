import type { MetadataRoute } from "next";
import { canonicalUrl } from "@/lib/seo";
import { getAllTool, getAvailableCategory } from "@/module/tool/metadata";
import { getAllOperationalWorkflow } from "@/module/workflow/registry";

export default function sitemap(): MetadataRoute.Sitemap {
    return [
        { url: canonicalUrl("/") },
        { url: canonicalUrl("/discover") },
        { url: canonicalUrl("/privacy") },
        { url: canonicalUrl("/about") },
        { url: canonicalUrl("/contact") },
        ...getAllTool().map(tool => ({ url: canonicalUrl(tool.seo.canonicalPath) })),
        ...getAvailableCategory().map(category => ({ url: canonicalUrl(`/category/${category}`) })),
        { url: canonicalUrl("/workflows") },
        ...getAllOperationalWorkflow().map(workflow => ({ url: canonicalUrl(workflow.canonicalPath) })),
        { url: canonicalUrl("/guide") },
    ];
}

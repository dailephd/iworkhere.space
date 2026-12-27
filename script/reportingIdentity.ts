import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getAllTool, getAvailableCategory } from "../src/module/tool/metadata";
import { getAllOperationalWorkflow } from "../src/module/workflow/registry";

interface DashboardCatalogEntry {
    id: string;
    name: string;
    type: string;
    supported: string[];
}

/** Project current registry labels while preserving Dashboard metric support by subject identity. */
export function projectDashboardCatalog(catalog: readonly DashboardCatalogEntry[]) {
    const canonical = [
        ...getAllTool().map(({ id, name }) => ({ id, name, type: "tool" })),
        ...getAllOperationalWorkflow().map(({ slug, title }) => ({ id: slug, name: title, type: "workflow" })),
    ].sort((a, b) => a.id.localeCompare(b.id));
    const support = new Map<string, string[]>();
    for (const entry of catalog) {
        const key = `${entry.type}:${entry.id}`;
        if (support.has(key)) throw new Error(`Duplicate Dashboard catalog subject ${key}`);
        support.set(key, entry.supported);
    }
    const projected = canonical.map(entry => {
        const key = `${entry.type}:${entry.id}`;
        const supported = support.get(key);
        if (!supported) throw new Error(`Missing Dashboard metric support for ${key}`);
        support.delete(key);
        return { ...entry, supported };
    });
    if (support.size) throw new Error(`Orphan Dashboard catalog subjects: ${[...support.keys()].join(", ")}`);
    return projected;
}

/** Build-time projection only. No UI or registry imports in the standalone reader. */
export function reportingIdentity() {
    const tool = getAllTool().map(item => ({ id: item.id, route: item.seo.canonicalPath })).sort((a, b) => a.id.localeCompare(b.id));
    function staticRoute(directory: string, segment: string[]): string[] {
        const entry = readdirSync(directory, { withFileTypes: true });
        const own = entry.some(item => item.isFile() && item.name === "page.tsx") ? ["/" + segment.join("/")] : [];
        return [...own, ...entry.filter(item => item.isDirectory() && !item.name.startsWith("[")).flatMap(item => staticRoute(path.join(directory, item.name), [...segment, item.name]))];
    }
    const route = [...new Set([...staticRoute(path.resolve("src/app"), []), ...tool.map(item => item.route),
        ...getAvailableCategory().map(id => `/category/${id}`), ...getAllOperationalWorkflow().map(item => item.canonicalPath)])].sort();
    if (tool.some(item => !/^[a-z0-9-]{1,128}$/.test(item.id)) || route.some(item => item.length > 256 || !/^\/(?:[a-zA-Z0-9/_-]*)$/.test(item) || item.startsWith("//"))) {
        throw new Error("Invalid canonical reporting identity");
    }
    return { tool, route };
}
if (process.argv.includes("--write-reporting-identity")) {
    const dashboardCatalogPath = "dashboard/src/lib/dashboardCatalog.json";
    const dashboardCatalog = JSON.parse(readFileSync(dashboardCatalogPath, "utf8")) as DashboardCatalogEntry[];
    const catalog = projectDashboardCatalog(dashboardCatalog);
    writeFileSync("dashboard/src/lib/reportingIdentity.json", JSON.stringify(reportingIdentity(), null, 2) + "\n");
    writeFileSync(dashboardCatalogPath, "[\r\n" + catalog.map(entry => "    " + JSON.stringify(entry)).join(",\r\n") + "\r\n]\r\n");
}

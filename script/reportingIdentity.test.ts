import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { projectDashboardCatalog, reportingIdentity } from "./reportingIdentity";

const catalog = JSON.parse(readFileSync("dashboard/src/lib/dashboardCatalog.json", "utf8")) as ReturnType<typeof projectDashboardCatalog>;

it("keeps the standalone reporting identity artifact equal to canonical metadata", () => {
    expect(JSON.parse(readFileSync("dashboard/src/lib/reportingIdentity.json", "utf8"))).toEqual(reportingIdentity());
});

it("keeps Dashboard and Reporting subject identities aligned with the registries", () => {
    expect(catalog).toEqual(projectDashboardCatalog(catalog));
    expect(catalog.filter(item => item.type === "tool").map(item => item.id)).toEqual(reportingIdentity().tool.map(item => item.id));
});

it("reprojects a renamed tool without changing its identity or metric support", () => {
    const [first, ...rest] = catalog;
    expect(projectDashboardCatalog([{ ...first, name: "Previous label" }, ...rest])).toEqual(catalog);
});

it("rejects missing and orphan subjects and inconsistent subject identities", () => {
    const [first, ...rest] = catalog;
    expect(() => projectDashboardCatalog(rest)).toThrow("Missing Dashboard metric support");
    expect(() => projectDashboardCatalog([...catalog, { ...first, id: "unknown-test-subject" }])).toThrow("Orphan Dashboard catalog subjects");
    expect(() => projectDashboardCatalog([{ ...first, type: "workflow" }, ...rest])).toThrow("Missing Dashboard metric support");
    expect(() => projectDashboardCatalog([...catalog, first])).toThrow("Duplicate Dashboard catalog subject");
});

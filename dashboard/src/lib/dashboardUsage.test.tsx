import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DashboardView } from "../component/DashboardView";
import { dashboardModel, measurementCoverageFromRow } from "./model";
import { dashboardSelection, dashboardHref } from "./dashboardSelection";
import { dashboardUsageFixture } from "./dashboardUsage.fixture";
import { rangePlan } from "./range";
import { usageModel } from "./usageModel";
import { assessReportingHealth } from "./reportingHealth";
import { unavailableVercel } from "./externalAnalytics";
import catalog from "./dashboardCatalog.json";
import { tool_definition_list } from "../../../src/module/tool/registry";
import { getAllOperationalWorkflow } from "../../../src/module/workflow/registry";

const plan = rangePlan("30d", new Date("2026-12-19T11:00:00Z"));
const fixture = dashboardUsageFixture(plan);
const mixed = measurementCoverageFromRow(plan, fixture.coverage);

describe("candidate Dashboard fixture", () => {
    it("validates URL selections, preserves shared filters and caps pagination", () => {
        expect(dashboardSelection({ view: "unknown", range: ["7d"], traffic: "owner", page: "200", subject: "", sort: "id" }))
            .toEqual({ view: "overview", range: "30d", traffic: "external", sort: "opens", subject: "all", page: 1 });
        const selection = dashboardSelection({ view: "tools", range: "90d", traffic: "unknown", page: "2", sort: "legacy" });
        expect(dashboardHref(selection, { view: "quality" })).toBe("?view=quality&range=90d&traffic=unknown&sort=legacy&subject=all&page=1");
    });

    it("reconciles traffic classes while separating initial entries and job outcomes", () => {
        const all = usageModel(fixture.measurement, mixed, plan, dashboardSelection({ traffic: "all" }));
        expect(all.traffic).toEqual({ external: 19, internal: 7, automated: 6, unknown: 7 });
        expect(all.observed).toBe(39);
        expect(all.count).toMatchObject({ navigation: 5, entries: 3, workflowOpens: 3, attempts: 2, successes: 1, failures: 1, legacy: 7 });
        expect(all.entryRoute).toEqual([{ name: "/", count: 3 }]);
        for (const [traffic, count] of [["external", 4], ["internal", 7], ["automated", 6]] as const) {
            expect(usageModel(fixture.measurement, mixed, plan, dashboardSelection({ traffic })).count.toolOpens).toBe(count);
        }
        const legacy = usageModel(fixture.measurement.filter(row => row.measurement_version === 1), mixed, plan, dashboardSelection({ traffic: "unknown", sort: "legacy" }));
        expect(legacy.count).toMatchObject({ legacy: 7, successes: null, calculations: null });
        expect(legacy.subject.some(row => row.name === "Unknown tool identity" && row.metric.legacy === 7)).toBe(true);
    });

    it("uses all canonical subject names, stable identity ties, paging and explicit unsupported actions", () => {
        expect(catalog.filter(s => s.type === "tool").map(s => [s.id, s.name]).sort())
            .toEqual(tool_definition_list.map(s => [s.id, s.name]).sort());
        expect(catalog.filter(s => s.type === "workflow").map(s => [s.id, s.name]).sort())
            .toEqual(getAllOperationalWorkflow().map(s => [s.slug, s.title]).sort());
        const make = (page: string, subject = "all") => usageModel([], mixed, plan, dashboardSelection({ view: "tools", subject, page }));
        const first = make("1"), second = make("99");
        expect([first.subjectCount, first.subject.length, second.page, second.subject.length]).toEqual([49, 25, 2, 24]);
        const ids = [...first.subject, ...second.subject].map(x => x.id);
        expect(ids).toEqual([...ids].sort());
        expect(make("1", "workflows").subject.every(row => row.metric.legacy === "N/A" && row.metric.calculations === "N/A")).toBe(true);
    });

    it("renders observed zero, mixed eras, missing rollups and independent partial evidence", () => {
        const render = (view: string, values = mixed, rows = fixture.measurement, provider = fixture.provider) => {
            const selection = dashboardSelection({ view });
            return renderToStaticMarkup(<DashboardView plan={plan} model={dashboardModel(fixture.database, plan)}
                selection={selection} usage={usageModel(rows, values, plan, selection)} coverage={values} provider={provider} />);
        };
        const zero = measurementCoverageFromRow(plan, {
            ...fixture.coverage, missing_completed_days: "0", pending_grace_days: "0", version1_count: "0", version2_count: "0",
            oldest_v2_raw_receipt: null, newest_v2_raw_receipt: null,
        }, plan.start);
        expect(render("overview", zero, [])).toMatch(/Navigation events<\/h3><p>0<\/p>/);
        expect(render("overview", measurementCoverageFromRow(plan, null), [])).toMatch(/Navigation events<\/h3><p>Unavailable<\/p>/);
        const overview = render("overview");
        expect(overview).toContain("The interval contains legacy and version 2 activity.");
        expect(overview).toContain("View chart counts");
        expect(overview).toContain("Missing / mismatched UTC days");
        const acquisition = render("acquisition");
        expect(acquisition).toContain("Vercel-reported visitors</dt><dd>Unavailable");
        expect(acquisition).toContain("Page views</dt><dd>13");
        expect(acquisition).toContain("Referrer hostnames · partial evidence");
        expect(acquisition).toContain("Authorized property access has not been established.");
        expect(render("quality")).toContain("Production measurement cutover is unverified.");
        expect(render("acquisition", mixed, fixture.measurement, unavailableVercel(new Date(plan.end), "disabled")))
            .toContain("The optional server reader is disabled.");
    });

    it("keeps global reliability and Web Vitals invariant while traffic changes", () => {
        const failed = assessReportingHealth(plan.end, null, {
            observedAt: plan.end, coverage: "partial", runtimeLogs: "unavailable", attempted: 3, accepted: 2, failed: 1, unresolved: 0, cron: "failed",
        });
        const model = dashboardModel(fixture.database, plan);
        const render = (traffic: string, health = failed) => renderToStaticMarkup(<DashboardView plan={plan} model={model}
            selection={dashboardSelection({ view: "reliability", traffic })} health={health} />);
        for (const traffic of ["external", "internal", "automated", "unknown", "all"]) {
            expect(render(traffic)).toContain("INGESTION AND ROLLUP UNHEALTHY");
            expect(render(traffic)).toContain("1,420 ms");
            expect(render(traffic)).toContain("All traffic");
        }
        expect(render("external", assessReportingHealth(plan.end, null))).toContain("INSUFFICIENT EVIDENCE");
    });
});

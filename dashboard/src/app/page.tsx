import { Suspense } from "react";
import { DashboardView, type DashboardViewProp } from "../component/DashboardView";
import { loadDashboard } from "../lib/database.server";
import { dashboardModel } from "../lib/model";
import { rangePlan } from "../lib/range";
import { dashboardSelection } from "../lib/dashboardSelection";
import { usageModel } from "../lib/usageModel";
import { loadVercelAnalytics } from "../lib/vercelAnalytics.server";

export const dynamic = "force-dynamic";

async function WithIndependentAnalytics({ view }: { view: DashboardViewProp }) {
    return <DashboardView {...view} provider={await loadVercelAnalytics(new Date())} />;
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const selection = dashboardSelection(await searchParams);
    const now = new Date(), plan = rangePlan(selection.range, now);
    const data = await loadDashboard(plan);
    const view = { model: dashboardModel(data, plan), plan, selection, coverage: data.coverage,
        usage: usageModel(data.measurement, data.coverage, plan, selection), health: data.health, monitoring: data.monitoring };
    if (selection.view !== "acquisition" && selection.view !== "quality") return <DashboardView {...view} />;
    return <Suspense fallback={<DashboardView {...view} providerPending />}>
        <WithIndependentAnalytics view={view} />
    </Suspense>;
}

import { RANGE, type Range } from "./range";
import { trafficFilterList, type TrafficFilter } from "./aggregateQuery";

export const viewList = ["overview", "acquisition", "tools", "reliability", "quality"] as const;
export const subjectList = ["all", "tools", "workflows"] as const;
export const sortList = ["opens", "interactions", "attempts", "successes", "failures", "calculations", "copies", "downloads", "legacy"] as const;
export const SUBJECT_PAGE_SIZE = 25;

export interface DashboardSelection {
    view: typeof viewList[number];
    range: Range;
    traffic: TrafficFilter;
    sort: typeof sortList[number];
    subject: typeof subjectList[number];
    page: number;
}

function selected<T extends string>(input: unknown, allowed: readonly T[], fallback: T): T {
    return allowed.find(value => value === input) ?? fallback;
}

export function dashboardSelection(input: Record<string, unknown>): DashboardSelection {
    return {
        view: selected(input.view, viewList, "overview"),
        range: selected(input.range, RANGE, "30d"),
        traffic: selected(input.traffic, trafficFilterList, "external"),
        sort: selected(input.sort, sortList, "opens"),
        subject: selected(input.subject, subjectList, "all"),
        page: typeof input.page === "string" && /^[1-9][0-9]?$/.test(input.page) ? Number(input.page) : 1,
    };
}

export function dashboardHref(selection: DashboardSelection, change: Partial<DashboardSelection>): string {
    const next = { ...selection, page: 1, ...change };
    return "?" + new URLSearchParams({
        view: next.view, range: next.range, traffic: next.traffic, sort: next.sort,
        subject: next.subject, page: String(next.page),
    }).toString();
}

import catalog from "./dashboardCatalog.json";
import identity from "./reportingIdentity.json";
import { DASHBOARD_MEASUREMENT_ROW_CAP, trafficGroup, type TrafficFilter } from "./aggregateQuery";
import { sortList, SUBJECT_PAGE_SIZE, type DashboardSelection } from "./dashboardSelection";
import type { MeasurementCoverage, CountItem, SeriesPoint } from "./model";
import { binTime, type RangePlan } from "./range";
import { databaseCount } from "./reportingContract";

export interface MeasurementRow {
    pathname: string;
    tool_id: string | null;
    workflow_id: string | null;
    measurement_version: number;
    traffic_class: string;
    acquisition_category: string;
    initial_entry: boolean;
    measurement: string | null;
    count: string | number;
    bin: string;
    referrer_host: string;
    subject_type: "tool" | "workflow" | null;
}

type Sort = typeof sortList[number];
export type TrafficGroup = Exclude<TrafficFilter, "all">;
type Measure = number | null;
export type SubjectCell = Measure | "N/A";

export interface UsageCounts {
    navigation: Measure;
    entries: Measure;
    toolOpens: Measure;
    workflowOpens: Measure;
    interactions: Measure;
    attempts: Measure;
    successes: Measure;
    failures: Measure;
    calculations: Measure;
    copies: Measure;
    downloads: Measure;
    legacy: Measure;
}

export interface SubjectRow {
    id: string;
    name: string;
    type: "tool" | "workflow";
    metric: Record<Sort, SubjectCell>;
}

export const subjectMetric = {
    open: "opens", interaction: "interactions", attempt: "attempts", success: "successes", failure: "failures",
    calculation_ready: "calculations", clipboard_success: "copies", download_request: "downloads", legacy_execution: "legacy",
} as const;

export const acquisitionLabels = {
    search_referral: "Search referral",
    external_referral: "External referral",
    internal_referral: "Internal referral",
    no_referrer: "No referrer recorded",
    unknown: "Unknown",
};
export type Acquisition = keyof typeof acquisitionLabels;

export type UsageMeasurementRow = Pick<MeasurementRow, "pathname" | "tool_id" | "workflow_id" | "acquisition_category" | "initial_entry" | "measurement" | "count" | "subject_type">
    & Partial<Pick<MeasurementRow, "bin" | "referrer_host" | "traffic_class" | "measurement_version">>;
export interface RestrictedUsageEvidence { traffic: Record<TrafficGroup, number>; selectedVersion1: number }

export interface UsageModel {
    count: UsageCounts;
    traffic: Record<TrafficGroup, Measure>;
    observed: Measure;
    series: SeriesPoint[];
    acquisition: { name: string; count: Measure }[];
    entryRoute: CountItem[];
    route: CountItem[];
    referrer: CountItem[];
    subject: SubjectRow[];
    subjectCount: number;
    page: number;
    pageCount: number;
    detailUnavailable: boolean;
    lifecycle: Record<"tool" | "workflow", Record<Sort, Measure>>;
    acquisitionCount: Record<Acquisition, Measure>;
    observedSubject: SubjectRow[];
    routeCount: number;
    entryRouteCount: number;
}

const knownSubjects = new Map(catalog.map(value => [`${value.type}:${value.id}`, value]));
const knownRoutes = new Set(identity.route);
const dnsHostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

function metricFor(measurement: string | null): Sort | undefined {
    return measurement !== null && Object.hasOwn(subjectMetric, measurement)
        ? subjectMetric[measurement as keyof typeof subjectMetric] : undefined;
}

function ranked(map: Map<string, number>): CountItem[] {
    return Array.from(map, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 10);
}

function add(map: Map<string, number>, key: string, amount: number): void {
    map.set(key, (map.get(key) ?? 0) + amount);
}

export function usageModel(rows: UsageMeasurementRow[] | null, coverage: MeasurementCoverage, plan: RangePlan, selection: DashboardSelection, restricted?: RestrictedUsageEvidence): UsageModel {
    const detailUnavailable = rows === null || rows.length > DASHBOARD_MEASUREMENT_ROW_CAP;
    const traffic = restricted?.traffic ?? { external: 0, internal: 0, automated: 0, unknown: 0 };
    const count = { navigation: 0, entries: 0, toolOpens: 0, workflowOpens: 0, interactions: 0, attempts: 0,
        successes: 0, failures: 0, calculations: 0, copies: 0, downloads: 0, legacy: 0 };
    const acquisition: Record<Acquisition, number> = { search_referral: 0, external_referral: 0, internal_referral: 0, no_referrer: 0, unknown: 0 };
    const series = new Map<string, SeriesPoint>();
    const route = new Map<string, number>(), entryRoute = new Map<string, number>(), referrer = new Map<string, number>();
    const subjects = new Map<string, Partial<Record<Sort, number>>>();
    const lifecycleCount: Record<"tool" | "workflow", Partial<Record<Sort, number>>> = { tool: {}, workflow: {} };
    let selectedVersion1 = restricted?.selectedVersion1 ?? 0;
    let observed = restricted ? Object.values(traffic).reduce((total, amount) => total + amount, 0) : 0;
    for (const row of detailUnavailable ? [] : rows) {
        const amount = databaseCount(row.count);
        if (!restricted) {
            const group = trafficGroup(row.traffic_class ?? "unknown");
            traffic[group] += amount;
            observed += amount;
            if (selection.traffic !== "all" && selection.traffic !== group) continue;
            if (row.measurement_version === 1) selectedVersion1 += amount;
        }
        const pathname = knownRoutes.has(row.pathname) ? row.pathname : "Unknown route";
        let point: SeriesPoint | undefined;
        if (row.bin !== undefined) {
            const bin = binTime(row.bin, plan.granularity);
            point = series.get(bin) ?? { bin, count: 0, navigations: 0, executions: 0 };
            point.count += amount;
            series.set(bin, point);
        }
        if (row.measurement === "navigation") {
            count.navigation += amount;
            if (point) point.navigations += amount;
            add(route, pathname, amount);
            const hostname = row.referrer_host?.toLowerCase() ?? "";
            if (hostname.length <= 253 && dnsHostname.test(hostname)) add(referrer, hostname, amount);
            if (row.initial_entry) {
                count.entries += amount;
                add(entryRoute, pathname, amount);
                const category = Object.hasOwn(acquisitionLabels, row.acquisition_category) ? row.acquisition_category as Acquisition : "unknown";
                acquisition[category] += amount;
            }
        }
        const metric = metricFor(row.measurement);
        if (!metric || !row.subject_type) continue;
        const id = row.subject_type === "tool" ? row.tool_id : row.workflow_id;
        const key = knownSubjects.has(`${row.subject_type}:${id}`) ? `${row.subject_type}:${id}` : `${row.subject_type}:unknown`;
        const values = subjects.get(key) ?? {};
        values[metric] = (values[metric] ?? 0) + amount;
        subjects.set(key, values);
        const lifecycle = lifecycleCount[row.subject_type];
        lifecycle[metric] = (lifecycle[metric] ?? 0) + amount;
        if (metric === "opens") count[row.subject_type === "tool" ? "toolOpens" : "workflowOpens"] += amount;
        else {
            count[metric] += amount;
            if (metric === "successes" && point) point.executions += amount;
        }
    }
    const observedRange = !detailUnavailable && coverage.sourceStatus === "AVAILABLE";
    const modernZero = observedRange && coverage.version2Status === "AVAILABLE";
    const oldZero = observedRange && (selectedVersion1 > 0 || modernZero || selection.traffic === "all");
    const value = (n: number, zero: boolean): Measure => n > 0 || zero ? n : null;
    const legacyMeasure = (key: Sort, kind: "tool" | "workflow") => key === "legacy" || key === "opens" && kind === "tool";
    const subjectTotals = (kind: "tool" | "workflow") => Object.fromEntries(sortList.map(key => [key,
        value(lifecycleCount[kind][key] ?? 0, legacyMeasure(key, kind) ? oldZero : modernZero)])) as Record<Sort, Measure>;
    const acquisitionCount = Object.fromEntries((Object.keys(acquisition) as Acquisition[])
        .map(key => [key, value(acquisition[key], modernZero)])) as Record<Acquisition, Measure>;
    const unknown = (["tool", "workflow"] as const).filter(kind => subjects.has(`${kind}:unknown`)).map(kind => ({
        id: "unknown", type: kind, name: `Unknown ${kind} identity`, supported: [],
    }));
    const subject = [...catalog, ...unknown].filter(item => selection.subject === "all" || `${item.type}s` === selection.subject).map((item): SubjectRow => {
        const totals = subjects.get(`${item.type}:${item.id}`);
        const metric = Object.fromEntries(sortList.map(key => {
            const n = totals?.[key] ?? 0;
            const supported = item.supported.includes(key);
            const zero = legacyMeasure(key, item.type === "workflow" ? "workflow" : "tool") ? oldZero : modernZero;
            return [key, n > 0 ? n : supported ? value(n, zero) : item.id === "unknown" ? null : "N/A"];
        })) as Record<Sort, SubjectCell>;
        return { id: item.id, name: item.name, type: item.type === "workflow" ? "workflow" : "tool", metric };
    });
    const sortCount = (row: SubjectRow) => row.metric[selection.sort] ?? -1;
    subject.sort((a, b) => {
        const first = sortCount(a), second = sortCount(b);
        return (typeof second === "number" ? second : -1) - (typeof first === "number" ? first : -1)
            || a.id.localeCompare(b.id) || a.type.localeCompare(b.type);
    });
    const pageCount = Math.max(1, Math.ceil(subject.length / SUBJECT_PAGE_SIZE));
    const page = Math.min(selection.page, pageCount);
    return {
        count: {
            navigation: value(count.navigation, oldZero), entries: value(count.entries, modernZero),
            toolOpens: value(count.toolOpens, oldZero), workflowOpens: value(count.workflowOpens, modernZero),
            interactions: value(count.interactions, modernZero), attempts: value(count.attempts, modernZero),
            successes: value(count.successes, modernZero), failures: value(count.failures, modernZero),
            calculations: value(count.calculations, modernZero), copies: value(count.copies, modernZero),
            downloads: value(count.downloads, modernZero), legacy: value(count.legacy, oldZero),
        },
        traffic: {
            external: value(traffic.external, observedRange || observed > 0), internal: value(traffic.internal, observedRange || observed > 0),
            automated: value(traffic.automated, observedRange || observed > 0), unknown: value(traffic.unknown, observedRange || observed > 0),
        },
        observed: value(observed, observedRange), series: [...series.values()].sort((a, b) => a.bin.localeCompare(b.bin)),
        acquisition: (Object.keys(acquisitionLabels) as Acquisition[]).map(key => ({ name: acquisitionLabels[key], count: acquisitionCount[key] })),
        entryRoute: ranked(entryRoute), route: ranked(route), referrer: ranked(referrer),
        subject: subject.slice((page - 1) * SUBJECT_PAGE_SIZE, page * SUBJECT_PAGE_SIZE), subjectCount: subject.length, page, pageCount,
        detailUnavailable,
        lifecycle: { tool: subjectTotals("tool"), workflow: subjectTotals("workflow") },
        acquisitionCount, observedSubject: subject.filter(item => subjects.has(`${item.type}:${item.id}`)),
        routeCount: route.size, entryRouteCount: entryRoute.size,
    };
}

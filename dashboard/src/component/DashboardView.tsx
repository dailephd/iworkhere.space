import Link from "next/link";
import { measurementCoverageFromRow, type CountItem, type DashboardModel, type DiagnosticRow, type MeasurementCoverage, type SeriesPoint } from "../lib/model";
import { RANGE, type RangePlan } from "../lib/range";
import { dashboardHref, dashboardSelection, sortList, subjectList, viewList, type DashboardSelection } from "../lib/dashboardSelection";
import { trafficFilterList } from "../lib/aggregateQuery";
import { usageModel, type SubjectCell, type UsageModel } from "../lib/usageModel";
import { unavailableVercel, searchConsoleUnavailable, type VercelAnalyticsSnapshot } from "../lib/externalAnalytics";
import { assessReportingHealth, type MonitoringEvidence, type ReportingHealth } from "../lib/reportingHealth";

export interface DashboardViewProp {
    model: DashboardModel;
    plan: RangePlan;
    selection?: DashboardSelection;
    usage?: UsageModel;
    coverage?: MeasurementCoverage;
    health?: ReportingHealth;
    monitoring?: MonitoringEvidence | null;
    provider?: VercelAnalyticsSnapshot;
    providerPending?: boolean;
}
function DiagnosticFailure({ diagnostic: d }: { diagnostic: DiagnosticRow }) {
    return <article className="diagnostic-failure">
        <h3>{d.error_name} · {d.origin} · {d.severity}</h3>
        <p className="diagnostic-message">{d.message || "Empty error message"}</p>
        <dl>
            <div><dt>Received (UTC)</dt><dd>{d.received_at}</dd></div>
            <div><dt>Reported (UTC)</dt><dd>{d.reported_at ?? "Not supplied"}</dd></div>
            <div><dt>Diagnostic ID</dt><dd><code>{d.id}</code></dd></div>
            <div><dt>Fingerprint</dt><dd><code>{d.fingerprint}</code></dd></div>
            <div><dt>Path / tool</dt><dd>{d.pathname} · {d.tool_id ?? "Not supplied"}</dd></div>
            <div><dt>Category / boundary</dt><dd>{d.failure_category} · {d.boundary ?? "Not supplied"}</dd></div>
        </dl>
        <DiagnosticDetail title="Deployment" value={d.deployment_context} />
        <DiagnosticDetail title="Stack" value={d.stack} />
        <DiagnosticDetail title="Cause chain" value={d.cause} />
        <DiagnosticDetail title="Error fields / aggregate children" value={d.error_detail} />
        {d.component_stack && <DiagnosticDetail title="React component stack" value={d.component_stack} />}
        <DiagnosticDetail title={`${d.origin === "server" ? "Server" : "Client"} runtime context`} value={d.origin === "server" ? d.server_context : d.client_context} />
    </article>;
}
function DiagnosticDetail({ title, value }: { title: string; value: unknown }) {
    const content = typeof value === "string" ? value : value == null ? "" : JSON.stringify(value, null, 2);
    return <details><summary>{title}</summary>{content && content !== "{}" ? <pre className="diagnostic-code"><code>{content}</code></pre> : <p className="muted">Not supplied</p>}</details>;
}
interface CountTableProp { title: string; item: CountItem[]; description?: string }
function CountTable({ title, item, description }: CountTableProp) {
    return <section className="panel"><h2>{title}</h2>{description && <p className="muted">{description}</p>}
        {item.length === 0 ? <p className="empty">No data yet</p> : <div className="table-scroll"><table><thead><tr><th scope="col">{title === "Referrers" ? "Hostname" : "Name"}</th><th scope="col">Count</th></tr></thead>
            <tbody>{item.map(row => <tr key={row.name}><th scope="row">{row.name}</th><td>{row.count.toLocaleString("en-US")}</td></tr>)}</tbody></table></div>}
    </section>;
}
function UsageChart({ point, granularity, coverage }: { point: SeriesPoint[]; granularity: string; coverage: MeasurementCoverage }) {
    if (point.length === 0) return <p className="empty">No data yet</p>;
    const maximum = Math.max(1, ...point.map(p => Math.max(p.navigations, p.executions)));
    const width = 1000, height = 180;
    const step = width / point.length;
    return <figure>
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${granularity} navigation and explicit success event counts in UTC`}>
            {point.map((p, i) => <g key={p.bin}>
                {p.navigations > 0 && <rect className="navigation-bar" x={i * step + step * .1} y={height - height * p.navigations / maximum} width={step * .35} height={height * p.navigations / maximum}><title>{`${p.bin}: ${p.navigations} navigations`}</title></rect>}
                {p.executions > 0 && <rect className="execution-bar" x={i * step + step * .5} y={height - height * p.executions / maximum} width={step * .35} height={height * p.executions / maximum}><title>{`${p.bin}: ${p.executions} explicit successes`}</title></rect>}
            </g>)}
        </svg>
        <div className="chart-label"><span>{point[0].bin.slice(0, 16).replace("T", " ")}</span><span>{point.at(-1)?.bin.slice(0, 16).replace("T", " ")}</span></div>
        <figcaption><span className="legend-navigation">Navigations</span> · <span className="legend-execution">Explicit successes</span> · {granularity} bins · UTC · observed bins only</figcaption>
        <details><summary>View chart counts</summary><div className="table-scroll"><table><thead><tr><th scope="col">UTC bin</th><th scope="col">Navigations</th><th scope="col">Explicit successes</th></tr></thead><tbody>{point.map(p => <tr key={p.bin}><th scope="row">{p.bin}</th>
            <td>{display(p.navigations || (coverage.sourceStatus === "AVAILABLE" ? 0 : null))}</td>
            <td>{display(p.executions || (coverage.sourceStatus === "AVAILABLE" && coverage.version2Status === "AVAILABLE" ? 0 : null))}</td>
        </tr>)}</tbody></table></div></details>
    </figure>;
}
function Reliability({ model, plan, health, monitoring }: {
    model: DashboardModel; plan: RangePlan; health: ReportingHealth; monitoring?: MonitoringEvidence | null;
}) {
    return <>
        <section className="panel" aria-labelledby="health-heading">
            <div className="section-title"><h2 id="health-heading">Operational health</h2><span className="badge">All traffic</span></div>
            <p className="health-state">{health.state.replaceAll("_", " ")}</p>
            <p className="muted">Preceding 24 hours, observed at <time dateTime={health.observedAt}>{health.observedAt}</time></p>
            <dl>
                <div><dt>Independent monitoring</dt><dd>{health.monitoringCoverage}</dd></div>
                <div><dt>Runtime log coverage</dt><dd>{health.runtimeLogCoverage}</dd></div>
                <div><dt>Observed ingestion attempts / accepted</dt><dd>{monitoring ? `${display(monitoring.attempted)} / ${display(monitoring.accepted)}` : "Unavailable"}</dd></div>
                <div><dt>Ingestion failures / overdue outcomes</dt><dd>{monitoring ? `${display(monitoring.failed)} / ${display(monitoring.unresolved)}` : "Unavailable"}</dd></div>
                <div><dt>Durable metric events in health window</dt><dd>{display(health.evidence?.recentEventCount ?? null)}</dd></div>
                <div><dt>Collector failures / missing intervals</dt><dd>{health.monitoring ? `${display(health.monitoring.failedCollectionCount)} / ${display(health.monitoring.missingIntervalCount)}` : "Unavailable"}</dd></div>
                <div><dt>Scheduled maintenance</dt><dd>{monitoring?.cron ?? "Unavailable"}</dd></div>
                <div><dt>Missing / mismatched / pending rollup days</dt><dd>{health.evidence ? `${health.evidence.missingCompletedDays} / ${health.evidence.mismatchedCompletedDays} / ${health.evidence.pendingGraceDays}` : "Unavailable"}</dd></div>
                <div><dt>Latest collector completion</dt><dd>{health.monitoring?.lastCollectedAt ?? "Unavailable"}</dd></div>
                <div><dt>Last completed rollup day</dt><dd>{model.freshness.last_rollup_day ?? "Unavailable"}</dd></div>
            </dl>
            <details><summary>Assessment evidence</summary><ul>{health.reason.map(reason => <li key={reason}>{reason.replaceAll("_", " ")}</li>)}</ul></details>
        </section>
        <section aria-labelledby="performance"><div className="section-title"><h2 id="performance">Performance</h2><span className="badge">All traffic</span></div><p className="muted">{plan.source === "raw" ? "Range p75 across raw samples." : "Typical daily p75 is the unweighted median of retained daily route and viewport-group p75 values, including today's incomplete groups. The full-range raw p75 is unavailable."}</p>
            <div className="vital-grid">{model.performance.filter(v => v.name !== "FID" || v.sampleCount > 0).map(v => <article className="panel stat" key={v.name}><h3>{v.name}</h3><p>{v.value === null ? "No data yet" : `${v.value.toLocaleString("en-US", { maximumFractionDigits: v.name === "CLS" ? 3 : 1 })}${v.name === "CLS" ? "" : " ms"}`}</p><small>{v.label} · {v.sampleCount.toLocaleString("en-US")} samples</small></article>)}</div>
        </section>
        <section className="panel"><div className="section-title"><h2>Client errors</h2><span className="badge">All traffic</span></div><p>{model.empty ? "No data yet" : display(model.errors)}</p><p className="muted">Browser error events. Explicit processing failures are shown in Tools and workflows. Ingestion and collector failures are operational evidence.</p></section>
        <div className="breakdown-grid"><CountTable title="Top failure categories" item={model.failureCategory} description="All traffic" /><CountTable title="Top failing routes" item={model.failingRoute} description="All traffic" /><CountTable title="Top failing tools" item={model.failingTool} description="All traffic" /><CountTable title="Viewport class" item={model.device} description="All traffic · Viewport width only" /></div>
        <section className="panel"><div className="section-title"><h2>Recent diagnostics</h2><span className="badge">All traffic</span></div><p className="muted">Latest 25 applicable client and server diagnostics. Detailed retention is 30 days.</p>{model.diagnostic.length === 0 ? <p className="empty">No detailed diagnostics in this range.</p> : model.diagnostic.map(d => <DiagnosticFailure key={d.id} diagnostic={d} />)}</section>
        <section className="panel"><div className="section-title"><h2>Recent failures</h2><span className="badge">All traffic</span></div><p className="muted">Latest 25 client errors within 90 days of raw history. Legacy events have no diagnostic record.</p>{model.failure.length === 0 ? <p className="empty">No data yet</p> : <div className="table-scroll failure-table" role="region" aria-label="Recent failures table" tabIndex={0}><table><thead><tr><th scope="col">Received (UTC)</th><th scope="col">Path</th><th scope="col">Tool</th><th scope="col">Category</th><th scope="col">Viewport</th></tr></thead><tbody>{model.failure.map((f, i) => <tr key={`${f.occurred_at}-${i}`}><td>{f.occurred_at}</td><th scope="row">{f.pathname}</th><td>{f.tool_id ?? "—"}</td><td>{f.failure_category}</td><td>{f.device_class}</td></tr>)}</tbody></table></div>}</section>
        <section className="panel"><div className="section-title"><h2>Data freshness</h2><span className="badge">All traffic</span></div><dl><div><dt>Last raw event received</dt><dd>{model.freshness.last_raw_received ?? "No data yet"}</dd></div><div><dt>Last completed rollup day</dt><dd>{model.freshness.last_rollup_day ?? "No data yet"}</dd></div></dl></section>
    </>;
}

const viewLabel = { overview: "Overview", acquisition: "Acquisition", tools: "Tools and workflows", reliability: "Reliability", quality: "Data quality" };
const trafficLabel = { external: "External candidates", internal: "Internal activity", automated: "Known automated", unknown: "Unknown activity", all: "All traffic" };
const sortLabel = { opens: "Openings", interactions: "Interactions", attempts: "Explicit attempts", successes: "Explicit successes",
    failures: "Explicit failures", calculations: "Automatic readiness", copies: "Successful copies", downloads: "Download requests", legacy: "Legacy executions" };
const countLabel = { navigation: "Navigation events", entries: "Initial navigation entries", toolOpens: "Tool openings", workflowOpens: "Workflow openings",
    interactions: "Intentional interactions", attempts: "Explicit processing attempts", successes: "Explicit successful executions", failures: "Explicit processing failures",
    calculations: "Automatic calculation readiness", copies: "Successful clipboard operations", downloads: "Download requests", legacy: "Legacy execution events" };
const sourceLabel = { AVAILABLE: "Available", PARTIAL: "Partial", UNAVAILABLE: "Unavailable" };

function display(value: SubjectCell): string {
    return typeof value === "number" ? value.toLocaleString("en-US") : value ?? "Unavailable";
}

function Stat({ label, value }: { label: string; value: number | null }) {
    return <article className="panel stat"><h3>{label}</h3><p>{display(value)}</p></article>;
}

function Overview({ usage, plan, coverage }: { usage: UsageModel; plan: RangePlan; coverage: MeasurementCoverage }) {
    const { count } = usage;
    const primary = ["navigation", "interactions", "successes", "downloads"] as const;
    const additional = ["entries", "toolOpens", "workflowOpens", "attempts", "failures", "calculations", "copies", "legacy"] as const;
    return <>
        <section aria-labelledby="overview">
            <h2 id="overview">Overview</h2>
            <div className="card-grid">{primary.map(key => <Stat key={key} label={countLabel[key]} value={count[key]} />)}</div>
            <section className="panel"><h3>More activity</h3><dl className="metric-list">{additional.map(key =>
                <div key={key}><dt>{countLabel[key]}</dt><dd>{display(count[key])}</dd></div>)}</dl></section>
        </section>
        <section className="panel"><h2>Usage over time</h2><UsageChart point={usage.series} granularity={plan.granularity} coverage={coverage} /></section>
        <section className="panel">
            <div className="section-title"><h2>Traffic breakdown</h2><span className="badge">All traffic</span></div>
            <p className="muted">Recorded application events by classification. Internal includes owner, development, preview, and marked test activity.</p>
            <dl className="metric-list">{Object.entries(usage.traffic).map(([key, value]) =>
                <div key={key}><dt>{trafficLabel[key as keyof typeof usage.traffic]}</dt><dd>{display(value)}</dd></div>)}
                <div><dt>All measured events</dt><dd>{display(usage.observed)}</dd></div>
            </dl>
        </section>
    </>;
}

const providerReason = {
    disabled: "The optional server reader is disabled.",
    configuration_missing: "An authorized server credential and Public project are required.",
    unauthorized: "The provider did not authorize this credential.",
    forbidden: "The provider denied analytics access.",
    rate_limited: "The provider rate limit was reached.",
    provider_error: "The provider could not complete the read.",
    timeout: "The provider read exceeded five seconds.",
    invalid_response: "The provider response failed validation.",
    unsupported_interval: "The provider did not confirm the requested interval.",
    metric_unavailable: "Some metrics are unavailable through the admitted aggregate interface.",
};

function IndependentSources({ snapshot, pending }: { snapshot: VercelAnalyticsSnapshot; pending: boolean }) {
    return <div className="breakdown-grid">
        <section className="panel">
            <div className="section-title"><h2>Vercel Web Analytics</h2><span className="badge">{pending ? "Loading" : sourceLabel[snapshot.status]}</span></div>
            {pending ? <p role="status">Loading independent analytics…</p> : <>
            <p className="muted">{snapshot.since}–{snapshot.until} UTC · Production · read at <time dateTime={snapshot.observedAt}>{snapshot.observedAt}</time></p>
            <p>Application traffic filters do not apply. Historical counts may include owner, test, or synthetic activity.</p>
            <p className="muted">Provider-defined visitor counts do not establish distinct people across days. The candidate exclusion has no verified production cutover.</p>
            {snapshot.reason && <p>{providerReason[snapshot.reason]}</p>}
            <dl className="metric-list">
                <div><dt>Vercel-reported visitors</dt><dd>{display(snapshot.visitors)}</dd></div>
                <div><dt>Page views</dt><dd>{display(snapshot.pageViews)}</dd></div>
                <div><dt>Sessions</dt><dd>{display(snapshot.sessions)}</dd></div>
            </dl>
            <h3>Daily provider counts</h3>
            {snapshot.dailyTrend?.length ? <div className="table-scroll"><table><thead><tr><th scope="col">UTC date</th><th scope="col">Vercel-reported visitors</th><th scope="col">Page views</th></tr></thead><tbody>
                {snapshot.dailyTrend.map(row => <tr key={row.date}><th scope="row">{row.date}</th><td>{display(row.visitors)}</td><td>{display(row.pageViews)}</td></tr>)}
            </tbody></table></div> : <p className="muted">No daily counts available.</p>}
            <h3>Referrer hostnames · partial evidence</h3>
            {snapshot.referrers?.length ? <div className="table-scroll"><table><thead><tr><th scope="col">Hostname</th><th scope="col">Group visitors</th><th scope="col">Page views</th></tr></thead><tbody>
                {snapshot.referrers.map(row => <tr key={row.hostname}><th scope="row">{row.hostname}</th><td>{display(row.visitors)}</td><td>{display(row.pageViews)}</td></tr>)}
            </tbody></table></div> : <p className="muted">No referrer counts available.</p>}
            </>}
        </section>
        <section className="panel">
            <div className="section-title"><h2>Google Search Console</h2><span className="badge">{sourceLabel[searchConsoleUnavailable.status]}</span></div>
            <p>Authorized property access has not been established.</p>
            <dl className="metric-list">
                <div><dt>Clicks</dt><dd>{display(searchConsoleUnavailable.clicks)}</dd></div>
                <div><dt>Impressions</dt><dd>{display(searchConsoleUnavailable.impressions)}</dd></div>
                <div><dt>CTR</dt><dd>{display(searchConsoleUnavailable.ctr)}</dd></div>
                <div><dt>Average position</dt><dd>{display(searchConsoleUnavailable.averagePosition)}</dd></div>
            </dl>
        </section>
    </div>;
}

function Acquisition({ usage, provider, pending }: { usage: UsageModel; provider: VercelAnalyticsSnapshot; pending: boolean }) {
    return <>
        <section className="panel">
            <h2>Initial navigation entries</h2>
            <p className="muted">Initial document loads with version 2 evidence. Search referrals identify a referring host. “No referrer recorded” can include stripped or missing referrer data.</p>
            <dl className="metric-list">{usage.acquisition.map(item =>
                <div key={item.name}><dt>{item.name}</dt><dd>{display(item.count)}</dd></div>)}</dl>
        </section>
        <div className="breakdown-grid">
            <CountTable title="Entry routes" item={usage.entryRoute} description="Initial version 2 document navigations." />
            <CountTable title="Navigated routes" item={usage.route} description="All recorded path navigations in the selected traffic." />
            <CountTable title="Referrers" item={usage.referrer} description="Safe hostnames recorded for the selected traffic, including available legacy records." />
        </div>
        <IndependentSources snapshot={provider} pending={pending} />
    </>;
}

function SubjectTable({ usage, selection }: { usage: UsageModel; selection: DashboardSelection }) {
    return <section className="panel" aria-labelledby="subjects-heading">
        <h2 id="subjects-heading">Tools and workflows</h2>
        <p className="muted">Recorded events by subject. Workflow execution has its own measurements. N/A indicates an unsupported action.</p>
        <form className="filter-form" method="get" action="/">
            {(["view", "range", "traffic"] as const).map(key => <input type="hidden" key={key} name={key} value={selection[key]} />)}
            <label>Subject<select name="subject" defaultValue={selection.subject}>{subjectList.map(value => <option value={value} key={value}>{value === "all" ? "All subjects" : value === "tools" ? "Tools" : "Workflows"}</option>)}</select></label>
            <label>Sort<select name="sort" defaultValue={selection.sort}>{sortList.map(value => <option value={value} key={value}>{sortLabel[value]}</option>)}</select></label>
            <button type="submit">Apply table controls</button>
        </form>
        <p aria-live="polite">{usage.subjectCount} subjects · Page {usage.page} of {usage.pageCount}</p>
        <div className="table-scroll subject-table" role="region" aria-label="Subject performance table" tabIndex={0}>
            <table><thead><tr><th scope="col">Name</th><th scope="col">Subject type</th>{sortList.map(key =>
                <th scope="col" key={key} aria-sort={key === selection.sort ? "descending" : "none"}><a href={dashboardHref(selection, { sort: key })}>{sortLabel[key]}</a></th>)}</tr></thead>
                <tbody>{usage.subject.map(row => <tr key={`${row.type}:${row.id}`}><th scope="row">{row.name}</th><td>{row.type === "tool" ? "Tool" : "Workflow"}</td>
                    {sortList.map(key => <td key={key}>{display(row.metric[key])}</td>)}</tr>)}</tbody>
            </table>
        </div>
        {usage.pageCount > 1 && <nav aria-label="Subject pages" className="range pagination">
            {Array.from({ length: usage.pageCount }, (_, index) => index + 1).map(page =>
                <a key={page} href={dashboardHref(selection, { page })} aria-current={page === usage.page ? "page" : undefined}>{page}</a>)}
        </nav>}
    </section>;
}

function Coverage({ coverage, plan }: { coverage: MeasurementCoverage; plan: RangePlan }) {
    const observed = coverage.observed;
    return <section className="panel">
        <div className="section-title"><h2>Application coverage</h2><span className="badge">{sourceLabel[coverage.sourceStatus]}</span></div>
        <p className="muted">{plan.source === "raw" ? "Raw application events by server receipt." : "Marked closed UTC rollups plus raw activity from the current day."}</p>
        <dl className="metric-list">
            <div><dt>Legacy events across all traffic</dt><dd>{display(observed?.version1Count ?? null)}</dd></div>
            <div><dt>Version 2 events across all traffic</dt><dd>{observed?.version2Count === 0 && coverage.version2Status === "UNAVAILABLE" ? "Unavailable" : display(observed?.version2Count ?? null)} · {sourceLabel[coverage.version2Status]}</dd></div>
            <div><dt>Missing / mismatched UTC days</dt><dd>{observed ? `${observed.missingCompletedDays} / ${observed.mismatchedCompletedDays}` : "Unavailable"}</dd></div>
            <div><dt>Pending rollup grace</dt><dd>{display(observed?.pendingGraceDays ?? null)}</dd></div>
            <div><dt>Marked closed UTC days</dt><dd>{display(observed?.markedDays ?? null)}</dd></div>
            <div><dt>Current UTC day</dt><dd>{coverage.currentUtcDayIncomplete ? "Incomplete" : "Outside the interval"}</dd></div>
        </dl>
        <p>{coverage.verifiedCutover ? `Verified measurement cutover ${coverage.verifiedCutover}.` : "Production measurement cutover is unverified."}
            {observed?.mixedVersions ? " The interval contains legacy and version 2 activity." : ""}</p>
    </section>;
}

function Quality({ coverage, usage, provider, pending }: { coverage: MeasurementCoverage; usage: UsageModel; provider: VercelAnalyticsSnapshot; pending: boolean }) {
    const observed = coverage.observed;
    return <>
        <section className="panel"><h2>Measurement definitions</h2>
            <dl>
                <div><dt>Application counts</dt><dd>Recorded events by server receipt. Unknown provenance includes unattributed legacy rows. This range contains {display(usage.traffic.unknown)} measured events with unknown provenance across all traffic.</dd></div>
                <div><dt>Legacy executions</dt><dd>Version 1 execution events. Version 2 records explicit attempts, successes, and failures separately from automatic readiness.</dd></div>
                <div><dt>Observable version 2 receipts</dt><dd>{observed?.oldestVersion2RawReceipt ?? "Unavailable"} to {observed?.newestVersion2RawReceipt ?? "Unavailable"}. These are observations of retained events.</dd></div>
                <div><dt>Version 2 rollup dates</dt><dd>{observed?.oldestVersion2RollupDay ?? "Unavailable"} to {observed?.newestVersion2RollupDay ?? "Unavailable"} UTC.</dd></div>
                <div><dt>Retention</dt><dd>Raw events retain 90 days. Fully retained UTC comparison begins {observed?.fullyRetainedFrom ?? "at an unavailable date"}. {observed?.rangeExceedsRawRetention ? "The selected range includes older history." : ""}</dd></div>
                <div><dt>Rollup timing</dt><dd>Yesterday remains in grace until 03:15 UTC. A date without telemetry or a completion marker provides insufficient evidence of activity.</dd></div>
                <div><dt>Global Web Vitals</dt><dd>All traffic. Recent ranges use p75 of raw measurements. Longer ranges use the unweighted median of daily route and viewport-group p75 values. CLS is unitless. Other vitals use milliseconds.</dd></div>
            </dl>
        </section>
        <IndependentSources snapshot={provider} pending={pending} />
    </>;
}

export function DashboardView({ model, plan, selection, coverage = measurementCoverageFromRow(plan, null),
    health = assessReportingHealth(plan.end, null), monitoring, provider = unavailableVercel(new Date(plan.end), "disabled"), providerPending = false, usage }: DashboardViewProp) {
    // The existing diagnostic screenshot harness supplies a range and model only.
    const current = selection ?? dashboardSelection({ view: "reliability", range: plan.range });
    const metrics = usage ?? usageModel(null, coverage, plan, current);
    return <main id="main">
        <header className="dashboard-header"><div><p className="eyebrow">iworkhere.space</p><h1>Observability</h1><p className="muted">Private application analytics</p></div><Link href="/support">Support</Link></header>
        <nav aria-label="Analytics views" className="range view-navigation">{viewList.map(view =>
            <a key={view} href={dashboardHref(current, { view })} aria-current={selection && view === current.view ? "page" : undefined}>{viewLabel[view]}</a>)}</nav>
        {selection ? <form className="filter-form" method="get" action="/">
            {(["view", "sort", "subject"] as const).map(key => <input type="hidden" key={key} name={key} value={current[key]} />)}
            <label>Time range<select name="range" defaultValue={current.range}>{RANGE.map(range => <option key={range} value={range}>{range === "all" ? "All time" : range}</option>)}</select></label>
            <label>Traffic<select name="traffic" defaultValue={current.traffic}>{trafficFilterList.map(traffic => <option key={traffic} value={traffic}>{trafficLabel[traffic]}</option>)}</select></label>
            <button type="submit">Apply filters</button>
        </form> : <nav aria-label="Time range" className="range">{RANGE.map(range =>
            <a key={range} href={`?range=${range}`} aria-current={range === plan.range ? "page" : undefined}>{range === "all" ? "All time" : range}</a>)}</nav>}
        <p className="muted source-note">Application observation <time dateTime={plan.start}>{plan.start}</time> to <time dateTime={plan.end}>{plan.end}</time> (exclusive) · {current.view === "reliability" ? "All traffic" : trafficLabel[current.traffic]}</p>
        {current.view !== "reliability" && metrics.detailUnavailable && <p className="notice" role="status">Detailed application usage is unavailable for this interval.</p>}
        {current.view === "overview" && <Overview usage={metrics} plan={plan} coverage={coverage} />}
        {current.view === "acquisition" && <Acquisition usage={metrics} provider={provider} pending={providerPending} />}
        {current.view === "tools" && <SubjectTable usage={metrics} selection={current} />}
        {current.view === "reliability" && <Reliability model={model} plan={plan} health={health} monitoring={monitoring} />}
        {current.view === "quality" && <Quality coverage={coverage} usage={metrics} provider={provider} pending={providerPending} />}
        {current.view !== "reliability" && <Coverage coverage={coverage} plan={plan} />}
    </main>;
}

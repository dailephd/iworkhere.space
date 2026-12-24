import type { RangePlan } from "./range";
import type { Query } from "./query";
import identity from "./reportingIdentity.json";
import catalog from "./dashboardCatalog.json";

// These are explicit safe columns, shared by the two count sources only.
const rawDimension = `kind, pathname, coalesce(tool_id, '') AS tool_id,
    coalesce(event_name, '') AS event_name, coalesce(failure_category, '') AS failure_category,
    device_class, coalesce(referrer_host, '') AS referrer_host`;
export const dimension = "kind, pathname, tool_id, event_name, failure_category, device_class, referrer_host";
// PostgreSQL timestamps normally decode to JS Date in Neon. Project ISO text
// explicitly so React receives safe display-ready strings, never Date objects.
export const isoFormat = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;

const measurementDimension = "measurement_version, deployment_environment, activity_context, traffic_class, acquisition_category";
const restrictedDimension = "measurement_version, traffic_class, acquisition_category";
const initialEntry = "kind = 'navigation' AND measurement_version = 2 AND acquisition_category <> 'not_applicable'";
const measurementKind = `CASE
    WHEN kind = 'navigation' THEN 'navigation'
    WHEN kind = 'client-error' THEN 'client_error'
    WHEN event_name IN ('tool_opened', 'workflow_opened') THEN 'open'
    WHEN event_name IN ('tool_interacted', 'workflow_interacted') THEN 'interaction'
    WHEN event_name IN ('tool_execution_attempted', 'workflow_execution_attempted') THEN 'attempt'
    WHEN event_name IN ('tool_execution_succeeded', 'workflow_execution_succeeded') THEN 'success'
    WHEN event_name IN ('tool_execution_failed', 'workflow_execution_failed') THEN 'failure'
    WHEN event_name = 'tool_calculation_ready' THEN 'calculation_ready'
    WHEN event_name IN ('tool_result_copied', 'workflow_result_copied') THEN 'clipboard_success'
    WHEN event_name IN ('tool_result_download_requested', 'workflow_result_download_requested') THEN 'download_request'
    WHEN event_name = 'tool_executed' THEN 'legacy_execution'
    WHEN event_name = 'tool_mode_changed' THEN 'mode_change'
END`;

export const trafficFilterList = ["external", "internal", "automated", "unknown", "all"] as const;
export type TrafficFilter = typeof trafficFilterList[number];

const trafficClassByFilter: Record<Exclude<TrafficFilter, "all">, readonly string[]> = {
    external: ["external_candidate"],
    internal: ["owner", "development", "preview", "automated_test"],
    automated: ["known_automated"],
    unknown: ["unknown"],
};

export function trafficGroup(value: string): Exclude<TrafficFilter, "all"> {
    return (["external", "internal", "automated"] as const).find(group => trafficClassByFilter[group].includes(value)) ?? "unknown";
}

export const DASHBOARD_MEASUREMENT_ROW_CAP = 12000;

/** Only fixed projections; never caller-provided SQL or identifiers. */
export function activitySource(plan: RangePlan, purpose: "dashboard" | "reporting" | "measurement" | "restricted_measurement" = "dashboard"): string {
    const identity = "kind, pathname, tool_id, event_name";
    const rawIdentity = "kind, pathname, coalesce(tool_id, '') AS tool_id, coalesce(event_name, '') AS event_name";
    const selected = purpose === "reporting" ? identity + ", failure_category"
        : purpose === "measurement" ? identity + ", workflow_id, referrer_host, " + measurementDimension
        : purpose === "restricted_measurement" ? identity + ", workflow_id, " + restrictedDimension
        : dimension;
    const rawSelected = purpose === "reporting" ? rawIdentity + ", coalesce(failure_category, '') AS failure_category"
        : purpose === "measurement" ? rawIdentity + ", coalesce(workflow_id, '') AS workflow_id, coalesce(referrer_host, '') AS referrer_host, " + measurementDimension
        : purpose === "restricted_measurement" ? rawIdentity + ", coalesce(workflow_id, '') AS workflow_id, " + restrictedDimension
        : rawDimension;
    const completeDay = purpose === "measurement" || purpose === "restricted_measurement"
        ? " AND EXISTS (SELECT 1 FROM observability.rollup_day WHERE rollup_day.day = daily_event.day)"
        : "";
    return plan.source === "raw" ? `
        SELECT occurred_at AS time, ${rawSelected}, 1::bigint AS count FROM observability.event
        WHERE occurred_at >= $1::timestamptz AND occurred_at < $2::timestamptz AND kind <> 'web-vital'` : `
        SELECT day::timestamp AT TIME ZONE 'UTC' AS time, ${selected}, count FROM observability.daily_event
        WHERE day >= ($1::timestamptz AT TIME ZONE 'UTC')::date AND day < ($3::timestamptz AT TIME ZONE 'UTC')::date${completeDay}
        UNION ALL
        SELECT occurred_at AS time, ${rawSelected}, 1::bigint AS count FROM observability.event
        WHERE occurred_at >= $3::timestamptz AND occurred_at < $2::timestamptz AND kind <> 'web-vital'`;
}

export const reportingMeasurementRowLimit = 8 + 1 + 6 * (identity.route.length + 1) + 9 * (catalog.length + 2);

/** No bins, hosts or provenance subdimensions. All identity cardinalities are fixed before grouping. */
export function reportingMeasurementQuery(plan: RangePlan, filter: TrafficFilter): Query {
    const parameter = plan.source === "raw" ? [plan.start, plan.end] : [plan.start, plan.end, plan.today];
    const bind = (value: unknown) => `$${parameter.push(JSON.stringify(value))}::jsonb`;
    const classes = bind(filter === "all" ? null : trafficClassByFilter[filter]);
    const tools = bind(identity.tool.map(item => item.id));
    const routes = bind(identity.route);
    const workflows = bind(catalog.filter(item => item.type === "workflow").map(item => item.id));
    return { parameter, text: `WITH activity AS (${activitySource(plan, "restricted_measurement")}), selected AS (
        SELECT measurement_version, count, ${measurementKind} AS metric,
            CASE WHEN ${initialEntry} THEN acquisition_category ELSE 'not_applicable' END AS acquisition,
            CASE WHEN pathname IN (SELECT jsonb_array_elements_text(${routes})) THEN pathname END AS route,
            CASE WHEN workflow_id <> '' THEN 'workflow' WHEN tool_id <> '' THEN 'tool' END AS subject_type,
            CASE WHEN workflow_id IN (SELECT jsonb_array_elements_text(${workflows})) THEN workflow_id
                 WHEN tool_id IN (SELECT jsonb_array_elements_text(${tools})) THEN tool_id END AS subject
        FROM activity WHERE traffic_class IN (SELECT jsonb_array_elements_text(NULLIF(${classes}, 'null'::jsonb))) OR ${classes} = 'null'::jsonb
    )
    SELECT jsonb_build_array('traffic', traffic_class, NULL, sum(count)::text) AS row FROM activity GROUP BY traffic_class
    UNION ALL SELECT jsonb_build_array('legacy', NULL, NULL, coalesce(sum(count),0)::text) FROM selected WHERE measurement_version = 1
    UNION ALL SELECT jsonb_build_array('navigation', route, acquisition, sum(count)::text) FROM selected WHERE metric = 'navigation' GROUP BY route, acquisition
    UNION ALL SELECT jsonb_build_array(subject_type, subject, metric, sum(count)::text) FROM selected
        WHERE subject_type IS NOT NULL AND metric NOT IN ('navigation','client_error','mode_change') GROUP BY subject_type, subject, metric
    LIMIT ${reportingMeasurementRowLimit + 1}` };
}

/** Canonical count buckets grouped by identity, measurement provenance and acquisition. */
export function measurementCountQuery(plan: RangePlan, filter: TrafficFilter, detail?: "dashboard"): Query {
    if (!trafficFilterList.includes(filter)) throw new Error("Unknown traffic filter");
    const parameter = plan.source === "raw" ? [plan.start, plan.end] : [plan.start, plan.end, plan.today];
    parameter.push(JSON.stringify(filter === "all" ? null : trafficClassByFilter[filter]));
    const classes = "$" + parameter.length + "::jsonb";
    parameter.push(JSON.stringify(identity.tool.map(tool => tool.id)));
    const tools = "$" + parameter.length + "::jsonb";
    parameter.push(JSON.stringify(identity.route));
    const routes = "$" + parameter.length + "::jsonb";
    const detailProjection = detail ? `to_char(date_trunc('${plan.granularity}', time AT TIME ZONE 'UTC'), ${isoFormat}) AS bin,
        CASE WHEN kind = 'navigation' THEN referrer_host ELSE '' END AS referrer_host,
        CASE WHEN left(event_name, 9) = 'workflow_' THEN 'workflow' WHEN tool_id <> '' THEN 'tool' END AS subject_type,` : "";
    const detailGrouping = detail ? "bin, referrer_host, subject_type, " : "";
    return {
        parameter,
        text: `WITH activity AS (${activitySource(plan, "measurement")}), normalized AS (
            SELECT ${detailProjection} CASE WHEN measurement_version = 2 OR pathname IN (SELECT jsonb_array_elements_text(${routes}))
                    THEN pathname ELSE '/__unknown' END AS pathname,
                CASE WHEN tool_id IN (SELECT jsonb_array_elements_text(${tools})) THEN tool_id END AS tool_id,
                nullif(workflow_id, '') AS workflow_id,
                ${measurementDimension}, count,
                ${initialEntry} AS initial_entry,
                ${measurementKind} AS measurement
            FROM activity
            WHERE traffic_class IN (
                SELECT jsonb_array_elements_text(NULLIF(${classes}, 'null'::jsonb))
            ) OR ${classes} = 'null'::jsonb
        )
        SELECT ${detailGrouping} pathname, tool_id, workflow_id, ${measurementDimension}, initial_entry, measurement, sum(count) AS count
        FROM normalized
        GROUP BY ${detailGrouping} pathname, tool_id, workflow_id, ${measurementDimension}, initial_entry, measurement
        ${detail ? `LIMIT ${DASHBOARD_MEASUREMENT_ROW_CAP + 1}` : ""}`,
    };
}

// Both callers supply a UTC date scope and the first fully retained UTC day.
// A completion marker lets historical aggregates survive raw retention.
export const retainedDayStart = `(date_trunc('day', retained_cutoff AT TIME ZONE 'UTC')
    + CASE WHEN (retained_cutoff AT TIME ZONE 'UTC')::time = time '00:00'
        THEN interval '0 days' ELSE interval '1 day' END) AT TIME ZONE 'UTC'`;

export const rollupComparison = `raw_day AS (
    SELECT (occurred_at AT TIME ZONE 'UTC')::date AS day,
        count(*) FILTER (WHERE kind <> 'web-vital') AS events,
        count(*) FILTER (WHERE kind = 'web-vital') AS samples
    FROM observability.event, bounds WHERE occurred_at >= (rollup_start::timestamp AT TIME ZONE 'UTC')
        AND occurred_at < today AND (occurred_at >= retained_from
            OR NOT EXISTS (SELECT 1 FROM observability.rollup_day r WHERE r.day = (occurred_at AT TIME ZONE 'UTC')::date))
    GROUP BY 1
), marker AS (
    SELECT r.day FROM observability.rollup_day r, bounds
    WHERE r.day >= daily_start AND r.day < (today AT TIME ZONE 'UTC')::date
), event_day AS (
    SELECT day, sum(count) AS events FROM observability.daily_event, bounds
    WHERE day >= daily_start AND day < (today AT TIME ZONE 'UTC')::date GROUP BY day
), vital_day AS (
    SELECT day, sum(sample_count) AS samples FROM observability.daily_vital, bounds
    WHERE day >= daily_start AND day < (today AT TIME ZONE 'UTC')::date GROUP BY day
), expected AS (
    SELECT day FROM raw_day UNION SELECT day FROM marker
    UNION SELECT day FROM event_day UNION SELECT day FROM vital_day
), compared AS (
    SELECT e.day, m.day IS NULL AS missing,
        m.day IS NOT NULL AND e.day >= (bounds.retained_from AT TIME ZONE 'UTC')::date
            AND (coalesce(raw.events, 0) <> coalesce(d.events, 0) OR coalesce(raw.samples, 0) <> coalesce(v.samples, 0)) AS mismatch,
        ((e.day + 1)::timestamp AT TIME ZONE 'UTC') + interval '3 hours 15 minutes' <= bounds.observed_at AS overdue
    FROM expected e CROSS JOIN bounds LEFT JOIN raw_day raw ON raw.day = e.day
    LEFT JOIN marker m ON m.day = e.day LEFT JOIN event_day d ON d.day = e.day LEFT JOIN vital_day v ON v.day = e.day
)`;

export function measurementCoverageQuery(plan: RangePlan): Query {
    const source = activitySource(plan, "restricted_measurement");
    return {
        parameter: [plan.start, plan.end, plan.today],
        text: `WITH clock AS (
            SELECT $2::timestamptz AS observed_at, $3::timestamptz AS today,
                ($1::timestamptz AT TIME ZONE 'UTC')::date AS rollup_start,
                $2::timestamptz - interval '2160 hours' AS retained_cutoff
        ), bounds AS (
            SELECT clock.*, rollup_start AS daily_start, ${retainedDayStart} AS retained_from FROM clock
        ), ${rollupComparison}, activity AS (${source}), versions AS (
            SELECT coalesce(sum(count) FILTER (WHERE measurement_version = 1), 0) AS version1_count,
                coalesce(sum(count) FILTER (WHERE measurement_version = 2), 0) AS version2_count
            FROM activity
        ), modern_raw AS (
            SELECT min(received_at) AS oldest, max(received_at) AS newest
            FROM observability.event WHERE occurred_at >= $1::timestamptz AND occurred_at < $2::timestamptz
                AND measurement_version = 2 AND kind <> 'web-vital'
        ), modern_day AS (
            SELECT min(d.day) AS oldest, max(d.day) AS newest FROM observability.daily_event d
            JOIN marker m ON m.day = d.day WHERE d.measurement_version = 2
                AND d.day >= ($1::timestamptz AT TIME ZONE 'UTC')::date
        )
        SELECT versions.*, to_char(modern_raw.oldest AT TIME ZONE 'UTC', ${isoFormat}) AS oldest_v2_raw_receipt,
            to_char(modern_raw.newest AT TIME ZONE 'UTC', ${isoFormat}) AS newest_v2_raw_receipt,
            to_char(modern_day.oldest, 'YYYY-MM-DD') AS oldest_v2_rollup_day,
            to_char(modern_day.newest, 'YYYY-MM-DD') AS newest_v2_rollup_day,
            (SELECT count(*) FROM compared WHERE missing AND overdue) AS missing_completed_days,
            (SELECT count(*) FROM compared WHERE mismatch AND overdue) AS mismatched_completed_days,
            (SELECT count(*) FROM compared WHERE (missing OR mismatch) AND NOT overdue) AS pending_grace_days,
            (SELECT count(*) FROM marker) AS marked_days,
            to_char(bounds.retained_from AT TIME ZONE 'UTC', ${isoFormat}) AS fully_retained_from,
            $1::timestamptz < bounds.retained_cutoff AS range_exceeds_raw_retention
        FROM bounds CROSS JOIN versions CROSS JOIN modern_raw CROSS JOIN modern_day`,
    };
}

export function vitalQuery(plan: RangePlan): Query {
    const parameter = [plan.start, plan.end, plan.today];
    return plan.source === "raw" ? {
        text: `SELECT metric_name, count(*) AS sample_count, percentile_cont(0.75) WITHIN GROUP (ORDER BY metric_value) AS value
            FROM observability.event WHERE occurred_at >= $1::timestamptz AND occurred_at < $2::timestamptz AND kind = 'web-vital'
            GROUP BY metric_name ORDER BY metric_name`,
        parameter: parameter.slice(0, 2),
    } : {
        text: `WITH daily AS (
            SELECT metric_name, sample_count, p75 FROM observability.daily_vital
            WHERE day >= ($1::timestamptz AT TIME ZONE 'UTC')::date AND day < ($3::timestamptz AT TIME ZONE 'UTC')::date
            UNION ALL
            SELECT metric_name, count(*) AS sample_count, percentile_cont(0.75) WITHIN GROUP (ORDER BY metric_value) AS p75
            FROM observability.event WHERE occurred_at >= $3::timestamptz AND occurred_at < $2::timestamptz AND kind = 'web-vital'
            GROUP BY pathname, metric_name, device_class
        ) SELECT metric_name, sum(sample_count) AS sample_count, percentile_cont(0.50) WITHIN GROUP (ORDER BY p75) AS value
            FROM daily GROUP BY metric_name ORDER BY metric_name`,
        parameter,
    };
}

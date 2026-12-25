import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { reportingQuery, reportingQuerySet } from "../../dashboard/src/lib/reportingQuery";
import { reportingDatabaseEvidence, reportingModel, reportingVitals } from "../../dashboard/src/lib/reportingModel";
import { assessReportingHealth } from "../../dashboard/src/lib/reportingHealth";
import { rangePlan, RANGE } from "../../dashboard/src/lib/range";
import { dashboardQuery, type Query } from "../../dashboard/src/lib/query";
import { trafficFilterList, type TrafficFilter } from "../../dashboard/src/lib/aggregateQuery";
import { measurementCoverageFromRow } from "../../dashboard/src/lib/model";
import { dashboardSelection } from "../../dashboard/src/lib/dashboardSelection";
import { usageModel, type MeasurementRow } from "../../dashboard/src/lib/usageModel";
import { reportingV2Model, type ReportingV2Response } from "../../dashboard/src/lib/reportingV2";
import { monitoringFromRow, monitoringQuery } from "../../dashboard/src/lib/reportingMonitoringQuery";
import { verifyHealthFixture } from "../../dashboard/script/healthSqlFixture";

export interface PermissionFixtureDatabase {
    execute: (text: string, reader?: boolean) => Promise<void>;
    query: (query: Query, reader: boolean | "dashboard") => Promise<Record<string, unknown>[]>;
}
interface PermissionEvidence { check: string[]; parity: ReportingV2Response[]; baselineGrantCount: number; finalGrantCount: number; authorizedGrantDelta: string[] }
/** Isolated fixture only; CLI accepts a disposable container ID, never a DB URL. */
export async function verifyPermissionFixture(database: PermissionFixtureDatabase): Promise<PermissionEvidence> {
    const root = path.resolve(__dirname, "../../database/observability");
    await database.execute(readFileSync(path.join(root, "001-schema.sql"), "utf8"));
    await database.execute(readFileSync(path.join(root, "002-diagnostic-error.sql"), "utf8"));
    await database.execute(readFileSync(path.join(root, "004-traffic-measurement.sql"), "utf8"));
    // These changes apply solely to the disposable fixture, never production.
    await database.execute(`REVOKE CREATE,TEMP ON DATABASE postgres FROM PUBLIC;
        REVOKE CREATE ON SCHEMA public FROM PUBLIC;
        CREATE SCHEMA support; REVOKE ALL ON SCHEMA support FROM PUBLIC;
        CREATE TABLE support.report (body text); REVOKE ALL ON support.report FROM PUBLIC;
        CREATE SEQUENCE observability.permission_fixture_seq; CREATE ROLE permission_fixture_member;
        CREATE ROLE cloud_admin NOLOGIN;`);
    await database.execute(readFileSync(path.join(root, "reporting-role.sql"), "utf8").replaceAll(':"database_name"', '"postgres"'));
    const identity = await database.query({ text: "SELECT current_user AS name", parameter: [] }, true);
    assert.equal(identity[0].name, "observability_reporting");
    const now = new Date(), today = new Date(now.toISOString().slice(0, 10) + "T00:00:00.000Z");
    const points = [new Date(today.getTime() - 2 * 86400000 + 3600000), new Date(today.getTime() - 86400000 + 3600000), new Date((today.getTime() + now.getTime()) / 2)];
    const times = points.map(point => `timestamptz '${point.toISOString()}'`).join(",");
    await database.execute(`INSERT INTO observability.event (occurred_at, received_at, kind, pathname, navigation_type)
        SELECT t,t,'navigation','/','initial' FROM unnest(ARRAY[${times}]) t;
        INSERT INTO observability.event (occurred_at, received_at, kind, pathname, tool_id, event_name)
        SELECT t,t,'analytic-event','/tool/calculator','calculator', e FROM unnest(ARRAY[${times}]) t, unnest(ARRAY['tool_opened','tool_executed','tool_executed']) e;
        INSERT INTO observability.event (occurred_at, received_at, kind, pathname, failure_category)
        SELECT t,t,'client-error','/','window-error' FROM unnest(ARRAY[${times}]) t;
        INSERT INTO observability.event (occurred_at, received_at, kind, pathname, metric_name, metric_value)
        SELECT t,t,'web-vital','/','LCP',v FROM unnest(ARRAY[${times}]) t, unnest(ARRAY[10,20,30,40]) v;
        SELECT observability.rollup_complete_day('${points[0].toISOString().slice(0,10)}');
        SELECT observability.rollup_complete_day('${points[1].toISOString().slice(0,10)}');`);
    const check = ["role template and effective restricted identity"];
    for (const range of RANGE) {
        const plan = rangePlan(range, now), query = reportingQuery(plan);
        const activity = await database.query(query.activity, true), vital = await database.query(query.vital, true), evidence = await database.query(query.evidence, true);
        const result = reportingModel({ schemaVersion: 1, range }, { activity, vital, evidence }, now);
        const selected = points.filter(point => point.toISOString() >= plan.start && point.toISOString() < plan.end).length;
        assert.equal(result.navigationCount, selected); assert.equal(result.toolOpenCount, selected);
        assert.equal(result.toolExecutionCount, selected * 2); assert.equal(result.clientErrorCount, selected);
        assert.equal(result.vital[0].value, selected ? 32.5 : null);
        assert.equal(result.health.state, "INSUFFICIENT_EVIDENCE");
        check.push(`${range}: restricted READ ONLY aggregate totals/vital/DTO`);
    }
    const denied = ["SELECT message FROM observability.error_diagnostic", "SELECT stack FROM observability.error_diagnostic",
        "SELECT body FROM support.report", "SELECT id FROM observability.event", "SELECT * FROM observability.event", "SELECT * FROM observability.daily_event",
        "SELECT deployment_environment,activity_context,referrer_host,navigation_type FROM observability.event",
        "SELECT deployment_environment,activity_context,referrer_host FROM observability.daily_event",
        "INSERT INTO observability.event (kind,pathname,navigation_type) VALUES ('navigation','/','initial')", "UPDATE observability.event SET pathname='/'", "DELETE FROM observability.event",
        "TRUNCATE observability.event", "SELECT nextval('observability.permission_fixture_seq')", "SELECT observability.maintain()",
        "CREATE TABLE public.forbidden (id int)"];
    for (const statement of denied) {
        const escaped = statement.replaceAll("'", "''");
        await database.execute(`SET ROLE observability_reporting; DO $$ BEGIN
            IF current_user <> 'observability_reporting' THEN RAISE EXCEPTION 'Wrong test identity'; END IF;
            BEGIN EXECUTE '${escaped}'; RAISE EXCEPTION 'Forbidden statement succeeded';
            EXCEPTION WHEN insufficient_privilege THEN NULL; END;
            END $$; RESET ROLE;`);
    }
    check.push(...denied.map(statement => `42501: ${statement}`));
    await assert.rejects(database.execute("SET ROLE permission_fixture_member", true), /permission denied to set role/i);
    await assert.rejects(database.execute("GRANT SELECT (pathname) ON observability.event TO permission_fixture_member", true), /read-only transaction/i);
    await database.execute("BEGIN READ WRITE; GRANT SELECT (pathname) ON observability.event TO permission_fixture_member; COMMIT", true);
    const delegated = await database.query({ text: "SELECT has_column_privilege('permission_fixture_member','observability.event','pathname','SELECT') AS allowed", parameter: [] }, false);
    assert.equal(delegated[0].allowed, false);
    check.push(...await verifyHealthFixture(database,root));
    const grantInventory: Query = { parameter: [], text: `SELECT c.relname AS relation, a.attname AS column_name
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE n.nspname = 'observability' AND c.relkind IN ('r','v','m','p','f') AND a.attnum > 0 AND NOT a.attisdropped
            AND has_column_privilege('observability_reporting', c.oid, a.attnum, 'SELECT') ORDER BY c.relname, a.attname` };
    const checks: Query = { parameter: [], text: `SELECT bool_and(NOT has_table_privilege('observability_reporting', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) AS tables,
        bool_and(NOT has_column_privilege('observability_reporting', c.oid, a.attnum, 'INSERT,UPDATE,REFERENCES,SELECT WITH GRANT OPTION')) AS columns
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
        WHERE n.nspname='observability' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped` };
    assert.deepEqual((await database.query(checks, true))[0], { tables: true, columns: true });
    check.push("no table ACL, column write ACL, column grant option or membership escalation");
    const fresh = await database.query(grantInventory, true);
    const columns = ["measurement_version", "traffic_class", "workflow_id", "acquisition_category"];
    for (const table of ["event", "daily_event"]) {
        const read = await database.query({ text: `SELECT ${columns.join(",")} FROM observability.${table} LIMIT 1`, parameter: [] }, true);
        assert(read.length);
    }
    assert.equal(fresh.length, 30);
    const upgrade = readFileSync(path.join(root, "reporting-role-v2-upgrade.sql"), "utf8").replace(/\r\n/g, "\n");
    const smokeQuery = reportingQuerySet({ schemaVersion: 2, range: "30d", trafficFilter: "external" }, rangePlan("30d", now), now.toISOString());
    assert((await database.query(smokeQuery[0], true)).length);
    assert.equal((await database.query(smokeQuery[3], true)).length, 1);
    const roleOid: Query = { text: "SELECT oid::text FROM pg_roles WHERE rolname=current_user", parameter: [] };
    const originalOid = await database.query(roleOid, true);
    // Return this disposable, qualified role to the exact predecessor column ACL.
    await database.execute(`REVOKE SELECT (${columns.join(",")}) ON observability.event, observability.daily_event FROM observability_reporting;`);
    const predecessor = await database.query(grantInventory, true);
    assert.equal(predecessor.length, 22);
    const diff = fresh.filter(item => !predecessor.some(old => JSON.stringify(old) === JSON.stringify(item)));
    const authorizedGrantDelta = diff.map(item => `${item.relation}.${item.column_name}`).sort();
    assert.deepEqual(authorizedGrantDelta,
        ["event", "daily_event"].flatMap(table => columns.map(column => `${table}.${column}`)).sort());
    await assert.rejects(database.query(smokeQuery[0], true), /42501/);
    await assert.rejects(database.query(smokeQuery[3], true), /42501/);
    check.push("predecessor SQLSTATE 42501 on the final v2 aggregate and coverage queries");
    // PostgreSQL attributes superuser grants to the bootstrap role. Model Neon's
    // recorded grantor in the disposable catalog without adding a second membership.
    const neonMembership = `GRANT observability_reporting TO postgres WITH ADMIN TRUE, INHERIT FALSE, SET FALSE;
        UPDATE pg_auth_members SET grantor = 'cloud_admin'::regrole
        WHERE roleid = 'observability_reporting'::regrole AND member = 'postgres'::regrole;`;
    const revokeNeonMembership = `UPDATE pg_auth_members SET grantor = 'postgres'::regrole
        WHERE roleid = 'observability_reporting'::regrole AND member = 'postgres'::regrole;
        REVOKE observability_reporting FROM postgres;`;
    for (const [prepare, undo, error] of [
        ["ALTER TABLE observability.event RENAME COLUMN acquisition_category TO fixture_hidden", "ALTER TABLE observability.event RENAME COLUMN fixture_hidden TO acquisition_category", /Migration 004 Reporting columns/],
        ["GRANT permission_fixture_member TO observability_reporting", "REVOKE permission_fixture_member FROM observability_reporting", /membership or ownership/],
        [neonMembership.replaceAll("postgres", "permission_fixture_member"),
            revokeNeonMembership.replace("member = 'postgres'", "member = 'permission_fixture_member'").replace("FROM postgres", "FROM permission_fixture_member"), /membership or ownership/],
        ["GRANT observability_reporting TO postgres WITH ADMIN TRUE, INHERIT FALSE, SET FALSE",
            "REVOKE observability_reporting FROM postgres", /membership or ownership/],
        [neonMembership.replace("INHERIT FALSE", "INHERIT TRUE"), revokeNeonMembership, /membership or ownership/],
        [neonMembership.replace("SET FALSE", "SET TRUE"), revokeNeonMembership, /membership or ownership/],
        [neonMembership.replace("ADMIN TRUE", "ADMIN FALSE"), revokeNeonMembership, /membership or ownership/],
        ["ALTER TABLE support.report OWNER TO observability_reporting", "ALTER TABLE support.report OWNER TO postgres", /membership or ownership/],
        ["GRANT SELECT (referrer_host) ON observability.event TO PUBLIC", "REVOKE SELECT (referrer_host) ON observability.event FROM PUBLIC", /column privileges/],
        ["GRANT SELECT ON observability.error_diagnostic TO observability_reporting", "REVOKE SELECT ON observability.error_diagnostic FROM observability_reporting", /table or sequence privileges/],
    ] as const) {
        await database.execute(prepare);
        await assert.rejects(database.execute(upgrade), error);
        await database.execute(undo);
        assert.deepEqual(await database.query(grantInventory, true), predecessor);
        check.push(`upgrade rejected fixture state: ${prepare}`);
    }
    const injected = upgrade.replace("IF phase = 1 THEN\n            GRANT", "IF phase = 2 THEN RAISE EXCEPTION 'fixture post-grant assertion failure'; END IF;\n        IF phase = 1 THEN\n            GRANT");
    assert.notEqual(injected, upgrade);
    await assert.rejects(database.execute(injected), /fixture post-grant assertion failure/);
    assert.deepEqual(await database.query(grantInventory, true), predecessor);
    check.push("post-grant assertion failure rolled back every new column read");
    await database.execute(upgrade);
    assert.deepEqual(await database.query(grantInventory, true), fresh);
    check.push("membership-free upgrade applied exactly eight column reads");
    await database.execute(`REVOKE SELECT (${columns.join(",")}) ON observability.event, observability.daily_event FROM observability_reporting;`);
    await database.execute(neonMembership);
    assert.deepEqual(await database.query(grantInventory, true), predecessor);
    await database.execute(upgrade);
    await database.execute(upgrade);
    assert.deepEqual(await database.query(grantInventory, true), fresh);
    assert.deepEqual(await database.query(roleOid, true), originalOid);
    check.push("exact Neon owner membership accepted on initial and repeated upgrade; eight SELECT columns only; same login role OID");
    const parity = await reportingParity(database);
    check.push("35 rows agree with Dashboard and independent scalar oracles; seven coverage/global comparisons");
    return { check, parity, baselineGrantCount: predecessor.length, finalGrantCount: fresh.length, authorizedGrantDelta };
}

async function reportingParity(database: PermissionFixtureDatabase): Promise<ReportingV2Response[]> {
    const now = new Date(), t = new Date(now.getTime() - 1000).toISOString();
    const oldDay = new Date(now.getTime() - 140 * 86_400_000).toISOString().slice(0, 10);
    await database.execute(`INSERT INTO observability.event (occurred_at,received_at,kind,pathname,navigation_type,measurement_version,traffic_class,acquisition_category)
        SELECT '${t}','${t}','navigation','/',n,2,c,a FROM (VALUES ('initial','external_candidate','search_referral'),('push','external_candidate','not_applicable'),
            ('initial','owner','internal_referral'),('initial','known_automated','no_referrer'),('initial','unknown','unknown')) f(n,c,a);
        INSERT INTO observability.event (occurred_at,received_at,kind,pathname,tool_id,event_name,measurement_version,traffic_class,acquisition_category)
        SELECT '${t}','${t}','analytic-event','/tool/calculator','calculator',e,2,'external_candidate','not_applicable' FROM unnest(ARRAY[
            'tool_opened','tool_interacted','tool_execution_attempted','tool_execution_succeeded','tool_calculation_ready','tool_result_copied','tool_result_download_requested']) f(e);
        INSERT INTO observability.event (occurred_at,received_at,kind,pathname,workflow_id,event_name,measurement_version,traffic_class,acquisition_category)
        SELECT '${t}','${t}','analytic-event','/','assemble-pdf-packet',e,2,'owner','not_applicable' FROM unnest(ARRAY[
            'workflow_opened','workflow_interacted','workflow_execution_attempted','workflow_execution_failed','workflow_result_copied','workflow_result_download_requested']) f(e);
        INSERT INTO observability.event (occurred_at,received_at,kind,pathname,tool_id,event_name)
        VALUES ('${t}','${t}','analytic-event','/tool/historic','historic','tool_executed'), ('${oldDay} 01:00Z','${oldDay} 01:00Z','analytic-event','/tool/historic','historic','tool_executed');
        SELECT observability.rollup_complete_day('${oldDay}');`);
    const monitorQuery = monitoringQuery(now);
    const monitoring = monitoringFromRow((await database.query(monitorQuery, true))[0], now);
    assert.deepEqual(monitoring, monitoringFromRow((await database.query(monitorQuery, "dashboard"))[0], now));
    const parity: ReportingV2Response[] = [];
    for (const range of RANGE) {
        const plan = rangePlan(range, now), dashboard = dashboardQuery(plan), healthAt = monitoring?.observedAt ?? plan.end;
        const [coverage] = await database.query(dashboard.measurementCoverage, "dashboard");
        const rows = await database.query(dashboard.measurement, "dashboard") as unknown as MeasurementRow[];
        const vital = await database.query(dashboard.vital, "dashboard");
        const audit = reportingQuery(plan, healthAt).evidence;
        const evidence = await database.query(audit, "dashboard");
        for (const trafficFilter of trafficFilterList) {
            const request = { schemaVersion: 2 as const, range, trafficFilter };
            const query = reportingQuerySet(request, plan, healthAt);
            const activity = await database.query(query[0], true);
            const restrictedVital = await database.query(query[1], true);
            const restrictedEvidence = await database.query(query[2], true);
            const restrictedCoverage = await database.query(query[3], true);
            assert.deepEqual(restrictedCoverage, [coverage]);
            assert.deepEqual(restrictedVital, vital);
            assert.deepEqual(restrictedEvidence, evidence);
            const report = reportingV2Model(request, [activity, restrictedVital, restrictedEvidence, restrictedCoverage], now, monitoring);
            const dashboardCoverage = measurementCoverageFromRow(plan, coverage);
            const scoped = usageModel(rows, dashboardCoverage, plan, dashboardSelection({ range, traffic: trafficFilter }));
            assert.deepEqual(report.vital, reportingVitals(vital, plan));
            assert.deepEqual(report.health, assessReportingHealth(healthAt, reportingDatabaseEvidence(evidence), monitoring));
            assert.deepEqual(report.dataQuality.observed, dashboardCoverage.observed);
            assert.equal(report.dataQuality.sourceStatus, dashboardCoverage.sourceStatus);
            assert.equal(report.dataQuality.version2Status, dashboardCoverage.version2Status);
            assert.deepEqual(report.traffic, { ...scoped.traffic, all: scoped.observed });
            assert.deepEqual(report.acquisition, scoped.acquisitionCount);
            const { tool, workflow } = scoped.lifecycle;
            assert.deepEqual(Object.values(report.totals), [scoped.count.navigation, scoped.count.entries, tool.opens, workflow.opens,
                tool.interactions, workflow.interactions, tool.attempts, tool.successes, tool.failures, tool.calculations, tool.copies, tool.downloads,
                workflow.attempts, workflow.successes, workflow.failures, workflow.copies, workflow.downloads, tool.legacy]);
            oracle(report, trafficFilter, plan.source);
            parity.push(report);
        }
    }
    return parity;
}

function oracle(report: ReportingV2Response, filter: TrafficFilter, source: "raw" | "daily") {
    if (filter === "external" || filter === "all") {
        assert.equal(report.totals.toolExecutionSuccessCount, 1);
        assert.equal(report.totals.toolCalculationReadyCount, 1);
        assert.equal(report.acquisition.search_referral, 1);
        assert(report.rankings.tools.entries.some(item => item.identity === "calculator"));
    }
    if (filter === "internal" || filter === "all") {
        assert.equal(report.totals.workflowExecutionFailureCount, 1);
        assert.equal(report.acquisition.internal_referral, 1);
        assert(report.rankings.workflows.entries.some(item => item.identity === "assemble-pdf-packet"));
    }
    if (filter === "automated") assert.equal(report.acquisition.no_referrer, 1);
    if (filter === "unknown" || filter === "all") {
        assert(report.rankings.tools.entries.some(item => item.identity === null));
        assert.equal(report.rankings.tools.entries.find(item => item.identity === null)?.lifecycle.legacy, source === "daily" ? 2 : 1);
    }
}
export function preparedFixtureQuery(query: Query, reader: boolean): string {
    const parameter = query.parameter.map(value => "'" + value.replaceAll("'", "''") + "'").join(",");
    const type = query.parameter.map(() => "text").join(",");
    return `${reader ? "SET ROLE observability_reporting;" : ""} BEGIN READ ONLY;
        PREPARE fixture ${type ? `(${type})` : ""} AS SELECT coalesce(json_agg(fixture_row), '[]'::json) AS result FROM (${query.text}) fixture_row;
        EXECUTE fixture${parameter ? `(${parameter})` : ""}; DEALLOCATE fixture; ROLLBACK;`;
}
async function main(): Promise<void> {
    const runId = `reporting-permission-${new Date().toISOString().replace(/[:.]/g,"-")}-${randomBytes(4).toString("hex")}`;
    const report = path.resolve("test-report", runId); mkdirSync(report, { recursive: true });
    process.stdout.write(`REPORTING_PERMISSION_RUN_ID: ${runId}\nReport: ${report}\n`);
    const container = process.env.REPORTING_TEST_POSTGRES_CONTAINER;
    if (!container || !/^[a-f0-9]{12,64}$/.test(container)) throw new Error("Disposable CI PostgreSQL container ID required");
    function sql(text: string, user = "postgres"): string { return execFileSync("docker", ["exec", "-i", container!, "psql", "-X", "-U", user, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-q", "-t", "-A"], { input: text, encoding: "utf8", windowsHide: true, timeout: 30000 }); }
    try {
        const evidence = await verifyPermissionFixture({ execute: async (text, reader) => { sql(text, reader ? "observability_reporting" : "postgres"); }, query: async (query, reader) => JSON.parse(sql(preparedFixtureQuery(query, false), reader === "dashboard" ? "observability_dashboard" : reader ? "observability_reporting" : "postgres").trim()) });
        writeFileSync(path.join(report,"results.json"), JSON.stringify({ runId, status: "PASS", ...evidence }, null, 2));
        process.stdout.write("Reporting permission fixture: PASS\n");
    } catch (error) { writeFileSync(path.join(report,"results.json"), JSON.stringify({ runId, status: "FAIL", diagnostic: String(error) })); throw new Error("Reporting permission fixture failed"); }
}
if (process.argv.includes("--docker")) main().catch(() => { process.stderr.write("Reporting permission fixture failed.\n"); process.exitCode = 1; });

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as nodeModule from "node:module";
import { pathToFileURL } from "node:url";
import { neonConfig } from "@neondatabase/serverless";
import { migrateObservability } from "./observabilityMigrate";
import { measurementCountQuery, measurementCoverageQuery, trafficFilterList, vitalQuery } from "../dashboard/src/lib/aggregateQuery";
import { RANGE, rangePlan } from "../dashboard/src/lib/range";
import { reportingQuery } from "../dashboard/src/lib/reportingQuery";
import { getAllOperationalWorkflow } from "../src/module/workflow/registry";

interface SmokeQuery { text: string; parameter: string[] }

const runId = `observability-db-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
const reportDir = path.resolve("test-report", runId);
const container = `iworkhere-observability-${runId.toLowerCase()}`;
const postgresImage = process.env.OBSERVABILITY_POSTGRES_IMAGE?.trim() || "postgres:17";
mkdirSync(reportDir, { recursive: true });
const log: string[] = [];
let containerId: string | undefined;
let cleaned = false;
let passed = false;

function docker(args: string[], input?: string): string {
    const result = spawnSync("docker", args, { windowsHide: true, shell: false, encoding: "utf8", input, timeout: 120_000 });
    log.push(`docker ${args.join(" ")}\n${result.stdout ?? ""}\n${result.stderr ?? ""}`);
    if (result.status !== 0) throw new Error("Disposable Postgres command failed; see report log.");
    return result.stdout;
}
function sql(source: string, role = "postgres"): string {
    return docker(["exec", "-i", container, "psql", "-U", role, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-P", "pager=off"], source);
}
function assertSql(condition: string, label: string): void {
    sql(`DO $$ BEGIN IF (${condition}) IS NOT TRUE THEN RAISE EXCEPTION '${label}'; END IF; END $$;`);
    log.push("PASS: " + label);
}

function assertQuery(query: SmokeQuery, condition: string, role = "observability_dashboard", prefix = ""): void {
    log.push("Query oracle: " + condition);
    sql(prefix + "PREPARE fixture_query AS WITH measured AS (" + query.text
        + ") SELECT 1 / CASE WHEN (" + condition + ") IS TRUE THEN 1 ELSE 0 END FROM measured;"
        + " EXECUTE fixture_query(" + query.parameter.map(literal).join(",") + ");", role);
}

interface NeonStatement { query: string; params: Array<string | null> }

function literal(value: string | null): string {
    return value === null ? "NULL" : "'" + value.replaceAll("'", "''") + "'";
}

interface FixtureModuleHook {
    resolve(specifier: string, context: unknown, next: (name: string, context: unknown) => unknown): unknown;
}

async function verifyMeasurement(): Promise<void> {
    // The fixture runs on Node 24. The project's Node 22 types predate registerHooks.
    const registerHooks: (hooks: FixtureModuleHook) => { deregister(): void } = Reflect.get(nodeModule, "registerHooks");
    const hook = registerHooks({
        resolve(specifier, context, next) {
            if (specifier === "server-only") return {
                url: pathToFileURL(path.resolve("node_modules/next/dist/compiled/server-only/empty.js")).href,
                format: "commonjs",
                shortCircuit: true,
            };
            return next(specifier, context);
        },
    });
    const { POST } = await import("../src/app/api/metric/route");
    const { createNetworkProvider } = await import("../src/module/analytics/networkProvider");
    hook.deregister();

    let failMigration = false;
    const previousFetch = neonConfig.fetchFunction;
    // Execute the real driver requests in the existing psql fixture without
    // exposing a database port or connecting to the HTTP endpoint.
    neonConfig.fetchFunction = async (_url: unknown, init: RequestInit) => {
        const request = JSON.parse(String(init.body)) as NeonStatement | { queries: NeonStatement[] };
        try {
            if ("queries" in request) {
                const queries = request.queries.map(item => item.query);
                if (queries[0] !== "SELECT pg_advisory_xact_lock(731804221)") throw new Error("Missing initial maintenance lock");
                if (failMigration) queries.push("SELECT 1/0");
                sql(["BEGIN", "SET LOCAL statement_timeout = '30s'", ...queries, "COMMIT"]
                    .map(query => query.trim().replace(/;$/, "") + ";").join("\n"));
                return Response.json({ results: queries.map(() => ({ rows: [], fields: [] })) });
            }
            if (!request.query.startsWith("INSERT INTO observability.event")) throw new Error("Unexpected fixture query");
            sql("PREPARE metric_insert AS " + request.query + "; EXECUTE metric_insert(" + request.params.map(literal).join(",") + ");");
            return Response.json({ rows: [], fields: [], rowCount: 1 });
        } catch {
            return Response.json({ message: "Isolated PostgreSQL command failed" }, { status: 400 });
        }
    };

    // The harness exits after this fixture. The URL is deliberately
    // non-routable and only used while the local bridge is installed.
    process.env.OBSERVABILITY_DATABASE_URL = "postgresql://fixture:fixture@fixture.invalid/postgres";
    process.env.OBSERVABILITY_PERSISTENCE_ENABLED = "true";
    try {
        await migrateObservability();
        const currentRoutine = "pg_get_functiondef('observability.rollup_complete_day(date)'::regprocedure) LIKE '%measurement_version%'";
        assertSql(currentRoutine, "atomic migration replay installs current rollup");
        assertSql("(SELECT sample_count = 4 AND p75 = 32.5 FROM observability.daily_vital WHERE metric_name = 'LCP' AND pathname = '/')", "migration replay preserves legacy all-traffic p75");
        failMigration = true;
        let rejected = false;
        try { await migrateObservability(); }
        catch { rejected = true; }
        if (!rejected) throw new Error("Injected last migration failure did not reject");
        assertSql(currentRoutine, "failed migration preserves the previous rollup");
        failMigration = false;
        const holder = spawn("docker", ["exec", container, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c",
            "BEGIN; SELECT pg_advisory_xact_lock(731804221); SELECT pg_sleep(6); COMMIT;"],
            { windowsHide: true, stdio: "ignore" });
        const lockReleased = new Promise<void>((resolve, reject) => {
            holder.once("error", reject);
            holder.once("exit", code => code === 0 ? resolve() : reject(new Error("Maintenance lock fixture failed")));
        });
        try {
            let acquired = false;
            for (let attempt = 0; attempt < 10 && !acquired; attempt++) {
                acquired = sql("SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND objid = 731804221 AND granted;").includes("(1 row)");
                if (!acquired) await new Promise(resolve => setTimeout(resolve, 100));
            }
            if (!acquired) throw new Error("Competing maintenance lock was not acquired");
            const started = performance.now();
            await migrateObservability();
            if (performance.now() - started < 1_000) throw new Error("Migration did not wait for the maintenance lock");
            log.push("PASS: migration serialized with the maintenance advisory lock");
        } finally {
            await lockReleased;
        }

        const base = { schemaVersion: 2, activityContext: "ordinary", timestamp: "2000-01-01T00:00:00Z", pathname: "/" };
        const tool = { toolId: "image-resizer", slug: "image-resizer" };
        const nav = { ...base, type: "navigation", navigationType: "initial" };
        async function send(body: unknown, expected = 204) {
            const response = await POST(new Request("https://iworkhere.space/api/metric", {
                method: "POST", body: JSON.stringify(body),
            }));
            if (response.status !== expected) throw new Error("Unexpected fixture metric status " + response.status);
        }
        process.env.VERCEL_ENV = "production";
        delete process.env.VERCEL;
        Reflect.set(process.env, "NODE_ENV", "production");
        const browser = {
            window: { location: { pathname: "/tool/image-resizer" } },
            localStorage: { getItem: () => "false" },
        };
        const pending: Promise<void>[] = [];
        const previousGlobals = Object.getOwnPropertyDescriptors(globalThis);
        try {
            process.env.NEXT_PUBLIC_OBSERVABILITY_ENABLED = "true";
            delete process.env.NEXT_PUBLIC_OBSERVABILITY_ACTIVITY_CONTEXT;
            Object.defineProperties(globalThis, {
                window: { configurable: true, value: browser.window },
                localStorage: { configurable: true, value: browser.localStorage },
                fetch: { configurable: true, value: (_url: string, init: RequestInit) => {
                    const promise = send(JSON.parse(String(init.body)));
                    pending.push(promise);
                    return promise;
                } },
            });
            const provider = createNetworkProvider();
            provider.track("tool_execution_attempted", tool);
            provider.track("tool_execution_succeeded", tool);
            await Promise.all(pending);
            if (pending.length !== 2) throw new Error("Controlled analytics producer did not send both events");
        } finally {
            for (const key of ["window", "localStorage", "fetch"]) {
                if (previousGlobals[key]) Object.defineProperty(globalThis, key, previousGlobals[key]);
                else Reflect.deleteProperty(globalThis, key);
            }
        }
        for (const activityContext of ["owner", "test"]) {
            for (const event of ["tool_execution_attempted", activityContext === "test" ? "tool_execution_failed" : "tool_execution_succeeded"]) {
                await send({ ...base, activityContext, type: "analytic-event", event, prop: tool });
            }
        }
        await send({ ...base, type: "analytic-event", event: "tool_calculation_ready", prop: tool });
        for (const event of ["tool_opened", "tool_interacted", "tool_result_copied", "tool_result_download_requested"]) {
            await send({ ...base, type: "analytic-event", event, prop: tool });
        }
        for (const referrerHostname of ["www.google.com", "notgoogle.com", "iworkhere.space", undefined]) {
            await send({ ...nav, referrerHostname });
        }
        await send({ ...nav, activityContext: "owner" });
        await send({ ...base, activityContext: "owner", type: "web-vital", name: "LCP", value: 25, delta: 25, id: "fixture-vital" });
        for (const [platform, node, activityContext] of [
            ["preview", "production", "owner"], ["development", "development", "ordinary"],
            ["production", "development", "ordinary"], ["production", "production", "unknown"],
        ]) {
            process.env.VERCEL_ENV = platform;
            Reflect.set(process.env, "NODE_ENV", node);
            await send({ ...nav, activityContext, navigationType: "push" });
        }
        const workflowId = getAllOperationalWorkflow()[0].slug;
        for (const event of ["workflow_opened", "workflow_interacted", "workflow_execution_attempted", "workflow_execution_succeeded",
            "workflow_execution_failed", "workflow_result_copied", "workflow_result_download_requested"]) {
            await send({ ...base, type: "analytic-event", event, prop: { workflowId } });
        }
        for (const extra of [{ trafficClass: "owner" }, { deploymentEnvironment: "production" }, { pathname: "/?private" }, { userAgent: "private" }]) {
            await send({ ...nav, ...extra }, 400);
        }
        process.env.OBSERVABILITY_PERSISTENCE_ENABLED = "false";
        await send(nav);
        assertSql("(SELECT count(*) FROM observability.event WHERE measurement_version = 2 AND occurred_at = received_at AND occurred_at > '2020-01-01') = 28", "server-timed durable rows exclude disabled and invalid requests");
        assertSql("(SELECT count(*) FROM observability.event WHERE kind = 'navigation' AND activity_context = 'owner' AND traffic_class = 'owner') = 1", "owner navigation remains internal in production");
        assertSql("(SELECT count(*) FROM observability.event WHERE tool_id IS NULL AND workflow_id IS NOT NULL AND event_name = 'workflow_execution_succeeded') = 1", "workflow identity is exclusive");
        assertSql("(SELECT count(DISTINCT acquisition_category) FROM observability.event WHERE measurement_version = 2 AND navigation_type = 'initial') = 4", "four initial acquisition categories");
        assertSql("(SELECT count(*) FROM observability.event WHERE traffic_class = 'preview' AND activity_context = 'owner') = 1", "preview preserves owner context independently");
        assertSql("(SELECT count(*) FROM observability.event WHERE measurement_version = 2 AND traffic_class = 'unknown') = 2", "unknown and contradictory configuration are unattributed");

        sql(`UPDATE observability.event SET occurred_at = date_trunc('day', now(), 'UTC') - interval '1 hour',
                received_at = date_trunc('day', now(), 'UTC') - interval '1 hour'
            WHERE measurement_version = 2 AND workflow_id IS NULL;
            UPDATE observability.event SET occurred_at = date_trunc('day', now(), 'UTC') + interval '10 minutes',
                received_at = date_trunc('day', now(), 'UTC') + interval '10 minutes'
            WHERE measurement_version = 2 AND workflow_id IS NOT NULL;
            INSERT INTO observability.event (occurred_at,received_at,kind,pathname,navigation_type,
                measurement_version,deployment_environment,activity_context,traffic_class,acquisition_category)
            SELECT t,t,'navigation','/','push',2,'production','ordinary','known_automated','not_applicable'
            FROM (SELECT date_trunc('day', now(), 'UTC') - interval '1 hour' AS t) fixture;`);
        sql("SELECT * FROM observability.maintain();");
        const clock = new Date();
        clock.setUTCHours(12, 0, 0, 0);
        const expected = { external: 18, internal: 7, automated: 1, unknown: 2, all: 28 };
        for (const filter of trafficFilterList) {
            for (const range of RANGE) {
                const query = measurementCountQuery(rangePlan(range, clock), filter);
                const condition = "coalesce(sum(count) FILTER (WHERE measurement_version = 2), 0) = " + expected[filter]
                    + (filter === "external" ? " AND sum(count) FILTER (WHERE measurement = 'success' AND tool_id IS NOT NULL) = 1"
                        + " AND sum(count) FILTER (WHERE measurement = 'success' AND workflow_id IS NOT NULL) = 1"
                        + " AND sum(count) FILTER (WHERE measurement = 'calculation_ready') = 1"
                        + " AND sum(count) FILTER (WHERE initial_entry) = 4"
                        + " AND sum(count) FILTER (WHERE measurement = 'navigation') = 4"
                        + " AND sum(count) FILTER (WHERE measurement = 'attempt') = 2"
                        + " AND sum(count) FILTER (WHERE measurement = 'failure' AND workflow_id IS NOT NULL) = 1"
                        + " AND sum(count) FILTER (WHERE measurement = 'open') = 2"
                        + " AND sum(count) FILTER (WHERE measurement = 'interaction') = 2"
                        + " AND sum(count) FILTER (WHERE measurement = 'clipboard_success') = 2"
                        + " AND sum(count) FILTER (WHERE measurement = 'download_request') = 2"
                        + " AND count(DISTINCT acquisition_category) FILTER (WHERE initial_entry) = 4"
                        + " AND bool_and(traffic_class = 'external_candidate' AND deployment_environment = 'production' AND activity_context = 'ordinary')" : "")
                    + (filter === "all" || filter === "unknown"
                        ? (range === "24h" ? "" : " AND sum(count) FILTER (WHERE measurement = 'legacy_execution' AND measurement_version = 1 AND traffic_class = 'unknown') = 2") : "");
                assertQuery(query, condition);
                log.push("PASS: " + range + " " + filter + " matches expected raw/rollup counts");
            }
        }
        for (const range of RANGE) {
            const plan = rangePlan(range, clock);
            assertQuery(measurementCoverageQuery(plan), "version1_count >= 0 AND version2_count = 28"
                + " AND missing_completed_days = 0 AND mismatched_completed_days = 0 AND pending_grace_days = 0"
                + " AND oldest_v2_raw_receipt < newest_v2_raw_receipt AND oldest_v2_rollup_day IS NOT NULL"
                + " AND range_exceeds_raw_retention = " + (plan.source === "daily"));
            const expectedVital = range === "24h" ? "(1, 25)" : plan.source === "daily" ? "(6, 65)" : "(5, 30)";
            assertQuery(vitalQuery(plan), "metric_name = 'LCP' AND (sample_count, value) = " + expectedVital);
            log.push("PASS: " + range + " version coverage and unchanged global LCP formula");
        }
        const yesterday = "((now() AT TIME ZONE 'UTC')::date - 1)";
        const grace = new Date(clock); grace.setUTCHours(3, 14, 59, 999);
        const afterGrace = new Date(clock); afterGrace.setUTCHours(3, 15, 0, 0);
        const missingMarker = "BEGIN; DELETE FROM observability.rollup_day WHERE day = " + yesterday + "; SET LOCAL ROLE observability_dashboard;";
        assertQuery(measurementCoverageQuery(rangePlan("180d", grace)), "pending_grace_days = 1 AND missing_completed_days = 0",
            "postgres", missingMarker);
        assertQuery(measurementCoverageQuery(rangePlan("180d", afterGrace)), "pending_grace_days = 0 AND missing_completed_days = 1 AND version2_count = 7",
            "postgres", missingMarker);
        assertQuery(measurementCoverageQuery(rangePlan("180d", afterGrace)), "mismatched_completed_days = 1",
            "postgres", "BEGIN; UPDATE observability.daily_event SET count = count + 1 WHERE day = " + yesterday
                + " AND measurement_version = 2; SET LOCAL ROLE observability_dashboard;");
        log.push("PASS: 03:15 UTC grace boundary, excluded unmarked daily rows, and retained rollup mismatch disclosure");
        assertSql("(SELECT sample_count = 5 AND p75 = 30 FROM observability.daily_vital WHERE metric_name = 'LCP' AND pathname = '/')", "all-traffic p75 combines the four legacy samples with the owner sample");
        assertSql("(SELECT count FROM observability.daily_event WHERE pathname = '/old' AND measurement_version = 1 AND traffic_class = 'unknown') = 1", "pruned legacy daily data stays unattributed");
        assertSql("(SELECT sum(count) FROM observability.daily_event WHERE event_name = 'tool_executed') = 2", "legacy executions remain distinct");
        sql("INSERT INTO observability.event (kind, pathname, navigation_type) VALUES ('navigation', '/legacy-writer', 'initial');");
        assertSql("(SELECT measurement_version = 1 AND traffic_class = 'unknown' FROM observability.event WHERE pathname = '/legacy-writer')", "legacy writer works on upgraded schema");
        sql(`DO $$ BEGIN
            BEGIN INSERT INTO observability.event (kind, pathname, event_name, tool_id, measurement_version, acquisition_category)
                VALUES ('analytic-event', '/', 'tool_executed', 'image-resizer', 2, 'not_applicable');
                RAISE EXCEPTION 'legacy execution accepted as version 2'; EXCEPTION WHEN check_violation THEN NULL; END;
            BEGIN INSERT INTO observability.event (kind, pathname, event_name, tool_id, workflow_id, measurement_version, acquisition_category)
                VALUES ('analytic-event', '/', 'workflow_opened', 'image-resizer', 'fixture-workflow', 2, 'not_applicable');
                RAISE EXCEPTION 'mixed workflow and tool identities accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
            BEGIN INSERT INTO observability.event (kind, pathname, navigation_type, traffic_class)
                VALUES ('navigation', '/', 'initial', 'invalid');
                RAISE EXCEPTION 'unsupported traffic class accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
            END $$;`);
        log.push("PASS: database rejected incompatible identities, version 2 legacy execution and invalid traffic enum");
        const reportingRole = readFileSync(path.resolve("database/observability/reporting-role.sql"), "utf8");
        sql("\\set database_name postgres\n" + reportingRole);
        sql("SELECT sum(count) FROM observability.daily_event WHERE event_name = 'tool_executed';", "observability_reporting");
        for (const range of ["7d", "180d"] as const) {
            const query = reportingQuery(rangePlan(range, clock));
            assertQuery(query.activity, "(SELECT executions FROM measured WHERE section = 'total') = 2", "observability_reporting");
            assertQuery(query.evidence, "missing_completed_days = 0 AND mismatched_completed_days = 0 AND pending_grace_days = 0",
                "observability_reporting", "SET TIME ZONE 'America/Los_Angeles';");
        }
        sql(`SET ROLE observability_reporting;
            SELECT count(*) FROM observability.event WHERE event_name = 'tool_executed';
            SELECT sum(count) FROM observability.daily_event WHERE event_name = 'tool_executed';
            DO $$ BEGIN
                BEGIN PERFORM referrer_host FROM observability.event; RAISE EXCEPTION 'unexpected column grant';
                EXCEPTION WHEN insufficient_privilege THEN NULL; END;
                BEGIN DELETE FROM observability.event; RAISE EXCEPTION 'unexpected write grant';
                EXCEPTION WHEN insufficient_privilege THEN NULL; END;
            END $$;`);
        log.push("PASS: reporting legacy projection is readable and unapproved referrer reads and writes are denied");
        sql(`INSERT INTO observability.event (occurred_at, received_at, kind, pathname, navigation_type)
            SELECT t, t, 'navigation', '/fixture-volume', 'initial'
            FROM (SELECT date_trunc('day', now(), 'UTC') - interval '120 days' AS t) fixture, generate_series(1, 20000);`);
        const volumeStarted = performance.now();
        await migrateObservability();
        sql("SET statement_timeout = '30s'; SELECT * FROM observability.maintain();");
        log.push("PASS: replay and maintenance on 20000 synthetic events in " + Math.round(performance.now() - volumeStarted) + " ms");
        assertSql("(SELECT sum(count) FROM observability.daily_event WHERE pathname = '/fixture-volume') = 20000", "synthetic volume preserved through rollup and pruning");
    } finally {
        neonConfig.fetchFunction = previousFetch;
    }
}

async function smoke(): Promise<void> {
    process.stdout.write(`OBSERVABILITY_DB_RUN_ID: ${runId}\nReport: ${reportDir}\n`);
    try {
        containerId = docker(["run", "--detach", "--pull", "never", "--network", "none", "--name", container,
            "--label", "iworkhere.observability.fixture=" + runId,
            "--env", "POSTGRES_HOST_AUTH_METHOD=trust", postgresImage]).trim();
        let ready = false;
        for (let attempt = 0; attempt < 60; attempt++) {
            const result = spawnSync("docker", ["exec", container, "pg_isready", "-U", "postgres"], { windowsHide: true, shell: false, encoding: "utf8" });
            if (result.status === 0) { ready = true; break; }
            await new Promise(resolve => setTimeout(resolve, 1000));
        }
        if (!ready) throw new Error("Disposable Postgres did not become ready.");
        const migrationDir = path.resolve("database/observability");
        const migrations = readdirSync(migrationDir).filter(name => /^\d{3}-[a-z0-9-]+\.sql$/.test(name)).sort();
        const source = migrations.map(name => readFileSync(path.join(migrationDir, name), "utf8"));
        sql("BEGIN; SET LOCAL statement_timeout = '30s'; SELECT pg_advisory_xact_lock(731804221);\n"
            + source.join("\n")
            + "\nDO $$ BEGIN IF pg_get_functiondef('observability.rollup_complete_day(date)'::regprocedure) NOT LIKE '%measurement_version%'"
            + " THEN RAISE EXCEPTION 'fresh installation did not install the measurement rollup'; END IF; END $$; ROLLBACK;");
        log.push("PASS: full ordered SQL installs the current routine on a fresh PostgreSQL database");
        for (const migration of source.slice(0, 3)) sql(migration);
        sql(`INSERT INTO observability.error_diagnostic
            (id, received_at, origin, severity, error_name, message, stack, cause, error_detail, component_stack, pathname, tool_id, boundary, failure_category, fingerprint, client_context, deployment_context)
            SELECT ('00000000-0000-4000-8000-00000000000' || ordinal)::uuid,
                timestamptz '2026-10-03 00:00:00+00' - age * interval '1 day',
                'client', 'error', 'TypeError', 'Resize worker initialization failed', 'TypeError: Resize worker initialization failed\n at resize (app.js:40:2)',
                '{"name":"RangeError","message":"nested worker cause"}'::jsonb,
                '{"name":"TypeError","message":"Resize worker initialization failed","errors":[{"name":"Error","message":"child failure"}]}'::jsonb,
                'at ResizeTool', '/tool/image-resizer', 'image-resizer', 'ToolErrorBoundary', 'tool-render-error', repeat('a', 64),
                '{"userAgent":"FixtureBrowser","online":false}'::jsonb, '{"commitSha":"fixture-commit","environment":"production"}'::jsonb
            FROM (VALUES (1,29), (2,30), (3,31)) fixture(ordinal, age);
            SELECT observability.prune_diagnostics(timestamptz '2026-10-03 00:00:00+00');`);
        assertSql("(SELECT count(*) FROM observability.error_diagnostic) = 2", "diagnostic cutoff count wrong");
        assertSql("EXISTS (SELECT 1 FROM observability.error_diagnostic WHERE id = '00000000-0000-4000-8000-000000000001')", "29-day diagnostic removed");
        assertSql("EXISTS (SELECT 1 FROM observability.error_diagnostic WHERE id = '00000000-0000-4000-8000-000000000002')", "exact 30-day boundary removed");
        assertSql("NOT EXISTS (SELECT 1 FROM observability.error_diagnostic WHERE id = '00000000-0000-4000-8000-000000000003')", "31-day diagnostic retained");
        assertSql("(SELECT bool_and(message = 'Resize worker initialization failed' AND stack LIKE '%app.js:40:2%' AND cause->>'message' = 'nested worker cause' AND error_detail->'errors'->0->>'message' = 'child failure') FROM observability.error_diagnostic)", "diagnostic fields lost");
        assertSql("(SELECT count(*) FROM pg_indexes WHERE schemaname = 'observability' AND tablename = 'error_diagnostic') = 5", "diagnostic indexes missing");
        sql(`SELECT observability.prune_diagnostics(timestamptz '2026-10-03 00:00:00+00');
            DO $$ BEGIN
                BEGIN INSERT INTO observability.error_diagnostic (id, origin, severity, error_name, message, error_detail, pathname, failure_category, fingerprint)
                    VALUES ('00000000-0000-4000-8000-000000000004', 'client', 'error', 'Error', repeat('x',4097), '{}', '/', 'unknown', repeat('a',64));
                    RAISE EXCEPTION 'oversized diagnostic accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
            END $$;`);
        sql(`INSERT INTO observability.event (occurred_at, received_at, kind, pathname, navigation_type)
            SELECT t, t, 'navigation', '/', 'initial' FROM (SELECT (now() AT TIME ZONE 'UTC')::date::timestamp AT TIME ZONE 'UTC' - interval '1 day' AS t) s;
            INSERT INTO observability.event (occurred_at, received_at, kind, pathname, tool_id, event_name)
            SELECT t, t, 'analytic-event', '/tool/image-resizer', 'image-resizer', 'tool_executed'
            FROM (SELECT (now() AT TIME ZONE 'UTC')::date::timestamp AT TIME ZONE 'UTC' - interval '1 day' AS t) s, generate_series(1, 2);
            INSERT INTO observability.event (occurred_at, received_at, kind, pathname, metric_name, metric_value)
            SELECT t, t, 'web-vital', '/', 'LCP', v FROM
            (SELECT (now() AT TIME ZONE 'UTC')::date::timestamp AT TIME ZONE 'UTC' - interval '1 day' AS t) s, unnest(ARRAY[10,20,30,40]) v;
            INSERT INTO observability.event (occurred_at, received_at, kind, pathname, failure_category, tool_id, device_class)
            SELECT t, t, 'client-error', '/tool/image-resizer', 'tool-render-error', 'image-resizer', 'mobile'
            FROM (SELECT (now() AT TIME ZONE 'UTC')::date::timestamp AT TIME ZONE 'UTC' - interval '1 day' AS t) s;
            INSERT INTO observability.event (occurred_at, received_at, kind, pathname, navigation_type)
            SELECT t, t, 'navigation', '/old', 'initial' FROM (SELECT now() - interval '100 days' AS t) s;
            SELECT observability.prune_raw();`);
        assertSql("(SELECT count(*) FROM observability.event WHERE pathname = '/old') = 1", "unrolled old event deleted");
        sql("SELECT * FROM observability.maintain();");
        assertSql("(SELECT sum(count) FROM observability.daily_event) = 5", "incorrect counts");
        assertSql("(SELECT sample_count = 4 AND p50 = 25 AND p75 = 32.5 AND p95 = 38.5 FROM observability.daily_vital WHERE metric_name = 'LCP')", "incorrect percentiles");
        assertSql("NOT EXISTS (SELECT 1 FROM observability.event WHERE pathname = '/old')", "rolled old event retained");
        assertSql("(SELECT count(*) FROM observability.rollup_day) = 2", "completion tracking failed");
        sql("SELECT * FROM observability.maintain();");
        assertSql("(SELECT sum(count) FROM observability.daily_event) = 5", "rerun doubled counts");
        sql(`INSERT INTO observability.event (occurred_at, received_at, kind, pathname, navigation_type)
            SELECT t, t, 'navigation', '/', 'initial' FROM
            (SELECT (now() AT TIME ZONE 'UTC')::date::timestamp AT TIME ZONE 'UTC' - interval '1 day' AS t) s;
            SELECT * FROM observability.maintain();`);
        assertSql("(SELECT sum(count) FROM observability.daily_event) = 6", "late recent receipt not recomputed");
        sql("SELECT * FROM observability.maintain();");
        assertSql("(SELECT sum(count) FROM observability.daily_event) = 6", "late rerun doubled counts");
        sql("SELECT observability.rollup_complete_day((now() AT TIME ZONE 'UTC')::date - 100);");
        assertSql("(SELECT count FROM observability.daily_event WHERE pathname = '/old') = 1", "pruned aggregate overwritten");
        sql(`INSERT INTO observability.event (kind, pathname, navigation_type) VALUES ('navigation', '/today', 'initial'); SELECT * FROM observability.maintain();`);
        assertSql("NOT EXISTS (SELECT 1 FROM observability.rollup_day WHERE day = (now() AT TIME ZONE 'UTC')::date)", "incomplete UTC day aggregated");
        assertSql("(SELECT count(*) FROM observability.event WHERE pathname = '/today') = 1", "current raw day deleted");
        for (const migration of source.slice(3)) sql(migration);
        assertSql("(SELECT count FROM observability.daily_event WHERE pathname = '/old' AND measurement_version = 1) = 1", "upgrade retained pruned legacy aggregate");
        // Execute the actual dashboard query plans against PostgreSQL, not a
        // mocked database. PREPARE keeps parameters separate from query text.
        const planResult = spawnSync(process.execPath, ["--import", "tsx", "dashboard/script/querySmokePlan.ts"], { windowsHide: true, shell: false, encoding: "utf8" });
        if (planResult.status !== 0) throw new Error("Isolated dashboard query-plan generation failed.");
        const planList: Array<{ range: string; query: Array<[string, SmokeQuery]> }> = JSON.parse(planResult.stdout);
        for (const plan of planList) {
            for (const [name, q] of plan.query) {
                const types = q.parameter.map(() => "text").join(",");
                const parameter = q.parameter.map(value => `'${value.replaceAll("'", "''")}'`).join(",");
                sql(`PREPARE smoke_${name} ${types ? `(${types})` : ""} AS ${q.text}; EXECUTE smoke_${name}${parameter ? `(${parameter})` : ""};`);
            }
        }
        const role = readFileSync(path.resolve("database/observability/dashboard-role.sql"), "utf8");
        sql(`\\set database_name postgres\n${role}`);
        assertSql("has_schema_privilege('observability_dashboard', 'observability', 'USAGE') AND NOT has_schema_privilege('observability_dashboard', 'observability', 'CREATE')", "dashboard schema permissions wrong");
        assertSql("has_table_privilege('observability_dashboard', 'observability.event', 'SELECT') AND NOT has_table_privilege('observability_dashboard', 'observability.event', 'INSERT,UPDATE,DELETE')", "dashboard table permissions wrong");
        assertSql("has_database_privilege('observability_dashboard', 'postgres', 'CONNECT') AND NOT has_database_privilege('observability_dashboard', 'postgres', 'CREATE,TEMPORARY')", "dashboard database permissions wrong");
        assertSql("NOT has_function_privilege('observability_dashboard', 'observability.maintain()', 'EXECUTE')", "dashboard can maintain");
        assertSql("has_table_privilege('observability_dashboard', 'observability.error_diagnostic', 'SELECT') AND NOT has_table_privilege('observability_dashboard', 'observability.error_diagnostic', 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')", "dashboard diagnostic grants wrong");
        assertSql("NOT has_function_privilege('observability_dashboard', 'observability.prune_diagnostics(timestamptz)', 'EXECUTE')", "dashboard can prune diagnostics");
        sql(`SET ROLE observability_dashboard; SELECT id, message, stack, cause FROM observability.error_diagnostic;
            DO $$ BEGIN
                BEGIN UPDATE observability.error_diagnostic SET message = 'unauthorized write'; RAISE EXCEPTION 'dashboard write succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
                BEGIN DELETE FROM observability.error_diagnostic; RAISE EXCEPTION 'dashboard delete succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
            END $$; RESET ROLE;`);
        sql("SET ROLE observability_dashboard; SELECT count(*) FROM observability.daily_event; RESET ROLE;");
        // An injected SQL failure must roll back day replacement, completion
        // tracking AND pruning; no old event can disappear on a partial run.
        sql(`INSERT INTO observability.event (occurred_at, received_at, kind, pathname, metric_name, metric_value)
            SELECT t, t, 'web-vital', '/rollback', 'LCP', 100 FROM (SELECT now() - interval '110 days' AS t) s;
            CREATE FUNCTION observability.fixture_fail_vital() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture rollup failure'; END; $$;
            CREATE TRIGGER fixture_rollup_failure BEFORE INSERT ON observability.daily_vital FOR EACH ROW EXECUTE FUNCTION observability.fixture_fail_vital();
            DO $$ BEGIN
                BEGIN PERFORM observability.maintain(); RAISE EXCEPTION 'failed rollup unexpectedly succeeded';
                EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'fixture rollup failure' THEN RAISE; END IF; END;
            END $$;`);
        assertSql("(SELECT count(*) FROM observability.event WHERE pathname = '/rollback') = 1", "failed rollup pruned raw data");
        assertSql("NOT EXISTS (SELECT 1 FROM observability.rollup_day WHERE day = ((now() - interval '110 days') AT TIME ZONE 'UTC')::date)", "failed rollup marked complete");
        assertSql("(SELECT sum(count) FROM observability.daily_event) = 6", "failed rollup changed counts");
        sql("DROP TRIGGER fixture_rollup_failure ON observability.daily_vital; DROP FUNCTION observability.fixture_fail_vital();");
        sql(`DO $$ BEGIN
            BEGIN INSERT INTO observability.event (kind, pathname, navigation_type) VALUES ('navigation', '/?private', 'initial'); RAISE EXCEPTION 'unsafe path accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
            BEGIN INSERT INTO observability.event (kind, pathname, navigation_type, device_class) VALUES ('navigation', '/', 'initial', 'phone-model'); RAISE EXCEPTION 'unsafe device accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
            BEGIN PERFORM observability.rollup_complete_day((now() AT TIME ZONE 'UTC')::date); RAISE EXCEPTION 'current day accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Only complete UTC days can be rolled up' THEN RAISE; END IF; END;
            END $$;`);
        await verifyMeasurement();
        passed = true;
    } finally {
        const receipt = path.join(reportDir, "postgres.log");
        try {
            if (containerId) {
                const identity = docker(["inspect", "--format", '{{.Id}} {{index .Config.Labels "iworkhere.observability.fixture"}}', container]).trim();
                if (identity !== containerId + " " + runId) throw new Error("Disposable container identity changed");
                log.push("Retirement intent: remove isolated fixture " + identity);
                writeFileSync(receipt, log.join("\n"));
                if (!readFileSync(receipt, "utf8").includes(identity)) throw new Error("Could not verify retirement receipt");
                docker(["rm", "--force", containerId]);
                cleaned = true;
            }
        } finally {
            writeFileSync(receipt, log.join("\n"));
            writeFileSync(path.join(reportDir, "summary.json"), JSON.stringify({ runId, passed, container, image: postgresImage, cleaned }, null, 2));
        }
    }
    process.stdout.write("Disposable Postgres schema/rollup/retention smoke passed.\n");
}
smoke().catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });

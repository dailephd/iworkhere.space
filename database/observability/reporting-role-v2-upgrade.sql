-- Manual operator template. Run with psql ON_ERROR_STOP=1 in the verified
-- existing observability database as the owner, after migration 004.
-- This transaction only extends the existing LOGIN role's column reads.
BEGIN;
SET LOCAL search_path = pg_catalog;
SELECT pg_advisory_xact_lock(731804221);

DO $audit$
DECLARE
    reader pg_roles%ROWTYPE;
    db oid := (SELECT oid FROM pg_database WHERE datname = current_database());
    db_owner oid := (SELECT datdba FROM pg_database WHERE oid = db);
    neon_grantor oid := (SELECT oid FROM pg_roles WHERE rolname = 'cloud_admin');
    health oid := to_regprocedure('observability.health_summary(timestamptz)');
    extension_columns text[] := ARRAY['measurement_version','traffic_class','workflow_id','acquisition_category'];
    spec record;
    col text;
    relation oid;
    extension_count integer;
    phase integer;
BEGIN
    SELECT * INTO reader FROM pg_roles WHERE rolname = 'observability_reporting';
    IF NOT FOUND OR NOT reader.rolcanlogin OR reader.rolsuper OR reader.rolcreatedb OR reader.rolcreaterole
       OR reader.rolreplication OR reader.rolinherit OR reader.rolbypassrls THEN
        RAISE EXCEPTION 'Unexpected Reporting role attributes';
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_auth_members m
        WHERE m.member = reader.oid OR (
            m.roleid = reader.oid AND (
                m.member IS DISTINCT FROM db_owner
                OR m.grantor IS DISTINCT FROM neon_grantor
                OR NOT m.admin_option OR m.inherit_option OR m.set_option
            )
        )
    )
       OR EXISTS (SELECT 1 FROM pg_shdepend WHERE refclassid = 'pg_authid'::regclass AND refobjid = reader.oid AND deptype = 'o') THEN
        RAISE EXCEPTION 'Unexpected Reporting membership or ownership';
    END IF;
    IF NOT coalesce(reader.rolconfig @> ARRAY['default_transaction_read_only=on','statement_timeout=15s','idle_in_transaction_session_timeout=15s'], false)
       OR EXISTS (SELECT 1 FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) setting
            WHERE s.setrole = reader.oid AND s.setdatabase = db
            AND split_part(setting,'=',1) IN ('default_transaction_read_only','statement_timeout','idle_in_transaction_session_timeout')) THEN
        RAISE EXCEPTION 'Unexpected Reporting connection defaults';
    END IF;

    FOR phase IN 1..2 LOOP
        IF NOT has_database_privilege(reader.oid, db, 'CONNECT')
           OR has_database_privilege(reader.oid, db, 'CREATE,TEMP,CONNECT WITH GRANT OPTION')
           OR NOT has_schema_privilege(reader.oid, 'observability', 'USAGE')
           OR EXISTS (SELECT 1 FROM pg_namespace n WHERE has_schema_privilege(reader.oid, n.oid, 'CREATE,USAGE WITH GRANT OPTION')
               OR (n.nspname NOT IN ('observability','public','information_schema','pg_catalog') AND n.nspname !~ '^pg_(temp|toast)'
                   AND has_schema_privilege(reader.oid, n.oid, 'USAGE'))) THEN
            RAISE EXCEPTION 'Unexpected Reporting database or schema privileges';
        END IF;
        IF health IS NULL OR NOT has_function_privilege(reader.oid, health, 'EXECUTE')
           OR has_function_privilege(reader.oid, health, 'EXECUTE WITH GRANT OPTION')
           OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                 WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
                 AND p.oid <> health AND has_function_privilege(reader.oid, p.oid, 'EXECUTE')) THEN
            RAISE EXCEPTION 'Unexpected Reporting function privileges';
        END IF;
        IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema' AND CASE
                WHEN c.relkind = 'S' THEN has_sequence_privilege(reader.oid, c.oid, 'USAGE,SELECT,UPDATE')
                WHEN c.relkind IN ('r','v','m','p','f') THEN
                    has_table_privilege(reader.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                    OR (current_setting('server_version_num')::int >= 170000 AND has_table_privilege(reader.oid, c.oid, 'MAINTAIN'))
                ELSE false END) THEN
            RAISE EXCEPTION 'Unexpected Reporting table or sequence privileges';
        END IF;

        extension_count := 0;
        FOR spec IN SELECT * FROM (VALUES
            ('event', ARRAY['occurred_at','received_at','kind','pathname','tool_id','event_name','failure_category','metric_name','metric_value','device_class'], true),
            ('daily_event', ARRAY['day','kind','pathname','tool_id','event_name','failure_category','count'], true),
            ('daily_vital', ARRAY['day','metric_name','sample_count','p75'], false),
            ('rollup_day', ARRAY['day'], false)) AS allowed(name, baseline, extended)
        LOOP
            relation := to_regclass('observability.' || spec.name);
            IF relation IS NULL OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = relation AND relkind = 'r') THEN
                RAISE EXCEPTION 'Required Reporting relation missing';
            END IF;
            FOREACH col IN ARRAY spec.baseline LOOP
                IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = relation AND attname = col AND NOT attisdropped)
                   OR NOT has_column_privilege(reader.oid, relation, col, 'SELECT') THEN
                    RAISE EXCEPTION 'Reporting predecessor read missing';
                END IF;
            END LOOP;
            IF spec.extended THEN
                FOREACH col IN ARRAY extension_columns LOOP
                    IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = relation AND attname = col AND NOT attisdropped
                        AND atttypid = CASE WHEN col = 'measurement_version' THEN 'smallint'::regtype ELSE 'text'::regtype END) THEN
                        RAISE EXCEPTION 'Migration 004 Reporting columns missing or incompatible';
                    END IF;
                    IF has_column_privilege(reader.oid, relation, col, 'SELECT') THEN
                        extension_count := extension_count + 1;
                    END IF;
                END LOOP;
            END IF;
        END LOOP;
        IF (phase = 1 AND extension_count NOT IN (0,8)) OR (phase = 2 AND extension_count <> 8) THEN
            RAISE EXCEPTION 'Unexpected partial Reporting extension';
        END IF;
        IF EXISTS (SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema' AND c.relkind IN ('r','v','m','p','f')
              AND a.attnum > 0 AND NOT a.attisdropped AND (
                has_column_privilege(reader.oid,c.oid,a.attnum,'INSERT,UPDATE,REFERENCES,SELECT WITH GRANT OPTION')
                OR (has_column_privilege(reader.oid,c.oid,a.attnum,'SELECT') AND NOT (
                    n.nspname = 'observability' AND CASE c.relname
                        WHEN 'event' THEN a.attname = ANY(ARRAY['occurred_at','received_at','kind','pathname','tool_id','event_name','failure_category','metric_name','metric_value','device_class'] || extension_columns)
                        WHEN 'daily_event' THEN a.attname = ANY(ARRAY['day','kind','pathname','tool_id','event_name','failure_category','count'] || extension_columns)
                        WHEN 'daily_vital' THEN a.attname IN ('day','metric_name','sample_count','p75')
                        WHEN 'rollup_day' THEN a.attname = 'day'
                        ELSE false END)))) THEN
            RAISE EXCEPTION 'Unexpected Reporting column privileges';
        END IF;

        IF phase = 1 THEN
            GRANT SELECT (measurement_version, traffic_class, workflow_id, acquisition_category)
                ON observability.event TO observability_reporting;
            GRANT SELECT (measurement_version, traffic_class, workflow_id, acquisition_category)
                ON observability.daily_event TO observability_reporting;
        END IF;
    END LOOP;
END $audit$;
COMMIT;

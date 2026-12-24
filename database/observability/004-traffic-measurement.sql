-- Add provenance with version 1 defaults so old writers and retained history remain valid.
ALTER TABLE observability.event
    ADD COLUMN IF NOT EXISTS measurement_version smallint NOT NULL DEFAULT 1 CHECK (measurement_version IN (1, 2)),
    ADD COLUMN IF NOT EXISTS deployment_environment text NOT NULL DEFAULT 'unknown' CHECK (deployment_environment IN ('production', 'preview', 'development', 'unknown')),
    ADD COLUMN IF NOT EXISTS activity_context text NOT NULL DEFAULT 'unknown' CHECK (activity_context IN ('ordinary', 'owner', 'test', 'synthetic', 'unknown')),
    ADD COLUMN IF NOT EXISTS traffic_class text NOT NULL DEFAULT 'unknown' CHECK (traffic_class IN ('owner', 'development', 'preview', 'automated_test', 'known_automated', 'external_candidate', 'unknown')),
    ADD COLUMN IF NOT EXISTS workflow_id text CHECK (workflow_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
    ADD COLUMN IF NOT EXISTS acquisition_category text NOT NULL DEFAULT 'unknown' CHECK (acquisition_category IN ('search_referral', 'external_referral', 'internal_referral', 'no_referrer', 'unknown', 'not_applicable'));
-- statement-break
ALTER TABLE observability.daily_event
    ADD COLUMN IF NOT EXISTS measurement_version smallint NOT NULL DEFAULT 1 CHECK (measurement_version IN (1, 2)),
    ADD COLUMN IF NOT EXISTS deployment_environment text NOT NULL DEFAULT 'unknown' CHECK (deployment_environment IN ('production', 'preview', 'development', 'unknown')),
    ADD COLUMN IF NOT EXISTS activity_context text NOT NULL DEFAULT 'unknown' CHECK (activity_context IN ('ordinary', 'owner', 'test', 'synthetic', 'unknown')),
    ADD COLUMN IF NOT EXISTS traffic_class text NOT NULL DEFAULT 'unknown' CHECK (traffic_class IN ('owner', 'development', 'preview', 'automated_test', 'known_automated', 'external_candidate', 'unknown')),
    ADD COLUMN IF NOT EXISTS workflow_id text NOT NULL DEFAULT '' CHECK (workflow_id = '' OR workflow_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
    ADD COLUMN IF NOT EXISTS acquisition_category text NOT NULL DEFAULT 'unknown' CHECK (acquisition_category IN ('search_referral', 'external_referral', 'internal_referral', 'no_referrer', 'unknown', 'not_applicable'));
-- statement-break
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_constraint
        WHERE conrelid = 'observability.event'::regclass AND conname = 'event_measurement_check') THEN
        ALTER TABLE observability.event
            DROP CONSTRAINT event_event_name_check,
            DROP CONSTRAINT event_check1,
            ADD CONSTRAINT event_measurement_check CHECK ((
                (measurement_version = 1 AND deployment_environment = 'unknown' AND activity_context = 'unknown' AND traffic_class = 'unknown' AND acquisition_category = 'unknown'
                    AND workflow_id IS NULL AND (kind <> 'analytic-event' OR (tool_id IS NOT NULL AND event_name IN ('tool_opened', 'tool_executed', 'tool_result_copied', 'tool_mode_changed'))))
                OR
                (measurement_version = 2
                    AND (kind <> 'analytic-event' OR
                        ((tool_id IS NOT NULL AND workflow_id IS NULL AND event_name IN ('tool_opened', 'tool_interacted', 'tool_execution_attempted', 'tool_execution_succeeded', 'tool_execution_failed', 'tool_calculation_ready', 'tool_result_copied', 'tool_result_download_requested', 'tool_mode_changed'))
                         OR (tool_id IS NULL AND workflow_id IS NOT NULL AND event_name IN ('workflow_opened', 'workflow_interacted', 'workflow_execution_attempted', 'workflow_execution_succeeded', 'workflow_execution_failed', 'workflow_result_copied', 'workflow_result_download_requested'))))
                    AND ((kind = 'navigation' AND navigation_type = 'initial' AND acquisition_category <> 'not_applicable')
                         OR ((kind <> 'navigation' OR navigation_type <> 'initial') AND acquisition_category = 'not_applicable'))
                    AND (referrer_host IS NULL OR navigation_type = 'initial'))
            ) IS TRUE),
            ADD CONSTRAINT event_kind_payload_check CHECK ((
                (kind = 'navigation' AND tool_id IS NULL AND event_name IS NULL AND metric_name IS NULL AND metric_value IS NULL AND metric_rating IS NULL AND failure_category IS NULL AND navigation_type IN ('initial', 'push', 'replace', 'traverse')) OR
                (kind = 'analytic-event' AND event_name IS NOT NULL AND metric_name IS NULL AND metric_value IS NULL AND metric_rating IS NULL AND failure_category IS NULL AND referrer_host IS NULL AND navigation_type IS NULL) OR
                (kind = 'web-vital' AND tool_id IS NULL AND event_name IS NULL AND metric_name IS NOT NULL AND metric_value IS NOT NULL AND failure_category IS NULL AND referrer_host IS NULL) OR
                (kind = 'client-error' AND failure_category IS NOT NULL AND event_name IS NULL AND metric_name IS NULL AND metric_value IS NULL AND metric_rating IS NULL AND referrer_host IS NULL AND navigation_type IS NULL)
            ) IS TRUE AND (kind = 'analytic-event' OR workflow_id IS NULL));
    END IF;
    IF NOT EXISTS (SELECT FROM pg_constraint
        WHERE conrelid = 'observability.daily_event'::regclass AND conname = 'daily_event_measurement_pkey') THEN
        ALTER TABLE observability.daily_event
            DROP CONSTRAINT daily_event_pkey,
            ADD CONSTRAINT daily_event_measurement_pkey PRIMARY KEY
                (day, kind, pathname, tool_id, event_name, failure_category, device_class, referrer_host,
                 measurement_version, deployment_environment, activity_context, traffic_class, workflow_id, acquisition_category),
            ADD CONSTRAINT daily_event_measurement_check CHECK (
                (measurement_version = 1 AND deployment_environment = 'unknown' AND activity_context = 'unknown' AND traffic_class = 'unknown' AND acquisition_category = 'unknown' AND workflow_id = '')
                OR (measurement_version = 2 AND (
                    (kind = 'analytic-event' AND acquisition_category = 'not_applicable' AND (
                        (tool_id <> '' AND workflow_id = '' AND event_name IN ('tool_opened', 'tool_interacted', 'tool_execution_attempted', 'tool_execution_succeeded', 'tool_execution_failed', 'tool_calculation_ready', 'tool_result_copied', 'tool_result_download_requested', 'tool_mode_changed'))
                        OR (tool_id = '' AND workflow_id <> '' AND event_name IN ('workflow_opened', 'workflow_interacted', 'workflow_execution_attempted', 'workflow_execution_succeeded', 'workflow_execution_failed', 'workflow_result_copied', 'workflow_result_download_requested'))))
                    OR (kind = 'navigation' AND tool_id = '' AND workflow_id = '' AND event_name = '')
                    OR (kind = 'client-error' AND workflow_id = '' AND event_name = '' AND acquisition_category = 'not_applicable')
                ))
            );
    END IF;
END;
$$;
-- statement-break
CREATE OR REPLACE FUNCTION observability.rollup_complete_day(target_day date)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    day_start timestamptz := target_day::timestamp AT TIME ZONE 'UTC';
    day_end timestamptz := (target_day + 1)::timestamp AT TIME ZONE 'UTC';
BEGIN
    PERFORM pg_advisory_xact_lock(731804221);
    IF target_day IS NULL OR target_day >= (now() AT TIME ZONE 'UTC')::date THEN
        RAISE EXCEPTION 'Only complete UTC days can be rolled up';
    END IF;
    -- Never replace historical aggregates from already-pruned partial raw data.
    IF target_day < (now() AT TIME ZONE 'UTC')::date - 3
       AND EXISTS (SELECT 1 FROM observability.rollup_day WHERE day = target_day) THEN
        RETURN;
    END IF;
    DELETE FROM observability.daily_event WHERE day = target_day;
    INSERT INTO observability.daily_event (day, kind, pathname, tool_id, event_name, failure_category, device_class, referrer_host, measurement_version, deployment_environment, activity_context, traffic_class, workflow_id, acquisition_category, count)
    SELECT target_day, kind, pathname, coalesce(tool_id, ''), coalesce(event_name, ''), coalesce(failure_category, ''), device_class, coalesce(referrer_host, ''), measurement_version, deployment_environment,
        activity_context, traffic_class, coalesce(workflow_id, ''), acquisition_category, count(*)
    FROM observability.event
    WHERE occurred_at >= day_start AND occurred_at < day_end AND kind <> 'web-vital'
    GROUP BY kind, pathname, tool_id, event_name, failure_category, device_class, referrer_host,
        measurement_version, deployment_environment, activity_context, traffic_class, workflow_id, acquisition_category;

    DELETE FROM observability.daily_vital WHERE day = target_day;
    INSERT INTO observability.daily_vital (day, pathname, metric_name, device_class, sample_count, p50, p75, p95)
    SELECT target_day, pathname, metric_name, device_class, count(*),
        percentile_cont(0.50) WITHIN GROUP (ORDER BY metric_value),
        percentile_cont(0.75) WITHIN GROUP (ORDER BY metric_value),
        percentile_cont(0.95) WITHIN GROUP (ORDER BY metric_value)
    FROM observability.event
    WHERE occurred_at >= day_start AND occurred_at < day_end AND kind = 'web-vital'
    GROUP BY pathname, metric_name, device_class;

    INSERT INTO observability.rollup_day (day, completed_at) VALUES (target_day, now())
    ON CONFLICT (day) DO UPDATE SET completed_at = EXCLUDED.completed_at;
END;
$$;

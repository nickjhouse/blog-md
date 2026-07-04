-- Data retention: prune the unbounded-growth tables.
--
-- Why: analytics_events (a row per pageview/share/search event) and
-- post_revisions (a row per manual save) grow forever, against Supabase free
-- tier's 500MB ceiling. error_alerts and newsletter_confirmations grow slowly
-- but also never shrink. private.prune_data() below applies the retention
-- policy; schedule it with pg_cron (see README — runs daily at 03:30, after
-- the 03:00 backup so each backup captures data before it's pruned):
--
--   select cron.schedule('prune-data', '30 3 * * *',
--     $job$ select private.prune_data(); $job$);
--
-- Retention policy (all values live here, in one place):
--   * analytics_events           older than 180 days (dashboard reads 30-day
--                                windows; 6x headroom for future longer views)
--   * post_revisions             keep the newest 30 per post (per-post cap, not
--                                time-based: an old post's history shouldn't
--                                vanish from age alone; bounded by post count)
--   * error_alerts               last_seen older than 90 days (per-fingerprint
--                                aggregate rows; a recurring error simply
--                                recreates its row)
--   * newsletter_confirmations   expired more than 7 days ago (never-confirmed
--                                double-opt-in tokens; nothing else deletes them)

-- The composite (name, created_at DESC) index can't serve a bare created_at
-- range scan — this covers both the prune's DELETE and the range filter inside
-- analytics_summary(p_days).
CREATE INDEX IF NOT EXISTS "analytics_events_created_idx"
  ON "public"."analytics_events" USING "btree" ("created_at");

-- Covers the prune's expires_at range delete.
CREATE INDEX IF NOT EXISTS "newsletter_confirmations_expires_idx"
  ON "public"."newsletter_confirmations" USING "btree" ("expires_at");

-- Same conventions as the other private-schema helpers: SECURITY DEFINER with
-- a pinned search_path. The private schema isn't exposed through the API, and
-- EXECUTE is revoked from PUBLIC below — only pg_cron (running as postgres)
-- and service-role sessions can call it. Returns per-table deleted-row counts
-- so cron.job_run_details shows what each run did.
CREATE OR REPLACE FUNCTION "private"."prune_data"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_analytics     bigint;
  v_revisions     bigint;
  v_errors        bigint;
  v_confirmations bigint;
begin
  delete from public.analytics_events
  where created_at < now() - interval '180 days';
  get diagnostics v_analytics = row_count;

  -- Keep the newest 30 revisions per post; delete the rest. The existing
  -- (post_id, created_at DESC) index serves the window scan.
  delete from public.post_revisions pr
  using (
    select id
    from (
      select id,
             row_number() over (
               partition by post_id
               order by created_at desc, id desc
             ) as rn
      from public.post_revisions
    ) ranked
    where rn > 30
  ) stale
  where pr.id = stale.id;
  get diagnostics v_revisions = row_count;

  delete from public.error_alerts
  where last_seen < now() - interval '90 days';
  get diagnostics v_errors = row_count;

  delete from public.newsletter_confirmations
  where expires_at < now() - interval '7 days';
  get diagnostics v_confirmations = row_count;

  return jsonb_build_object(
    'analytics_events', v_analytics,
    'post_revisions', v_revisions,
    'error_alerts', v_errors,
    'newsletter_confirmations', v_confirmations
  );
end;
$$;

ALTER FUNCTION "private"."prune_data"() OWNER TO "postgres";

REVOKE ALL ON FUNCTION "private"."prune_data"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "private"."prune_data"() TO "service_role";

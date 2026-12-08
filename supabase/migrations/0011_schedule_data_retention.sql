-- Schedule the nightly data-retention cleanup automatically.
--
-- private.prune_data() (migration 0006) used to need a manual
-- cron.schedule(...) in the SQL Editor. Scheduling it here means a fresh
-- install (via /setup or `supabase db push`) gets it with no extra step.
--
-- 03:30 UTC: after the Worker's 03:00 UTC backup, so each backup captures the
-- data before it's pruned. pg_cron is installed by the baseline migration.
--
-- cron.schedule() with a job name updates that job if it already exists, so
-- installs that scheduled 'prune-data' by hand end up with exactly one job.
-- To stop it: select cron.unschedule('prune-data');
select cron.schedule(
  'prune-data',
  '30 3 * * *',
  $job$ select private.prune_data(); $job$
);

-- Older installs scheduled the newsletter and backup jobs here in pg_cron too.
-- Those now run on the Worker's Cloudflare Cron Trigger (wrangler.jsonc), so
-- the old pg_cron copies would only run them twice. Remove them if present.
select cron.unschedule(jobid)
from cron.job
where jobname in ('auto-newsletter', 'db-backup');

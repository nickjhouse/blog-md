-- One-time /setup wizard lock. /setup (src/app/setup) claims this atomically
-- (`update … where setup_completed_at is null`) when it creates the first admin;
-- once set, /setup is a 404 forever. Existing installs that predate the wizard
-- already have an admin, which locks /setup on its own — this column stays null
-- for them and nothing changes.
alter table public.site_settings
  add column if not exists setup_completed_at timestamp with time zone;

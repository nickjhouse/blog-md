-- Records which blog-md database update this site's database is on, so the
-- site itself can tell when an update brought SQL that hasn't been run yet
-- and show the admin an "Update database" banner (src/lib/schema-version.ts).
--
-- EVERY migration from this one on ends by raising schema_version to its own
-- number, whichever way it runs (/setup, /admin/updates, `supabase db push`
-- or pasted into the SQL Editor). `npm test` checks for that line.
alter table public.site_settings
  add column if not exists schema_version integer not null default 0;

update public.site_settings set schema_version = greatest(schema_version, 12);

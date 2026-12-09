-- Optional dark-mode version of the brand mark (Settings → Brand mark).
--
-- Null = no dark version: the nav logo and favicon use the light mark in both
-- themes, exactly as before. When set, the nav logo swaps with the site's
-- light/dark toggle and the favicon follows the device's color scheme. The
-- file lives in the "brand" storage bucket next to the light mark.
alter table public.site_settings
  add column if not exists brand_icon_dark_path text;

update public.site_settings set schema_version = greatest(schema_version, 13);

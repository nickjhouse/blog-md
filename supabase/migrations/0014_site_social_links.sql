-- Site-wide social profile links (Settings → Social links), shown as icons in
-- the footer. One jsonb object keyed by network ("threads", "instagram", "x",
-- "reddit", "bluesky", "mastodon", "tiktok", "youtube"); only filled-in links
-- are stored, and an empty object means no icons are shown.
alter table public.site_settings
  add column if not exists social_links jsonb not null default '{}'::jsonb;

update public.site_settings set schema_version = greatest(schema_version, 14);

-- Admin toggle for the "Continue with Google" button on /login and /signup.
--
-- Off by default: a fresh install has no Google OAuth client configured in
-- Supabase, so showing the button would only lead to an error page. The admin
-- turns it on under Settings → Comments once Google is set up.
--
-- Existing installs where people already signed in with Google keep the
-- button: if any Google identity exists, the toggle starts on.
alter table public.site_settings
  add column if not exists google_signin_enabled boolean not null default false;

update public.site_settings
  set google_signin_enabled = true
  where exists (select 1 from auth.identities where provider = 'google');

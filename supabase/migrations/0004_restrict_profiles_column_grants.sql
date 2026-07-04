-- Restrict which profiles columns the API roles can read.
--
-- Why: the "profiles are readable by everyone" RLS policy is USING (true), and
-- 0001 granted table-wide SELECT to anon/authenticated — so ANY anonymous API
-- caller could read moderation state (is_blocked, blocked_at, blocked_reason —
-- private notes about a user) and private prefs (notify_on_reply) for every
-- user. RLS stays as-is (public profiles ARE public); column-level grants now
-- do the restriction, mirroring how UPDATE was already column-scoped in 0001.
--
-- App impact (all verified against src/):
--   * Every non-service-role read of profiles selects explicit public columns
--     only (no select("*")), so nothing breaks.
--   * The two reads that DID touch restricted columns via the session client —
--     getViewerContext (own is_blocked/notify_on_reply) and
--     getBlockedAuthorIds (admin-gated is_blocked filter) — were moved to the
--     service-role client in the same change.
--   * service_role retains ALL; admin routes/libs are unaffected.

REVOKE SELECT ON TABLE "public"."profiles" FROM "anon";
REVOKE SELECT ON TABLE "public"."profiles" FROM "authenticated";

-- Public-safe columns: identity, avatar, bio/social links, role (author pages
-- are public, so roles are effectively public), created_at ("member since").
GRANT SELECT (
  "id",
  "display_name",
  "full_name",
  "avatar_url",
  "bio",
  "website_url",
  "x_url",
  "github_url",
  "bluesky_url",
  "mastodon_url",
  "linkedin_url",
  "role",
  "created_at"
) ON TABLE "public"."profiles" TO "anon";

GRANT SELECT (
  "id",
  "display_name",
  "full_name",
  "avatar_url",
  "bio",
  "website_url",
  "x_url",
  "github_url",
  "bluesky_url",
  "mastodon_url",
  "linkedin_url",
  "role",
  "created_at"
) ON TABLE "public"."profiles" TO "authenticated";

-- Restricted (service-role only from here on):
--   is_blocked, blocked_at, blocked_reason, notify_on_reply

-- While here: TRUNCATE was granted to the API roles by the 0001 baseline dump.
-- It isn't reachable through PostgREST, but there's no reason to keep it.
REVOKE TRUNCATE ON TABLE "public"."profiles" FROM "anon";
REVOKE TRUNCATE ON TABLE "public"."profiles" FROM "authenticated";

import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseSiteSocials, type SiteSocialLinks } from "@/lib/site-socials";

export type SiteSettings = {
  require_comment_approval: boolean;
  notify_on_comment: boolean;
  rate_limit_seconds: number;
  max_links_per_comment: number;
  // Brand mark: null path = use the committed default icon.
  brand_icon_path: string | null;
  brand_icon_version: number;
  // Optional dark-mode brand mark: null = the light mark is used in both themes.
  brand_icon_dark_path: string | null;
  // Identity: null = fall back to site.config.ts defaults.
  site_name: string | null;
  site_description: string | null;
  contact_email: string | null;
  site_locale: string | null;
  // Theme: per-mode CSS-variable overrides; {} = globals.css defaults.
  theme_overrides: ThemeOverrides;
  // Saved theme snapshot the "Reset to default" button reverts to; {} = none.
  theme_default: ThemeOverrides;
  // Auto-newsletter: send on publish, and whether authors count too.
  auto_newsletter_on_publish: boolean;
  auto_newsletter_include_authors: boolean;
  // Admin-editable homepage intro blurb; null/empty = nothing rendered.
  home_intro: string | null;
  // Master toggle for the homepage intro section (independent of the text).
  home_intro_enabled: boolean;
  // Whether a bulk publish also fires the auto-newsletter (gated by the master
  // auto_newsletter_on_publish too). Off by default to avoid mass sends.
  bulk_publish_sends_newsletter: boolean;
  // Newsletter capture prompt (sticky corner card). trigger 'off' disables it.
  newsletter_prompt_trigger: NewsletterPromptTrigger;
  newsletter_prompt_scroll_pct: number;
  newsletter_prompt_delay_seconds: number;
  newsletter_prompt_redisplay_days: number;
  // Built-in Contact page on/off (form route + footer link + sitemap entry).
  contact_enabled: boolean;
  // Site-wide social profile links shown as footer icons; {} = none shown.
  social_links: SiteSocialLinks;
};

export type NewsletterPromptTrigger = "off" | "scroll" | "time" | "exit";

// { light: { "--accent": "#…" }, dark: { … } } — only explicitly-set tokens.
export type ThemeOverrides = {
  light?: Record<string, string>;
  dark?: Record<string, string>;
};

// The safety-net defaults — also what a failed/unavailable read returns.
const DEFAULT_SETTINGS: SiteSettings = {
  require_comment_approval: false,
  notify_on_comment: true,
  rate_limit_seconds: 15,
  max_links_per_comment: 3,
  brand_icon_path: null,
  brand_icon_version: 0,
  brand_icon_dark_path: null,
  site_name: null,
  site_description: null,
  contact_email: null,
  site_locale: null,
  theme_overrides: {},
  theme_default: {},
  auto_newsletter_on_publish: false,
  auto_newsletter_include_authors: false,
  home_intro: null,
  home_intro_enabled: false,
  bulk_publish_sends_newsletter: false,
  newsletter_prompt_trigger: "off",
  newsletter_prompt_scroll_pct: 50,
  newsletter_prompt_delay_seconds: 30,
  newsletter_prompt_redisplay_days: 30,
  contact_enabled: true,
  social_links: {},
};

// PostgREST / Postgres codes meaning "that column isn't there".
const MISSING_COLUMN = new Set(["PGRST204", "42703"]);

// Settings are private (RLS blocks non-service-role), so read with the admin
// client. Safe to call from admin server components / routes and the
// (already service-role) comment route.

// Strict variant: throws on a failed read instead of defaulting. For callers
// where code defaults are the WRONG failure mode — e.g. comment moderation,
// where defaulting require_comment_approval to false would fail OPEN and let
// comments bypass approval during a transient DB error. A missing row (fresh
// install) is still fine — only actual read errors throw.
export async function getSettingsStrict(): Promise<SiteSettings> {
  const admin = createAdminClient();
  // Columns added by later migrations (0013 brand_icon_dark_path, 0014
  // social_links). Until the admin runs that database update a column is
  // missing, and asking for it would fail the whole read (and drop every
  // setting to its default). So on a missing-column error, read again without
  // them: the site keeps working with a light-only mark and no footer socials.
  const COLUMNS =
    "require_comment_approval, notify_on_comment, rate_limit_seconds, max_links_per_comment, brand_icon_path, brand_icon_version, site_name, site_description, contact_email, site_locale, theme_overrides, theme_default, auto_newsletter_on_publish, auto_newsletter_include_authors, home_intro, home_intro_enabled, bulk_publish_sends_newsletter, newsletter_prompt_trigger, newsletter_prompt_scroll_pct, newsletter_prompt_delay_seconds, newsletter_prompt_redisplay_days, contact_enabled" as const;
  const first = await admin
    .from("site_settings")
    .select(`${COLUMNS}, brand_icon_dark_path, social_links`)
    .eq("id", true)
    .maybeSingle();
  let data: Omit<
    NonNullable<typeof first.data>,
    "brand_icon_dark_path" | "social_links"
  > & {
    brand_icon_dark_path?: string | null;
    social_links?: unknown;
  } | null = first.data;
  let error = first.error;
  if (error && MISSING_COLUMN.has(error.code ?? "")) {
    // Keep brand_icon_dark_path if only social_links is missing (0013 run,
    // 0014 not yet).
    const mid = await admin
      .from("site_settings")
      .select(`${COLUMNS}, brand_icon_dark_path`)
      .eq("id", true)
      .maybeSingle();
    data = mid.data;
    error = mid.error;
  }
  if (error && MISSING_COLUMN.has(error.code ?? "")) {
    const retry = await admin
      .from("site_settings")
      .select(COLUMNS)
      .eq("id", true)
      .maybeSingle();
    data = retry.data;
    error = retry.error;
  }
  if (error) throw error;
  return {
    require_comment_approval: data?.require_comment_approval ?? false,
    notify_on_comment: data?.notify_on_comment ?? true,
    rate_limit_seconds: data?.rate_limit_seconds ?? 15,
    max_links_per_comment: data?.max_links_per_comment ?? 3,
    brand_icon_path: data?.brand_icon_path ?? null,
    brand_icon_version: data?.brand_icon_version ?? 0,
    brand_icon_dark_path: data?.brand_icon_dark_path ?? null,
    site_name: data?.site_name ?? null,
    site_description: data?.site_description ?? null,
    contact_email: data?.contact_email ?? null,
    site_locale: data?.site_locale ?? null,
    theme_overrides: (data?.theme_overrides as ThemeOverrides | undefined) ?? {},
    theme_default: (data?.theme_default as ThemeOverrides | undefined) ?? {},
    auto_newsletter_on_publish: data?.auto_newsletter_on_publish ?? false,
    auto_newsletter_include_authors:
      data?.auto_newsletter_include_authors ?? false,
    home_intro: data?.home_intro ?? null,
    home_intro_enabled: data?.home_intro_enabled ?? false,
    bulk_publish_sends_newsletter: data?.bulk_publish_sends_newsletter ?? false,
    newsletter_prompt_trigger:
      (data?.newsletter_prompt_trigger as NewsletterPromptTrigger | undefined) ??
      "off",
    newsletter_prompt_scroll_pct: data?.newsletter_prompt_scroll_pct ?? 50,
    newsletter_prompt_delay_seconds:
      data?.newsletter_prompt_delay_seconds ?? 30,
    newsletter_prompt_redisplay_days:
      data?.newsletter_prompt_redisplay_days ?? 30,
    contact_enabled: data?.contact_enabled ?? true,
    social_links: parseSiteSocials(data?.social_links),
  };
}

// Settings read used by pages and the layout.
//
// Defaults are returned ONLY when the database isn't configured: no secret key
// (a build, where static pages are prerendered before any runtime secret
// exists, or a fresh install before /setup). A real read failure on a
// configured site is retried once and then THROWN. Returning defaults there
// would be worse than failing: an ISR page re-rendered during a database blip
// would be cached for hours with the default title, theme and newsletter
// settings. When an ISR re-render throws, Next keeps serving the last good copy
// instead. Use getSettingsStrict() where even the unconfigured fallback would
// be wrong (see the comment POST route).
export async function getSettings(): Promise<SiteSettings> {
  if (!process.env.SUPABASE_SECRET_KEY) return DEFAULT_SETTINGS;
  try {
    return await getSettingsStrict();
  } catch {
    return await getSettingsStrict();
  }
}

// Per-request memoized read so the layout, generateMetadata, the nav, and any
// page reading settings in the same request share a single DB round-trip.
export const getSettingsCached = cache(getSettings);

// Returns the write error (or null) so callers that care can report it;
// existing callers that ignore the result behave as before.
export async function updateSettings(
  patch: Partial<SiteSettings>,
): Promise<{ code?: string; message: string } | null> {
  const admin = createAdminClient();
  const { error } = await admin.from("site_settings").update(patch).eq("id", true);
  return error;
}

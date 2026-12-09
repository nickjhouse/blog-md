// ============================================================================
// SITE CONFIG — single source of truth for the site's identity.
// Rebranding the blog (name, tagline, contact, base URL) is a one-file edit.
// Theme COLORS live in src/app/globals.css (the :root / .dark CSS variables).
//
// Don't want to edit this file in your fork? Copy
// src/lib/site.config.local.example.ts to src/lib/site.config.local.ts
// (gitignored) and override any of the values below there instead — pulling
// upstream updates then never conflicts with your branding. The build picks the
// local file up automatically when it exists (tsconfig "paths" fallback).
// Everything here except `url` can also be changed at runtime in
// Admin → Settings → Identity, which wins over both files.
// ============================================================================

import localOverrides from "@site-config-local";

/** Values a site.config.local.ts may override. */
export type SiteConfigOverrides = Partial<{
  name: string;
  description: string;
  locale: string;
  contactEmail: string;
}>;

const defaults = {
  // Shown in the nav, footer, page titles, OG cards, RSS, etc.
  // (Admin-overridable at runtime via Settings → Identity.)
  name: "My Blog",
  // Default meta description + tagline.
  description: "A personal blog about… things.",
  // Public base URL — used for canonical links, Open Graph, sitemap, and the
  // RSS feed. Set per-environment via SITE_URL (a Worker runtime variable —
  // no rebuild needed) or, as before, NEXT_PUBLIC_SITE_URL at build time.
  url:
    process.env.SITE_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://localhost:3000",
  // BCP-47 language tag for <html lang> and the RSS <language>.
  locale: "en",
  // Contact address shown on the privacy policy page.
  contactEmail: "contact@example.com",
};

// A trailing slash on the configured URL ("https://example.com/") would turn
// every `${SITE_URL}/post/…` into "https://example.com//post/…" — in the
// sitemap, RSS feed, canonical tags and share links. Strip it (and any
// surrounding whitespace) so either spelling of the setting works.
export function normalizeSiteUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

const merged = { ...defaults, ...localOverrides };
export const siteConfig: Readonly<typeof defaults> = {
  ...merged,
  url: normalizeSiteUrl(merged.url),
};

// ---- Derived helpers (don't edit; change the values above) ----

export const SITE_NAME = siteConfig.name;
export const SITE_URL = siteConfig.url;
export const SITE_DESCRIPTION = siteConfig.description;
export const SITE_LOCALE = siteConfig.locale;
export const CONTACT_EMAIL = siteConfig.contactEmail;

// Next metadata title template, e.g. "About · My Blog".
export const TITLE_TEMPLATE = `%s · ${siteConfig.name}`;

// Brand mark used for BOTH the browser favicon and the nav logo. To rebrand,
// replace public/brand/icon.svg and bump the ?v= number so browsers (which
// cache favicons aggressively) pick up the new file.
export const BRAND_ICON = "/brand/icon.svg?v=1";

// URL/filename-safe slug of the site name, e.g. "my-blog" (used for the
// export download filename).
export const SITE_SLUG = siteConfig.name
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-+|-+$/g, "");

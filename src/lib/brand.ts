import { BRAND_ICON, SITE_URL } from "@/lib/site.config";
import type { SiteSettings } from "@/lib/settings";
import { getSupabaseUrl } from "@/lib/supabase/env";

// Storage bucket holding an admin-uploaded brand mark (favicon + nav logo).
export const BRAND_BUCKET = "brand";

// Resolve the brand icon URL for BOTH the favicon (metadata.icons) and the nav
// logo. Returns the admin-uploaded mark from Supabase Storage (with a cache-bust
// version) when set, otherwise the committed default in /public. Keeping the
// committed file as the permanent fallback means an empty/failed settings read
// renders exactly today's icon.
export function resolveBrandIcon(settings: SiteSettings): string {
  if (settings.brand_icon_path) {
    const url = storageUrl(settings.brand_icon_path, settings.brand_icon_version);
    if (url) return url;
  }
  return BRAND_ICON;
}

// The dark-mode mark's direct storage URL, or null when none is uploaded (the
// light mark is then used in both themes).
export function resolveBrandIconDark(settings: SiteSettings): string | null {
  if (!settings.brand_icon_dark_path) return null;
  return storageUrl(settings.brand_icon_dark_path, settings.brand_icon_version);
}

function storageUrl(path: string, version: number): string | null {
  const base = getSupabaseUrl();
  if (!base) return null;
  return `${base}/storage/v1/object/public/${BRAND_BUCKET}/${path.replace(/^\/+/, "")}?v=${version}`;
}

export type BrandVariant = "light" | "dark";

// Absolute, same-origin URL for the brand mark — used as the Organization logo
// in structured data so the markup reads the site's own domain (not the Supabase
// storage host). Served by the /brand-logo route. Versioned to bust caches.
// Pass "dark" for the dark-mode mark (served by /brand-logo?variant=dark, which
// falls back to the light mark if no dark one is set).
export function brandLogoUrl(
  settings: SiteSettings,
  variant: BrandVariant = "light",
): string {
  const v = `v=${settings.brand_icon_version}`;
  return variant === "dark"
    ? `${SITE_URL}/brand-logo?variant=dark&${v}`
    : `${SITE_URL}/brand-logo?${v}`;
}

// Is a dark-mode mark set?
export function hasDarkBrandIcon(settings: SiteSettings): boolean {
  return settings.brand_icon_dark_path !== null;
}

// MIME type for the favicon <link>, derived from the stored file extension.
export function brandIconMimeType(
  settings: SiteSettings,
  variant: BrandVariant = "light",
): string {
  const path =
    variant === "dark" && settings.brand_icon_dark_path
      ? settings.brand_icon_dark_path
      : settings.brand_icon_path;
  if (path?.toLowerCase().endsWith(".png")) {
    return "image/png";
  }
  return "image/svg+xml";
}

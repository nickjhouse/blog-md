import { SOCIAL_ICON_PATHS } from "@/lib/social-icons";
import { safeExternalUrl } from "@/lib/url";

// Site-wide social profiles (Settings → Social links), shown as icons in the
// footer. Every field is optional: an empty one renders nothing.
//
// Order here is the order the icons appear in the footer and the admin form.
export const SITE_SOCIALS = [
  { key: "threads", label: "Threads", placeholder: "https://www.threads.net/@yourname" },
  { key: "instagram", label: "Instagram", placeholder: "https://www.instagram.com/yourname" },
  { key: "x", label: "X", placeholder: "https://x.com/yourname" },
  { key: "reddit", label: "Reddit", placeholder: "https://www.reddit.com/user/yourname" },
  { key: "bluesky", label: "Bluesky", placeholder: "https://bsky.app/profile/yourname.example.com" },
  { key: "mastodon", label: "Mastodon", placeholder: "https://mastodon.social/@yourname" },
  { key: "tiktok", label: "TikTok", placeholder: "https://www.tiktok.com/@yourname" },
  { key: "youtube", label: "YouTube", placeholder: "https://www.youtube.com/@yourname" },
] as const;

export type SiteSocialKey = (typeof SITE_SOCIALS)[number]["key"];

// Stored as one jsonb object: { "x": "https://…", … }. Only filled keys.
export type SiteSocialLinks = Partial<Record<SiteSocialKey, string>>;

export const SOCIAL_URL_MAX = 300;

const KEYS = new Set<string>(SITE_SOCIALS.map((s) => s.key));

/** Tolerant read of the stored jsonb: unknown keys and non-strings dropped. */
export function parseSiteSocials(raw: unknown): SiteSocialLinks {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: SiteSocialLinks = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (KEYS.has(k) && typeof v === "string" && v.trim()) {
      out[k as SiteSocialKey] = v.trim();
    }
  }
  return out;
}

/**
 * Validate an admin-submitted form body. A bare domain ("x.com/yourname") gets
 * https:// added; anything that still isn't an absolute http(s) URL is an
 * error naming the field. Empty fields are left out (= hidden).
 */
export function validateSiteSocials(
  input: unknown,
): { ok: true; links: SiteSocialLinks } | { ok: false; error: string } {
  const o =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const links: SiteSocialLinks = {};
  for (const { key, label } of SITE_SOCIALS) {
    const v = o[key];
    if (typeof v !== "string") continue;
    let t = v.trim();
    if (!t) continue;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = `https://${t}`;
    if (t.length > SOCIAL_URL_MAX) {
      return { ok: false, error: `The ${label} link is too long.` };
    }
    let parsed: URL;
    try {
      parsed = new URL(t);
    } catch {
      return { ok: false, error: `Enter a valid ${label} link.` };
    }
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      !parsed.hostname.includes(".")
    ) {
      return { ok: false, error: `Enter a valid ${label} link.` };
    }
    links[key] = t;
  }
  return { ok: true, links };
}

/** The footer's icons: filled, safe links only, in SITE_SOCIALS order. */
export function footerSocialLinks(
  links: SiteSocialLinks,
): { key: SiteSocialKey; label: string; url: string; path: string }[] {
  return SITE_SOCIALS.flatMap(({ key, label }) => {
    const url = safeExternalUrl(links[key]);
    return url ? [{ key, label, url, path: SOCIAL_ICON_PATHS[key] }] : [];
  });
}

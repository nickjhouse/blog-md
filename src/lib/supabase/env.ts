// Where the Supabase project URL + publishable key come from.
//
// Both are PUBLIC values, but they used to be read only as NEXT_PUBLIC_* vars,
// which Next inlines at BUILD time — so they had to be present in the build
// environment. A "Deploy to Cloudflare" install sets them as Worker runtime
// secrets instead, which the build never sees. So:
//
//  - Server: prefer the runtime SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY, then
//    fall back to the NEXT_PUBLIC_* names (existing installs keep working).
//  - Browser: use the build-inlined NEXT_PUBLIC_* values when the build had
//    them; otherwise the values the root layout loads from /runtime-config.js
//    (a tiny server route that reads the runtime vars) before any app code runs.
//
// Safe to import from client or server code.

export type PublicSupabaseConfig = { url: string; publishableKey: string };

declare global {
  interface Window {
    __BLOG_MD_CONFIG__?: PublicSupabaseConfig;
  }
}

const isBrowser = typeof window !== "undefined";

export function getSupabaseUrl(): string {
  if (isBrowser) {
    return (
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      window.__BLOG_MD_CONFIG__?.url ||
      ""
    );
  }
  return (
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || ""
  );
}

export function getSupabasePublishableKey(): string {
  if (isBrowser) {
    return (
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      window.__BLOG_MD_CONFIG__?.publishableKey ||
      ""
    );
  }
  return (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ""
  );
}

// Stand-ins used ONLY when the real values are absent — e.g. `next build` on
// Cloudflare for a Deploy-button install, which has no Supabase values at build
// time (they're Worker runtime secrets). Static/ISR pages are still prerendered
// then, and several data reads throw on a failed request, which would fail the
// whole build. So instead of a real network call, an unconfigured client gets
// `unconfiguredFetch`: every request answers "no rows". Pages prerender as an
// empty blog and re-render with real data at runtime (ISR, and /setup
// revalidates everything when it finishes). At runtime /setup reports the
// missing values (it checks the real env, not these stand-ins).
const PLACEHOLDER_URL = "https://supabase-not-configured.invalid";
const PLACEHOLDER_KEY = "supabase-not-configured";

const unconfiguredFetch: typeof fetch = async () =>
  new Response("[]", {
    status: 200,
    headers: { "content-type": "application/json", "content-range": "*/0" },
  });

/**
 * URL, key and client options for constructing a Supabase client: the real
 * values, or the stand-ins plus the no-rows fetch when Supabase isn't set up.
 */
export function clientConfig(key: string | undefined): {
  url: string;
  key: string;
  fetch?: typeof fetch;
} {
  const url = getSupabaseUrl();
  if (url && key) return { url, key };
  return { url: PLACEHOLDER_URL, key: PLACEHOLDER_KEY, fetch: unconfiguredFetch };
}

/** True when the build inlined the public Supabase config into the bundle. */
export const SUPABASE_CONFIG_INLINED = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);

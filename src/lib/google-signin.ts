import { createAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";

// Whether to show "Continue with Google" on /login and /signup. Two gates,
// both must pass:
//
//  1. The admin toggle (site_settings.google_signin_enabled, Settings →
//     Comments). Off by default on new sites (migration 0010).
//  2. Google is actually enabled in Supabase (Authentication → Providers),
//     read from the public GoTrue settings endpoint. This hides the button on
//     a site that turned the toggle on but never finished the Google setup.
//
// Server-only (reads the secret key). Every failure is handled: a site that
// hasn't run migration 0010 yet has no toggle, so only the Supabase check
// applies (the button keeps showing as before wherever Google really works);
// if Supabase can't be reached, only the toggle applies.

import {
  decideGoogleSignIn,
  type GoogleProviderState,
} from "@/lib/google-signin-core";

export type { GoogleProviderState };

// PostgREST / Postgres codes meaning "that column isn't there".
const MISSING_COLUMN = new Set(["PGRST204", "42703"]);

/**
 * The admin toggle. `null` = no saved choice (the column doesn't exist yet
 * because migration 0010 hasn't run, or the read failed).
 */
export async function getGoogleSignInSetting(): Promise<{
  enabled: boolean | null;
  migrated: boolean;
}> {
  try {
    const { data, error } = await createAdminClient()
      .from("site_settings")
      .select("google_signin_enabled")
      .eq("id", true)
      .maybeSingle();
    if (error) {
      return { enabled: null, migrated: !MISSING_COLUMN.has(error.code ?? "") };
    }
    return { enabled: data?.google_signin_enabled ?? false, migrated: true };
  } catch {
    return { enabled: null, migrated: true };
  }
}

// The provider list rarely changes; cache it per Worker isolate so a busy
// sign-in page doesn't call Supabase on every view.
const PROVIDER_TTL_MS = 5 * 60 * 1000;
let providerCache: { state: GoogleProviderState; at: number } | null = null;

/** Is the Google provider enabled in the Supabase project's Auth settings? */
export async function getGoogleProviderState(
  opts: { fresh?: boolean } = {},
): Promise<GoogleProviderState> {
  if (
    !opts.fresh &&
    providerCache &&
    Date.now() - providerCache.at < PROVIDER_TTL_MS
  ) {
    return providerCache.state;
  }
  const url = getSupabaseUrl();
  const key = getSupabasePublishableKey();
  if (!url || !key) return "unknown";
  let state: GoogleProviderState = "unknown";
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/auth/v1/settings`, {
      headers: { apikey: key },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      const body = (await res.json()) as { external?: Record<string, unknown> };
      if (body.external && typeof body.external === "object") {
        state = body.external.google === true ? "enabled" : "disabled";
      }
    }
  } catch {
    // Network error / timeout — leave "unknown" and don't cache it.
  }
  if (state !== "unknown") providerCache = { state, at: Date.now() };
  return state;
}

/** Final answer for the sign-in and sign-up pages. */
export async function showGoogleSignIn(): Promise<boolean> {
  const [setting, provider] = await Promise.all([
    getGoogleSignInSetting(),
    getGoogleProviderState(),
  ]);
  return decideGoogleSignIn(setting.enabled, provider);
}

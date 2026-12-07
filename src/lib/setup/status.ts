import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";
import {
  UNLOCK_TTL_MS,
  isPlaceholderSetting,
  setupPasswordProblem,
  signUnlockToken,
  verifyUnlockToken,
} from "@/lib/setup/core";

// Server-side state for the one-time /setup wizard.
//
// /setup is LOCKED (404) once either is true:
//  - site_settings.setup_completed_at is set (the wizard finished), or
//  - any admin exists (installs that predate the wizard, or a manual setup).
// Both live in the database, so redeploying never reopens it. Any database
// error other than "the tables don't exist yet" fails CLOSED.

export const UNLOCK_COOKIE = "blogmd_setup";

export type SetupStatus =
  | { kind: "env-missing"; missing: string[]; problems: string[] }
  | { kind: "db-error"; message: string }
  | { kind: "locked" }
  | { kind: "open"; schema: "missing" | "outdated" | "ready" };

// PostgREST / Postgres codes meaning "that table/column isn't there".
const MISSING_TABLE = new Set(["PGRST205", "42P01"]);
const MISSING_COLUMN = new Set(["PGRST204", "42703"]);

export function setupPassword(): string {
  return process.env.SETUP_PASSWORD ?? "";
}

// A value still holding the deploy form's placeholder counts as missing.
const unset = (v: string | undefined): boolean => !v || isPlaceholderSetting(v);

export function missingEnv(): string[] {
  const missing: string[] = [];
  if (unset(getSupabaseUrl())) missing.push("SUPABASE_URL");
  if (unset(getSupabasePublishableKey())) missing.push("SUPABASE_PUBLISHABLE_KEY");
  if (unset(process.env.SUPABASE_SECRET_KEY)) missing.push("SUPABASE_SECRET_KEY");
  if (!setupPassword()) missing.push("SETUP_PASSWORD");
  return missing;
}

/** Settings that are present but unusable (e.g. a guessable SETUP_PASSWORD). */
export function envProblems(): string[] {
  const problem = setupPasswordProblem(setupPassword());
  return problem ? [problem] : [];
}

export async function getSetupStatus(): Promise<SetupStatus> {
  const missing = missingEnv();
  const problems = envProblems();
  // Without the secret key we can't tell whether the site is already set up,
  // so only reveal the env checklist — nothing in the wizard works yet. A
  // guessable SETUP_PASSWORD also stops here: every /api/setup/* route needs
  // status "open", so nothing can be unlocked with it.
  if (missing.length || problems.length) return { kind: "env-missing", missing, problems };

  const admin = createAdminClient();

  const admins = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin");
  if (admins.error) {
    if (MISSING_TABLE.has(admins.error.code ?? "")) return { kind: "open", schema: "missing" };
    return { kind: "db-error", message: describeDbError(admins.error) };
  }
  if ((admins.count ?? 0) > 0) return { kind: "locked" };

  const settings = await admin
    .from("site_settings")
    .select("setup_completed_at")
    .eq("id", true)
    .maybeSingle();
  if (settings.error) {
    if (MISSING_COLUMN.has(settings.error.code ?? "") || MISSING_TABLE.has(settings.error.code ?? ""))
      return { kind: "open", schema: "outdated" };
    return { kind: "db-error", message: describeDbError(settings.error) };
  }
  if (settings.data?.setup_completed_at) return { kind: "locked" };
  // No settings row means the supplement migration didn't run.
  if (!settings.data) return { kind: "open", schema: "outdated" };
  return { kind: "open", schema: "ready" };
}

function describeDbError(e: { code?: string | null; message?: string | null }): string {
  const msg = e.message ?? "";
  if (/invalid api key|jwt|unauthori[sz]ed|apikey/i.test(msg))
    return "Supabase rejected the secret key. Check that SUPABASE_SECRET_KEY belongs to the project in SUPABASE_URL.";
  if (/fetch failed|enotfound|network/i.test(msg))
    return "Couldn't reach Supabase. Check SUPABASE_URL.";
  return `Supabase returned an error${e.code ? ` (${e.code})` : ""}: ${msg || "unknown"}`;
}

// ---- Unlock cookie ------------------------------------------------------------

export async function isUnlocked(): Promise<boolean> {
  const token = (await cookies()).get(UNLOCK_COOKIE)?.value;
  return verifyUnlockToken(setupPassword(), token, Date.now());
}

export async function setUnlockCookie(secure: boolean): Promise<void> {
  const expiresAt = Date.now() + UNLOCK_TTL_MS;
  (await cookies()).set(UNLOCK_COOKIE, await signUnlockToken(setupPassword(), expiresAt), {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: Math.floor(UNLOCK_TTL_MS / 1000),
  });
}

export async function clearUnlockCookie(): Promise<void> {
  (await cookies()).delete(UNLOCK_COOKIE);
}

/** Checks the publishable key against the project (secret key is checked by getSetupStatus). */
export async function checkPublishableKey(): Promise<boolean> {
  try {
    const res = await fetch(`${getSupabaseUrl()}/auth/v1/settings`, {
      headers: { apikey: getSupabasePublishableKey() },
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

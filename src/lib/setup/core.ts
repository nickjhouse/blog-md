// Pure helpers for the one-time /setup wizard (no I/O) — unit-tested in
// src/lib/setup-core.test.ts.

import { isValidUsername, USERNAME_HINT } from "@/lib/username";

// ---- Supabase project ref ----------------------------------------------------

/**
 * The project ref from a Supabase project URL, e.g.
 * https://abcdefghijklmnopqrst.supabase.co → "abcdefghijklmnopqrst".
 * Null for anything else (custom domains can't be mapped to a ref).
 */
export function projectRefFromUrl(url: string): string | null {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== "https:") return null;
    const m = hostname.match(/^([a-z0-9]{20})\.supabase\.co$/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

// ---- Migrations ----------------------------------------------------------------

/** Bundled migrations not yet recorded as applied, in order. */
export function pendingMigrations<T extends { name: string }>(
  all: readonly T[],
  appliedNames: Iterable<string>,
): T[] {
  const applied = new Set(appliedNames);
  return all.filter((m) => !applied.has(m.name));
}

/** The number a migration name starts with ("0012_schema_version" → 12). */
export function migrationNumber(name: string): number {
  const m = name.match(/^(\d+)_/);
  return m ? Number(m[1]) : 0;
}

/** Highest migration number among the bundled migrations. */
export function latestSchemaVersion(all: readonly { name: string }[]): number {
  return all.reduce((max, m) => Math.max(max, migrationNumber(m.name)), 0);
}

/**
 * Migrations an existing site still needs, in order: those numbered above the
 * version its database reports, minus any already in Supabase's migration
 * history (a site set up by /setup has one; a hand-built one may not).
 */
export function migrationsAfter<T extends { name: string }>(
  all: readonly T[],
  version: number,
  appliedNames: Iterable<string>,
): T[] {
  const applied = new Set(appliedNames);
  return all.filter((m) => migrationNumber(m.name) > version && !applied.has(m.name));
}

/**
 * Supabase's migrations endpoint versions each migration with a
 * SECONDS-resolution timestamp, so two applied within the same second collide
 * on the history table's primary key. True when an error is that clash (the
 * migration's own SQL was rolled back with it, so retrying is safe).
 */
export function isMigrationVersionClash(message: string): boolean {
  return /schema_migrations/i.test(message) && /duplicate key|already exists|unique/i.test(message);
}

/** Gap between migration applies so each gets its own timestamp version. */
export const MIGRATION_SPACING_MS = 1100;

// ---- Auth redirect allow-list --------------------------------------------------

/**
 * Add `entry` to Supabase's comma-separated redirect allow-list (uri_allow_list)
 * unless it's already there. Keeps every existing entry.
 */
export function mergeAllowList(existing: string | null | undefined, entry: string): string {
  const items = (existing ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!items.includes(entry)) items.push(entry);
  return items.join(",");
}

// ---- Setup password + unlock token --------------------------------------------

const enc = new TextEncoder();

async function sha256(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// ---- Deploy-time settings sanity ---------------------------------------------

// Every placeholder .dev.vars.example has shipped. The "Deploy to Cloudflare"
// button pre-fills its secret fields from that file, so a deployer who clicks
// straight through ends up with these values; for SETUP_PASSWORD that would be
// a password anyone can read on GitHub. Keep old values here when the file's
// placeholders change.
const PLACEHOLDER_SETUP_PASSWORDS = new Set([
  "choose-a-long-random-password",
  "replace-me-with-your-own-long-password",
]);

/** Shortest SETUP_PASSWORD /setup accepts. */
export const MIN_SETUP_PASSWORD = 12;

/**
 * Why this SETUP_PASSWORD can't be used, or null if it's fine. An empty value
 * is reported as missing elsewhere, so it isn't a "problem" here.
 */
export function setupPasswordProblem(password: string): string | null {
  if (!password) return null;
  if (PLACEHOLDER_SETUP_PASSWORDS.has(password.trim().toLowerCase()))
    return "SETUP_PASSWORD is still the example value from the deploy form. Anyone could guess it, so replace it with a long password of your own.";
  if (password.length < MIN_SETUP_PASSWORD)
    return `SETUP_PASSWORD is too short. Use at least ${MIN_SETUP_PASSWORD} characters.`;
  return null;
}

/** True for a value still holding a .dev.vars.example placeholder (treated as missing). */
export function isPlaceholderSetting(value: string): boolean {
  return /your-project-ref|^sb_(publishable|secret)_x+$/i.test(value.trim());
}

/**
 * Constant-time password check. Both sides are hashed first so the compare runs
 * over fixed-size digests and leaks nothing (not even the length).
 */
export async function passwordMatches(given: string, expected: string): Promise<boolean> {
  if (!expected) return false;
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  return equalBytes(a, b);
}

function toB64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(key: string, message: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey(
    "raw",
    enc.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(message)));
}

/** How long an unlocked /setup session lasts. */
export const UNLOCK_TTL_MS = 60 * 60 * 1000;

/**
 * Signed "this browser entered the setup password" token: `<expiry>.<mac>`.
 * Keyed on the setup password itself, so changing the password revokes it.
 */
export async function signUnlockToken(password: string, expiresAt: number): Promise<string> {
  const exp = String(Math.floor(expiresAt));
  return `${exp}.${toB64Url(await hmac(password, `blog-md-setup:${exp}`))}`;
}

export async function verifyUnlockToken(
  password: string,
  token: string | null | undefined,
  now: number,
): Promise<boolean> {
  if (!password || !token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const exp = token.slice(0, dot);
  if (!/^\d+$/.test(exp) || Number(exp) <= now) return false;
  const expected = await signUnlockToken(password, Number(exp));
  const [a, b] = await Promise.all([sha256(token), sha256(expected)]);
  return equalBytes(a, b);
}

// ---- Final step input -----------------------------------------------------------

export type FinishInput = {
  email: string;
  password: string;
  username: string;
  siteName: string;
  siteDescription: string;
  contactEmail: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_ADMIN_PASSWORD = 10;

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export function validateFinishInput(
  body: unknown,
): { ok: true; value: FinishInput } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const value: FinishInput = {
    email: str(b.email).toLowerCase(),
    // Passwords are not trimmed — spaces may be intentional.
    password: typeof b.password === "string" ? b.password : "",
    username: str(b.username),
    siteName: str(b.siteName),
    siteDescription: str(b.siteDescription),
    contactEmail: str(b.contactEmail).toLowerCase(),
  };
  if (!EMAIL_RE.test(value.email) || value.email.length > 254)
    return { ok: false, error: "Enter a valid email address." };
  if (value.password.length < MIN_ADMIN_PASSWORD || value.password.length > 128)
    return {
      ok: false,
      error: `Use a password of at least ${MIN_ADMIN_PASSWORD} characters.`,
    };
  if (!isValidUsername(value.username))
    return { ok: false, error: `Username: ${USERNAME_HINT}` };
  if (!value.siteName || value.siteName.length > 80)
    return { ok: false, error: "Give your blog a name (up to 80 characters)." };
  if (value.siteDescription.length > 300)
    return { ok: false, error: "Keep the tagline under 300 characters." };
  if (value.contactEmail && !EMAIL_RE.test(value.contactEmail))
    return { ok: false, error: "The contact email doesn't look right." };
  return { ok: true, value };
}

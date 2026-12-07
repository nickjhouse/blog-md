// Pure helpers for "Connect with Supabase" on /setup (no I/O): unit-tested in
// src/lib/setup-oauth.test.ts.
//
// How the flow works (see also src/app/api/setup/supabase/*):
//
//  1. /api/setup/supabase/start makes a PKCE verifier + random state, keeps
//     them in a sealed cookie, and sends the browser to the sign-in helper
//     (default https://blog-md.com/connect/supabase) with this blog's callback
//     URL, the state, and the PKCE challenge.
//  2. The helper owns the registered Supabase OAuth app. It sends the browser
//     to Supabase's consent screen and, afterwards, back to this blog's
//     callback with a one-time code.
//  3. /api/setup/supabase/callback checks the state, then asks the helper to
//     swap the code (plus the PKCE verifier, which never left this blog's
//     server) for a short-lived access token. The helper adds the app's client
//     secret, which can't ship in this public repo.
//  4. The token is kept in a sealed, httpOnly cookie for this browser until the
//     database step finishes, then deleted. It is never stored anywhere else.
//
// A stolen code is useless without the PKCE verifier, so the helper's redirect
// can't be abused to grab someone's Supabase access.

const enc = new TextEncoder();
const dec = new TextDecoder();

export const DEFAULT_CONNECT_URL = "https://blog-md.com";
export const CALLBACK_PATH = "/api/setup/supabase/callback";

/** How long the user has to finish Supabase's consent screen. */
export const OAUTH_FLOW_TTL_MS = 10 * 60 * 1000;
/** Upper bound on how long a connected token is kept (Supabase issues 1 h). */
export const OAUTH_TOKEN_MAX_TTL_MS = 55 * 60 * 1000;

export function toB64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64Url(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** URL-safe random string from `bytes` random bytes (32 → 43 chars). */
export function randomToken(bytes = 32): string {
  return toB64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** PKCE S256 challenge for a verifier. */
export async function pkceChallenge(verifier: string): Promise<string> {
  return toB64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(verifier))));
}

/**
 * The sign-in helper's base URL: SUPABASE_CONNECT_URL if set (for people who
 * register their own Supabase OAuth app and host their own helper), else
 * blog-md.com. Must be https (http only for localhost while developing).
 * Null when the setting is unusable.
 */
export function connectBaseUrl(setting: string | undefined): string | null {
  const raw = (setting ?? "").trim() || DEFAULT_CONNECT_URL;
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null;
    if (u.username || u.password) return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/** Where /api/setup/supabase/start sends the browser. */
export function buildConnectUrl(
  base: string,
  opts: { returnTo: string; state: string; challenge: string },
): string {
  const u = new URL(`${base}/connect/supabase`);
  u.searchParams.set("return", opts.returnTo);
  u.searchParams.set("state", opts.state);
  u.searchParams.set("code_challenge", opts.challenge);
  return u.toString();
}

/** Messages for the `?supabase=` codes the callback sends back to /setup. */
export const CONNECT_ERRORS: Record<string, string> = {
  denied: "Supabase access wasn't approved. Click Connect with Supabase to try again.",
  expired:
    "That sign-in took too long or was started in another tab. Click Connect with Supabase to try again.",
  failed:
    "Couldn't finish connecting to Supabase. Try again, or paste an access token instead.",
  unavailable:
    "Connect with Supabase isn't available right now. Paste an access token instead.",
};

// ---- Sealed cookies --------------------------------------------------------------
//
// AES-GCM with a key derived from SETUP_PASSWORD, so the cookie's contents (a
// PKCE verifier, or a Supabase access token) can't be read or forged, and
// changing the password invalidates them. Format: `<iv>.<ciphertext>` (b64url).

async function sealKey(password: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`blog-md-oauth-cookie:${password}`));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function seal(
  password: string,
  payload: Record<string, string>,
  expiresAt: number,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = enc.encode(JSON.stringify({ ...payload, exp: Math.floor(expiresAt) }));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sealKey(password), plain),
  );
  return `${toB64Url(iv)}.${toB64Url(ct)}`;
}

/** The sealed payload, or null if it's missing, tampered with, or expired. */
export async function unseal(
  password: string,
  sealed: string | null | undefined,
  now: number,
): Promise<Record<string, string> | null> {
  if (!password || !sealed) return null;
  const [ivPart, ctPart, extra] = sealed.split(".");
  if (extra !== undefined || !ivPart || !ctPart) return null;
  const iv = fromB64Url(ivPart);
  const ct = fromB64Url(ctPart);
  if (!iv || iv.length !== 12 || !ct) return null;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      await sealKey(password),
      ct,
    );
    const data = JSON.parse(dec.decode(plain)) as Record<string, unknown>;
    if (typeof data.exp !== "number" || data.exp <= now) return null;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(data)) if (typeof v === "string") out[k] = v;
    return out;
  } catch {
    return null;
  }
}

/** Constant-time string compare (for the OAuth state). */
export function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

import { cookies } from "next/headers";
import {
  OAUTH_FLOW_TTL_MS,
  OAUTH_TOKEN_MAX_TTL_MS,
  connectBaseUrl,
  seal,
  unseal,
} from "@/lib/setup/oauth";
import { setupPassword } from "@/lib/setup/status";

// Server-side state for "Connect with Supabase", used by /setup and by
// /admin/updates (applying the migrations an update brought). See
// src/lib/setup/oauth.ts for the whole flow.

/** Who started the flow, so the callback knows where to return. */
export type ConnectPurpose = "setup" | "admin";

// Key for the sealed cookies. SETUP_PASSWORD is required for /setup; a site
// set up by hand may not have one, so /admin/updates falls back to the
// Supabase secret key (server-only, like the password).
function cookieSecret(): string {
  return setupPassword() || process.env.SUPABASE_SECRET_KEY || "";
}

/** PKCE verifier + state while the user is on Supabase's consent screen. */
const FLOW_COOKIE = "blogmd_sb_flow";
/** The connected Supabase access token, until the database step is done. */
const TOKEN_COOKIE = "blogmd_sb_token";

export function getConnectBaseUrl(): string | null {
  return connectBaseUrl(process.env.SUPABASE_CONNECT_URL);
}

export async function startFlow(
  secure: boolean,
  flow: { state: string; verifier: string; purpose: ConnectPurpose },
): Promise<void> {
  const expiresAt = Date.now() + OAUTH_FLOW_TTL_MS;
  (await cookies()).set(FLOW_COOKIE, await seal(cookieSecret(), flow, expiresAt), {
    httpOnly: true,
    secure,
    // Lax, not Strict: the browser comes back from Supabase via a cross-site
    // redirect, and the callback needs this cookie on that request.
    sameSite: "lax",
    path: "/api/setup/supabase",
    maxAge: Math.floor(OAUTH_FLOW_TTL_MS / 1000),
  });
}

/** Reads and deletes the in-progress flow (each one can be finished once). */
export async function takeFlow(): Promise<{
  state: string;
  verifier: string;
  purpose: ConnectPurpose;
} | null> {
  const jar = await cookies();
  const data = await unseal(cookieSecret(), jar.get(FLOW_COOKIE)?.value, Date.now());
  jar.delete({ name: FLOW_COOKIE, path: "/api/setup/supabase" });
  if (!data?.state || !data.verifier) return null;
  return {
    state: data.state,
    verifier: data.verifier,
    purpose: data.purpose === "admin" ? "admin" : "setup",
  };
}

export async function saveConnectedToken(
  secure: boolean,
  token: string,
  expiresInSeconds: number,
): Promise<void> {
  const ttl = Math.min(
    OAUTH_TOKEN_MAX_TTL_MS,
    Math.max(60_000, (expiresInSeconds || 3600) * 1000 - 5 * 60 * 1000),
  );
  (await cookies()).set(TOKEN_COOKIE, await seal(cookieSecret(), { token }, Date.now() + ttl), {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: Math.floor(ttl / 1000),
  });
}

export async function getConnectedToken(): Promise<string | null> {
  const data = await unseal(
    cookieSecret(),
    (await cookies()).get(TOKEN_COOKIE)?.value,
    Date.now(),
  );
  return data?.token || null;
}

export async function clearConnectedToken(): Promise<void> {
  (await cookies()).delete(TOKEN_COOKIE);
}

/**
 * Asks the sign-in helper to swap an authorization code for an access token.
 * The helper adds the OAuth app's client secret; the PKCE verifier proves this
 * blog started the flow.
 */
export async function exchangeCode(
  base: string,
  code: string,
  verifier: string,
): Promise<{ accessToken: string; expiresIn: number }> {
  const res = await fetch(`${base}/connect/supabase/token`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier }),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: unknown;
    expires_in?: unknown;
    error?: unknown;
  };
  if (!res.ok || typeof data.access_token !== "string" || !data.access_token) {
    throw new Error(
      `Token exchange failed (${res.status})${typeof data.error === "string" ? `: ${data.error}` : ""}`,
    );
  }
  return {
    accessToken: data.access_token,
    expiresIn: typeof data.expires_in === "number" ? data.expires_in : 3600,
  };
}

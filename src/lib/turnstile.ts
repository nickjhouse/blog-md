// Server-side Cloudflare Turnstile verification for the form routes
// (newsletter, comments). Auth forms use Supabase's native CAPTCHA instead, so
// they don't call this.
//
// Fail-safe / no-op: if Turnstile is entirely unconfigured, verification is
// skipped (returns true) so local/unconfigured environments keep working —
// the feature is deliberately inert until set up. Once the secret is set, a
// missing/invalid token is rejected.
//
// MISCONFIGURATION fails closed: if the site key is present (widget renders,
// so the deployment clearly intends Turnstile) but the secret is missing, the
// server would otherwise skip verification entirely — a silent bypass. Reject
// instead and log loudly.

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyTurnstile(
  token: string | null | undefined,
  remoteip?: string | null,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) {
      console.error(
        "[turnstile] NEXT_PUBLIC_TURNSTILE_SITE_KEY is set but TURNSTILE_SECRET_KEY is missing — rejecting (set the secret with `wrangler secret put TURNSTILE_SECRET_KEY`).",
      );
      return false; // misconfigured → fail closed
    }
    return true; // not configured at all → feature is inert by design
  }

  if (!token) return false;

  try {
    const body = new URLSearchParams({ secret, response: token });
    if (remoteip) body.set("remoteip", remoteip);
    const res = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

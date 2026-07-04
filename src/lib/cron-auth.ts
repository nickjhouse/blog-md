import type { NextRequest } from "next/server";

// Shared bearer-secret check for the /api/cron/* routes. Both sides are
// SHA-256 hashed before a constant-time compare over the fixed-size digests —
// no early return on length, so nothing about the secret (not even its
// length) leaks through timing. Used by the newsletter, backup, and
// revalidate cron routes.
export async function authorizedCron(req: NextRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(header)),
    crypto.subtle.digest("SHA-256", enc.encode(`Bearer ${secret}`)),
  ]);
  const va = new Uint8Array(a);
  const vb = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

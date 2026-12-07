import type { NextRequest } from "next/server";
import {
  INTERNAL_CRON_HEADER,
  existingInternalCronToken,
} from "@/lib/cron-internal";

// Authorization for the /api/cron/* routes (newsletter, backup, revalidate).
// Two ways in:
//  1. The Worker's own Cron Trigger (worker.ts → scheduled()), which calls the
//     route in-process with this isolate's internal token. Needs no setup.
//  2. A bearer CRON_SECRET — for the post-deploy revalidate script and for
//     anyone still scheduling the jobs from Supabase pg_cron + pg_net.
export async function authorizedCron(req: NextRequest): Promise<boolean> {
  const internal = existingInternalCronToken();
  const internalHeader = req.headers.get(INTERNAL_CRON_HEADER);
  if (internal && internalHeader && (await sameSecret(internalHeader, internal))) {
    return true;
  }

  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return sameSecret(req.headers.get("authorization") ?? "", `Bearer ${secret}`);
}

// Both sides are SHA-256 hashed before a constant-time compare over the
// fixed-size digests — no early return on length, so nothing about the secret
// (not even its length) leaks through timing.
async function sameSecret(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(given)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  const va = new Uint8Array(a);
  const vb = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

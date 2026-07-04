import type { NextRequest } from "next/server";

// Shared bearer-secret check for the /api/cron/* routes (length-aware
// constant-ish compare against CRON_SECRET). Used by the newsletter, backup,
// and revalidate cron routes so the comparison logic lives in one place.
export function authorizedCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= header.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

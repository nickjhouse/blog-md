import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-error";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { passwordMatches } from "@/lib/setup/core";
import { getSetupStatus, setUnlockCookie, setupPassword } from "@/lib/setup/status";

export const dynamic = "force-dynamic";

// POST /api/setup/unlock { password } — checks the SETUP_PASSWORD chosen at
// deploy time and, if it matches, sets a short-lived signed cookie that the
// other /api/setup/* routes require. 404 once setup is locked.
export async function POST(req: NextRequest) {
  const status = await getSetupStatus();
  if (status.kind === "locked") return jsonError("Not found.", 404);
  if (status.kind === "env-missing")
    return jsonError(`Missing settings: ${status.missing.join(", ")}`, 409);

  // Per-isolate only (see rate-limit.ts), plus a fixed delay on failure, so
  // guessing is slow. A long random SETUP_PASSWORD is the real defense.
  if (!rateLimit(`setup-unlock:${clientIp(req)}`, 10, 15 * 60 * 1000))
    return jsonError("Too many attempts. Wait 15 minutes and try again.", 429);

  const body = (await req.json().catch(() => null)) as { password?: unknown } | null;
  const given = typeof body?.password === "string" ? body.password : "";
  if (!(await passwordMatches(given, setupPassword()))) {
    await new Promise((r) => setTimeout(r, 1000));
    return jsonError("That's not the setup password.", 401);
  }

  await setUnlockCookie(req.nextUrl.protocol === "https:");
  return NextResponse.json({ ok: true });
}

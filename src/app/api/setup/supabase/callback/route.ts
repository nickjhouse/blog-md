import { NextResponse, type NextRequest } from "next/server";
import {
  exchangeCode,
  getConnectBaseUrl,
  saveConnectedToken,
  takeFlow,
} from "@/lib/setup/connect";
import { sameString } from "@/lib/setup/oauth";
import { getSetupStatus } from "@/lib/setup/status";

export const dynamic = "force-dynamic";

// GET /api/setup/supabase/callback?code&state (or ?error): where the sign-in
// helper sends the browser back after Supabase's consent screen. Checks the
// state against this browser's flow cookie, swaps the code for an access token
// (kept in a sealed httpOnly cookie until the database step is done), then
// returns to /setup.
//
// No setup-password check here: the unlock cookie is SameSite=Strict, so the
// browser leaves it off this cross-site redirect. The flow cookie stands in for
// it, since only an unlocked session can create one (see ../start).
export async function GET(req: NextRequest) {
  const status = await getSetupStatus();
  if (status.kind === "locked") return new NextResponse("Not found.", { status: 404 });

  const params = req.nextUrl.searchParams;
  const flow = await takeFlow();
  const state = params.get("state") ?? "";
  if (!flow || !state || !sameString(state, flow.state)) return backToSetup("expired");
  const error = params.get("error");
  if (error)
    return backToSetup(
      error === "access_denied"
        ? "denied"
        : error === "temporarily_unavailable"
          ? "unavailable"
          : "failed",
    );

  const code = params.get("code") ?? "";
  const base = getConnectBaseUrl();
  if (!code || !base) return backToSetup("failed");

  try {
    const { accessToken, expiresIn } = await exchangeCode(base, code, flow.verifier);
    await saveConnectedToken(req.nextUrl.protocol === "https:", accessToken, expiresIn);
  } catch (e) {
    console.error("[setup] Connect with Supabase failed:", e instanceof Error ? e.message : e);
    return backToSetup("failed");
  }
  return backToSetup();
}

// A tiny page that moves on to /setup by itself, instead of a 302. After a
// cross-site redirect chain the browser would leave the SameSite=Strict unlock
// cookie off a redirected /setup request (and show the password screen again);
// a navigation started by this page counts as same-site, so it's sent.
function backToSetup(code?: string) {
  const target = code ? `/setup?supabase=${code}` : "/setup";
  const html = `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${target}"><title>Back to setup</title><p style="font-family:system-ui,sans-serif">Returning to setup… <a href="${target}">Continue</a></p><script>location.replace(${JSON.stringify(target)})</script>`;
  return new NextResponse(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

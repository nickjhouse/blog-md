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
// (kept in a sealed httpOnly cookie until the database work is done), then
// returns to the page that started it: /setup, or /admin/updates when an
// admin is applying the migrations an update brought. (The helper only ever
// returns to this path, so both flows share it.)
//
// No password or session check here: the unlock cookie is SameSite=Strict, so
// the browser leaves it off this cross-site redirect. The flow cookie stands
// in for it, since only an unlocked /setup session or a signed-in admin can
// create one (see ../start and /api/admin/updates/connect).
export async function GET(req: NextRequest) {
  const flow = await takeFlow();
  const purpose = flow?.purpose ?? "setup";
  if (purpose === "setup") {
    const status = await getSetupStatus();
    if (status.kind === "locked") return new NextResponse("Not found.", { status: 404 });
  }
  const back = (code?: string) => backTo(purpose === "admin" ? "/admin/updates" : "/setup", code);

  const params = req.nextUrl.searchParams;
  const state = params.get("state") ?? "";
  if (!flow || !state || !sameString(state, flow.state)) return back("expired");
  const error = params.get("error");
  if (error)
    return back(
      error === "access_denied"
        ? "denied"
        : error === "temporarily_unavailable"
          ? "unavailable"
          : "failed",
    );

  const code = params.get("code") ?? "";
  const base = getConnectBaseUrl();
  if (!code || !base) return back("failed");

  try {
    const { accessToken, expiresIn } = await exchangeCode(base, code, flow.verifier);
    await saveConnectedToken(req.nextUrl.protocol === "https:", accessToken, expiresIn);
  } catch (e) {
    console.error("[setup] Connect with Supabase failed:", e instanceof Error ? e.message : e);
    return back("failed");
  }
  return back();
}

// A tiny page that moves on by itself, instead of a 302. After a cross-site
// redirect chain the browser would leave SameSite=Strict cookies (the setup
// unlock, the connected token) off a redirected request; a navigation started
// by this page counts as same-site, so they're sent.
function backTo(path: "/setup" | "/admin/updates", code?: string) {
  const target = code ? `${path}?supabase=${code}` : path;
  const html = `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${target}"><title>Returning…</title><p style="font-family:system-ui,sans-serif">Returning to your blog… <a href="${target}">Continue</a></p><script>location.replace(${JSON.stringify(target)})</script>`;
  return new NextResponse(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

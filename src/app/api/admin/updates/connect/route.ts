import { NextResponse, type NextRequest } from "next/server";
import { getAdminContext } from "@/lib/auth";
import { getConnectBaseUrl, startFlow } from "@/lib/setup/connect";
import { CALLBACK_PATH, buildConnectUrl, pkceChallenge, randomToken } from "@/lib/setup/oauth";

export const dynamic = "force-dynamic";

// GET /api/admin/updates/connect: the "Connect with Supabase" button on
// /admin/updates. Same OAuth flow as /setup (src/lib/setup/oauth.ts), started
// by a signed-in admin instead of the setup password; the shared callback
// sends the browser back to /admin/updates.
export async function GET(req: NextRequest) {
  const back = (code?: string) =>
    NextResponse.redirect(
      new URL(code ? `/admin/updates?supabase=${code}` : "/admin/updates", req.url),
      303,
    );
  if (!(await getAdminContext())) return back();

  const base = getConnectBaseUrl();
  if (!base) return back("unavailable");

  const state = randomToken();
  const verifier = randomToken(48);
  await startFlow(req.nextUrl.protocol === "https:", { state, verifier, purpose: "admin" });

  return NextResponse.redirect(
    buildConnectUrl(base, {
      returnTo: `${req.nextUrl.origin}${CALLBACK_PATH}`,
      state,
      challenge: await pkceChallenge(verifier),
    }),
    303,
  );
}

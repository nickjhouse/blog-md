import { NextResponse, type NextRequest } from "next/server";
import { getConnectBaseUrl, startFlow } from "@/lib/setup/connect";
import { CALLBACK_PATH, buildConnectUrl, pkceChallenge, randomToken } from "@/lib/setup/oauth";
import { getSetupStatus, isUnlocked } from "@/lib/setup/status";

export const dynamic = "force-dynamic";

// GET /api/setup/supabase/start: the "Connect with Supabase" button. Starts the
// OAuth flow (see src/lib/setup/oauth.ts) and sends the browser to the sign-in
// helper, which forwards it to Supabase's consent screen.
export async function GET(req: NextRequest) {
  const status = await getSetupStatus();
  if (status.kind === "locked") return new NextResponse("Not found.", { status: 404 });
  const back = (code?: string) =>
    NextResponse.redirect(new URL(code ? `/setup?supabase=${code}` : "/setup", req.url), 303);
  if (status.kind !== "open" || !(await isUnlocked())) return back();

  const base = getConnectBaseUrl();
  if (!base) return back("unavailable");

  const state = randomToken();
  const verifier = randomToken(48);
  await startFlow(req.nextUrl.protocol === "https:", { state, verifier, purpose: "setup" });

  return NextResponse.redirect(
    buildConnectUrl(base, {
      returnTo: `${req.nextUrl.origin}${CALLBACK_PATH}`,
      state,
      challenge: await pkceChallenge(verifier),
    }),
    303,
  );
}

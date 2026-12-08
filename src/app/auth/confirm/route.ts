import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

// Handles email confirmation links (and other OTP email links). Two shapes
// arrive here:
//   1. A custom "Confirm signup" template pointing straight at this route:
//        {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/
//   2. Supabase's DEFAULT template ({{ .ConfirmationURL }}). Supabase verifies
//      the email itself, then redirects here (the signUp emailRedirectTo) with
//      ?code=... on success, or ?error=...&error_description=... on failure.
// Shape 2 used to fall through to "Could not confirm email" even though the
// address WAS confirmed, so people saw an error and could then sign in fine.
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  // Guard against open-redirect: only same-origin relative paths are honored.
  const next = safeNext(searchParams.get("next"));

  if (tokenHash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      return NextResponse.redirect(new URL(next, request.url));
    }
  } else if (code) {
    // Supabase only issues a code after the email is verified, so the address
    // is confirmed even if the exchange fails (e.g. the link was opened in a
    // different browser from the one that signed up, which has no PKCE
    // verifier cookie). Sign them in when we can; otherwise ask them to.
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, request.url));
    }
    // A password-reset link needs the session, so there's nothing to fall
    // back to: ask for a fresh link in this browser.
    if (next === "/account/update-password") {
      return NextResponse.redirect(
        new URL(
          "/login?error=That+reset+link+only+works+in+the+browser+you+requested+it+from.+Use+Forgot+password+to+get+a+new+one.",
          request.url,
        ),
      );
    }
    return NextResponse.redirect(
      new URL("/login?notice=Email+confirmed.+Please+sign+in.", request.url),
    );
  }

  return NextResponse.redirect(
    new URL("/login?error=Could+not+confirm+email", request.url),
  );
}

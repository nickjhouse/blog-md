import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";

type CookieToSet = { name: string; value: string; options: CookieOptions };

// Cross-site request check for state-changing API calls. CSRF exposure is
// already low (JSON content-type forces a preflight; Supabase cookies are
// SameSite=Lax), but this makes the defense explicit instead of relying on
// cookie defaults. Browsers send Sec-Fetch-Site on every request and Origin on
// cross-origin mutations; requests carrying neither header are non-browser
// clients (curl, pg_net, the deploy script) which can't ride a victim's
// cookies — allowed through.
function isCrossSiteMutation(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (
    method !== "POST" &&
    method !== "PUT" &&
    method !== "PATCH" &&
    method !== "DELETE"
  ) {
    return false;
  }
  const { pathname } = request.nextUrl;
  if (!pathname.startsWith("/api/")) return false;
  // Cron routes authenticate with a bearer secret and are called by pg_net /
  // the deploy script (no browser, no cookies) — exempt.
  if (pathname.startsWith("/api/cron/")) return false;

  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite) {
    return secFetchSite !== "same-origin" && secFetchSite !== "none";
  }
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).origin !== request.nextUrl.origin;
    } catch {
      return true; // malformed Origin — reject
    }
  }
  return false; // neither header → non-browser client
}

// Refreshes the Supabase auth session on each request so Server Components see a
// valid session. No-ops gracefully until Supabase env vars are configured, so
// the scaffold runs locally before you create your Supabase project.
//
// NOTE: deliberately still the deprecated `middleware` convention, NOT Next
// 16's `proxy.ts`. In Next 16, a proxy file compiles for the Node.js runtime
// UNCONDITIONALLY (build/entries.js: isProxyFile → onServer), and
// @opennextjs/cloudflare does not support Node middleware — middleware.ts
// keeps the Edge runtime the adapter runs in its routing layer. Ignore the
// build deprecation warning until OpenNext ships proxy/Node-middleware
// support, then rename file + function.
export async function middleware(request: NextRequest) {
  if (isCrossSiteMutation(request)) {
    return NextResponse.json({ error: "Cross-site request rejected." }, { status: 403 });
  }

  const url = getSupabaseUrl();
  const publishableKey = getSupabasePublishableKey();

  let response = NextResponse.next({ request });

  if (!url || !publishableKey) {
    return response;
  }

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // Touch the session so expiring tokens get refreshed (new cookies written via
  // setAll above). getClaims() verifies locally with asymmetric signing keys —
  // no per-request network call — and still refreshes via the refresh token.
  // Falls back to a getUser() network call while on the legacy symmetric secret.
  await supabase.auth.getClaims();

  return response;
}

export const config = {
  matcher: [
    // Run on all paths except static assets and image optimization.
    "/((?!api/health|runtime-config\\.js|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

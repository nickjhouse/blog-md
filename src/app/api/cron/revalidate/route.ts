import { NextResponse, type NextRequest } from "next/server";
import { authorizedCron } from "@/lib/cron-auth";
import { revalidateLayout } from "@/lib/revalidate";

export const dynamic = "force-dynamic";

// Post-deploy cache heal. At build time SUPABASE_SECRET_KEY is absent, so
// getSettings() fail-safes to defaults and every force-static page (home,
// category/tag/series, CMS pages) is prerendered with the DEFAULT theme +
// identity baked in; the deploy then seeds the OpenNext cache with that HTML.
// Post pages aren't prerenderable at build (dynamic params, DB unreachable),
// so they render at runtime with the real settings — which is why only the
// static pages regress after a deploy. Calling this right after deploying
// (scripts/post-deploy-revalidate.mjs, npm "postdeploy" hook) invalidates the
// whole layout so each page re-renders with live data on its next visit.
// Without it, pages self-heal one at a time, up to `revalidate` (30 min for
// the home page) after their first post-deploy hit.
export async function POST(req: NextRequest) {
  if (!(await authorizedCron(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  revalidateLayout();
  return NextResponse.json({ ok: true });
}

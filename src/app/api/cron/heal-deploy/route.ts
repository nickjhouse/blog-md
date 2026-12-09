import { NextResponse, type NextRequest } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { authorizedCron } from "@/lib/cron-auth";
import { revalidateLayout } from "@/lib/revalidate";

export const dynamic = "force-dynamic";

// Automatic post-deploy cache heal. Needs no setup from the blog owner.
//
// The problem: builds run without the Supabase secrets, so every force-static
// page (home, category, CMS pages) is prerendered as an EMPTY blog: default
// title, default theme, "No posts yet". The deploy seeds the page cache with
// that HTML, and it would be served until each page's revalidate window
// (hours) ran out. scripts/post-deploy-revalidate.mjs only fixes this for
// `npm run deploy` with CRON_SECRET configured; Git-connected Cloudflare
// builds and the Deploy button never run it.
//
// The fix: worker.ts calls this route in-process (internal cron token, no
// network) before serving the first request of every new isolate, and again on
// every cron tick as a backstop. Each build carries a unique id
// (BLOG_MD_BUILD_ID, set in next.config.mjs). The first call for a given build
// records it in the tag-cache D1 database with INSERT OR IGNORE, and only the
// call that actually inserted the row invalidates the layout, so a deploy is
// healed exactly once however many isolates start at the same moment. After
// that, each call is one indexed D1 write that changes nothing.
type D1Like = {
  prepare(sql: string): {
    bind(...values: unknown[]): { run(): Promise<{ meta?: { changes?: number } }> };
    run(): Promise<unknown>;
  };
};

const BUILD_ID = process.env.BLOG_MD_BUILD_ID ?? "";

export async function POST(req: NextRequest) {
  if (!(await authorizedCron(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!BUILD_ID) return NextResponse.json({ ok: true, skipped: "no build id" });

  let db: D1Like | undefined;
  try {
    db = (getCloudflareContext().env as unknown as { NEXT_TAG_CACHE_D1?: D1Like })
      .NEXT_TAG_CACHE_D1;
  } catch {
    // Not on the Worker runtime (next dev).
  }
  if (!db) return NextResponse.json({ ok: true, skipped: "no tag cache" });
  const d1 = db;

  const insert = () =>
    d1
      .prepare("INSERT OR IGNORE INTO blog_md_deploys (build_id, healed_at) VALUES (?, ?)")
      .bind(BUILD_ID, Date.now())
      .run();
  let res;
  try {
    res = await insert();
  } catch {
    // First run on this database: create the table, then try again.
    await d1
      .prepare(
        "CREATE TABLE IF NOT EXISTS blog_md_deploys (build_id TEXT PRIMARY KEY, healed_at INTEGER NOT NULL)",
      )
      .run();
    res = await insert();
  }
  const healed = (res.meta?.changes ?? 0) > 0;
  if (healed) {
    revalidateLayout();
    console.log(`[heal-deploy] new build ${BUILD_ID}: cached pages invalidated`);
  }
  return NextResponse.json({ ok: true, healed });
}

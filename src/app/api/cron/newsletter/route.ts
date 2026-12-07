import { NextResponse, type NextRequest } from "next/server";
import { authorizedCron } from "@/lib/cron-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { sendPostNewsletter } from "@/lib/newsletter";
import { serverError } from "@/lib/api-error";

export const dynamic = "force-dynamic";


// Catches posts that went live via a future-dated published_at (nothing fires at
// that moment). Triggered every 15 min by the Worker's Cron Trigger (worker.ts →
// scheduled()); also callable with CRON_SECRET (legacy pg_cron; see README.md).
// Idempotent: sendPostNewsletter claims atomically, so re-runs never double-send.

// Only consider posts that went live within this window. The cron exists solely
// to catch scheduled posts crossing their publish time (immediate publishes send
// via the publish route), so anything older than a week is never legitimately
// "due" — this guard prevents a mass-send of historical posts if the toggle is
// flipped on after a period of being off (see migration 0003 for the backfill
// that handles pre-existing posts).
const RECENCY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export async function POST(req: NextRequest) {
  if (!(await authorizedCron(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getSettings();
  if (!settings.auto_newsletter_on_publish) {
    return NextResponse.json({ ok: true, disabled: true, sent: 0 });
  }

  const admin = createAdminClient();
  const { data: due, error: dueErr } = await admin
    .from("posts")
    .select("id, author_id")
    .eq("status", "published")
    .lte("published_at", new Date().toISOString())
    .gte("published_at", new Date(Date.now() - RECENCY_WINDOW_MS).toISOString())
    .is("newsletter_sent_at", null)
    .order("published_at", { ascending: true })
    .limit(50);

  // Don't mask a query failure as "sent: 0" — this is a reliability job, so a
  // failed read must surface as an error (logged + non-200) so the run is retried.
  if (dueErr) return serverError(dueErr);

  const posts = due ?? [];

  // Scope: when authors aren't included, only auto-send posts authored by an
  // admin. Resolve the relevant author roles in one query.
  let adminAuthorIds = new Set<string>();
  if (!settings.auto_newsletter_include_authors) {
    const authorIds = [
      ...new Set(posts.map((p) => p.author_id).filter((x): x is string => !!x)),
    ];
    if (authorIds.length) {
      const { data: profs } = await admin
        .from("profiles")
        .select("id, role")
        .in("id", authorIds);
      adminAuthorIds = new Set(
        (profs ?? []).filter((p) => p.role === "admin").map((p) => p.id),
      );
    }
  }

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const p of posts) {
    const allowed =
      settings.auto_newsletter_include_authors ||
      p.author_id === null ||
      adminAuthorIds.has(p.author_id);
    if (!allowed) {
      skipped++;
      continue;
    }
    const r = await sendPostNewsletter(p.id);
    if (r.status === "ok") sent++;
    else if (r.status === "skipped") skipped++;
    else failed++;
  }

  return NextResponse.json({ ok: true, considered: posts.length, sent, skipped, failed });
}

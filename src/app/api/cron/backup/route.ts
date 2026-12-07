import { NextResponse, type NextRequest } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { runBackup } from "@/lib/backup";
import { authorizedCron } from "@/lib/cron-auth";
import { reportServerError } from "@/lib/error-report";

export const dynamic = "force-dynamic";

// Scheduled off-platform DB backup → R2. Triggered nightly by the Worker's Cron
// Trigger (worker.ts → scheduled(), 03:00 UTC); also callable with CRON_SECRET
// (e.g. legacy pg_cron + pg_net setups; see README.md). No-ops with 503 until
// the BACKUP_R2_BUCKET binding is configured.
//
// Accept-then-run: the response is a 202 and the backup itself runs in
// ctx.waitUntil. pg_net's request timeout is short (~5s) and a backup pages
// through every table — if we ran it before responding, pg_net would drop the
// connection as data grows and Cloudflare could cancel the invocation mid-run,
// leaving partial backups. Success/failure is observable via the run's
// manifest (written last, so a missing manifest = incomplete run) and via the
// error-alert email on failure.
export async function POST(req: NextRequest) {
  if (!(await authorizedCron(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // BACKUP_R2_BUCKET is typed via the CloudflareEnv augmentation in
  // cloudflare-env.d.ts, so no cast is needed.
  const { env, ctx } = getCloudflareContext();
  const bucket = env.BACKUP_R2_BUCKET;
  if (!bucket) {
    return NextResponse.json(
      { ok: false, error: "Backup bucket not configured." },
      { status: 503 },
    );
  }

  ctx.waitUntil(
    runBackup(bucket)
      .then((result) => {
        if (!result.ok) {
          console.error("[backup] failed:", result.error);
          return reportServerError({
            error: new Error(`Backup failed: ${result.error}`),
            route: "/api/cron/backup",
          });
        }
        console.log(`[backup] ok: ${result.key}`);
      })
      .catch((e) =>
        reportServerError({ error: e, route: "/api/cron/backup" }),
      ),
  );

  return NextResponse.json({ ok: true, accepted: true }, { status: 202 });
}

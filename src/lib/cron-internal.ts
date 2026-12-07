// In-process authorization for Cloudflare Cron Triggers.
//
// The scheduled() handler in worker.ts runs the /api/cron/* routes by calling
// the app's own fetch handler directly — the request never touches the
// network. To let those routes tell "called by our own cron trigger" apart
// from an outside request WITHOUT requiring the site owner to configure
// CRON_SECRET, the scheduled handler mints a random per-isolate token, keeps
// it on globalThis (never logged, never sent anywhere), and attaches it to the
// internal request. An outside caller lands in an isolate whose token it has
// no way to learn (256 random bits), and an isolate that never ran a
// scheduled event has no token at all, so the header is useless from outside.
//
// Deliberately dependency-free: worker.ts imports this file directly (it is
// bundled by wrangler, outside Next's module graph).

export const INTERNAL_CRON_HEADER = "x-blog-internal-cron";

const TOKEN_KEY = Symbol.for("blog-md.internal-cron-token");

type TokenHolder = { [TOKEN_KEY]?: string };

/** Returns this isolate's internal cron token, creating it on first use. */
export function internalCronToken(): string {
  const g = globalThis as TokenHolder;
  if (!g[TOKEN_KEY]) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    g[TOKEN_KEY] = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return g[TOKEN_KEY];
}

/** The token if this isolate has minted one, else null (never creates one). */
export function existingInternalCronToken(): string | null {
  return (globalThis as TokenHolder)[TOKEN_KEY] ?? null;
}

export type CronJob = "newsletter" | "backup";

/**
 * Which jobs the every-15-minutes tick at `time` runs: the newsletter sweep
 * every tick, the backup only on the 03:00 UTC tick.
 */
export function jobsFor(time: Date): CronJob[] {
  const jobs: CronJob[] = ["newsletter"];
  if (time.getUTCHours() === 3 && time.getUTCMinutes() < 15) jobs.push("backup");
  return jobs;
}

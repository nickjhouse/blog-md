// Admin → Updates: is this site on the latest blog-md?
//
// The installed version is baked in at build time (next.config.mjs reads
// .github/blog-md-version, which the "Update from blog-md" GitHub workflow
// writes with each update). The latest version comes from blog-md's public
// commit feed, cached for an hour per Worker isolate. Every failure just
// means "unknown": this is information, never a gate.

const UPSTREAM = "https://github.com/nickjhouse/blog-md";
const FEED_URL = `${UPSTREAM}/commits/main.atom`;
const CACHE_MS = 60 * 60 * 1000;
/** After this long without installing the latest version, call it stuck. */
export const STUCK_AFTER_MS = 2 * 24 * 60 * 60 * 1000;

export type UpstreamCommit = { sha: string; date: string; title: string };

export type UpdateStatus =
  | { kind: "not-set-up" }
  | { kind: "unknown"; installed: string }
  | { kind: "current"; installed: string; latest: UpstreamCommit }
  | {
      kind: "behind" | "stuck";
      installed: string;
      latest: UpstreamCommit;
      /** Newer commits in the feed (null when the installed one is older than the feed). */
      newer: number | null;
    };

/** Parses GitHub's commits Atom feed, newest first. Exported for tests. */
export function parseCommitFeed(xml: string): UpstreamCommit[] {
  const out: UpstreamCommit[] = [];
  for (const entry of xml.split("<entry>").slice(1)) {
    const sha = entry.match(/Grit::Commit\/([0-9a-f]{40})/)?.[1];
    const date = entry.match(/<updated>([^<]+)<\/updated>/)?.[1];
    const title = entry.match(/<title>\s*([\s\S]*?)\s*<\/title>/)?.[1] ?? "";
    if (sha && date) out.push({ sha, date, title: decodeEntities(title) });
  }
  return out;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Pure decision, unit-tested. */
export function decideUpdateStatus(
  installed: string,
  feed: UpstreamCommit[] | null,
  now: number,
): UpdateStatus {
  if (!installed) return { kind: "not-set-up" };
  if (!feed?.length) return { kind: "unknown", installed };
  const latest = feed[0];
  if (latest.sha === installed) return { kind: "current", installed, latest };
  const idx = feed.findIndex((c) => c.sha === installed);
  const newer = idx === -1 ? null : idx;
  const age = now - Date.parse(latest.date);
  return {
    kind: Number.isFinite(age) && age > STUCK_AFTER_MS ? "stuck" : "behind",
    installed,
    latest,
    newer,
  };
}

let cache: { feed: UpstreamCommit[] | null; at: number } | null = null;

async function fetchFeed(): Promise<UpstreamCommit[] | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.feed;
  let feed: UpstreamCommit[] | null = null;
  try {
    const res = await fetch(FEED_URL, {
      headers: { accept: "application/atom+xml" },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) feed = parseCommitFeed(await res.text());
  } catch {
    feed = null;
  }
  cache = { feed, at: Date.now() };
  return feed;
}

export async function getUpdateStatus(): Promise<UpdateStatus> {
  const installed = process.env.BLOG_MD_VERSION ?? "";
  if (!installed) return { kind: "not-set-up" };
  return decideUpdateStatus(installed, await fetchFeed(), Date.now());
}

export const BLOG_MD_REPO = UPSTREAM;

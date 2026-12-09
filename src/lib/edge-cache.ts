import { getCloudflareContext } from "@opennextjs/cloudflare";

// Short-lived edge cache for cheap-to-serve, expensive-to-build GET responses
// (RSS feeds). Same caches.default pattern as /brand-logo and og-cache.ts.
//
// Why: these routes are force-dynamic, so every hit boots the Next request
// pipeline, creates Supabase clients and builds the XML. That alone sits
// right around the Workers free plan's 10 ms CPU limit, and feed readers and
// crawlers poll them all day, eating the same per-isolate CPU slack that
// visitors' page loads need (Error 1102). A cache hit skips all of it.
//
// Keyed on the full request URL. The TTL bounds staleness: a new post shows up
// in the feed within `ttlSeconds`. Only 200 responses are stored.
export async function withEdgeCache(
  req: Request,
  ttlSeconds: number,
  build: () => Promise<Response>,
): Promise<Response> {
  // caches.default exists only on the Workers runtime; in `next dev` (Node)
  // it's absent, so fall through to an uncached build locally.
  const cache =
    typeof caches !== "undefined" && "default" in caches
      ? caches.default
      : undefined;
  const cacheKey = new Request(req.url, { method: "GET" });

  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  const built = await build();
  if (!cache || built.status !== 200) return built;

  const body = await built.arrayBuffer();
  const headers = new Headers(built.headers);
  headers.set("Cache-Control", `public, max-age=0, s-maxage=${ttlSeconds}`);
  const response = new Response(body, { status: 200, headers });

  try {
    const { ctx } = getCloudflareContext();
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  } catch {
    // Not on the Worker runtime (build time) — skip caching.
  }
  return response;
}

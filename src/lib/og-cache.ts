import { getCloudflareContext } from "@opennextjs/cloudflare";
import { SITE_URL } from "@/lib/site.config";

// Edge cache for generated Open Graph images (same caches.default pattern as
// /brand-logo). Satori + PNG encoding routinely costs tens of ms of CPU — the
// single most likely 1102 (CPU limit) source on the Workers free tier — and
// crawlers re-fetch OG images on every share. The cheap DB reads still run per
// request; what's cached is the expensive render (and its font fetch).
//
// Cache key = path + a hash of the card's actual inputs (title/category/site
// name/palette), so any content change produces a new key and the old entry
// just expires unused. No version counters or manual purging needed.

// FNV-1a 32-bit — tiny, synchronous, plenty for cache-key derivation (a rare
// collision would only serve a stale card until the TTL lapses).
function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

// With content-hashed keys the TTL only bounds how long unused entries linger.
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export async function withOgCache(
  keyPath: string,
  keyInputs: unknown,
  render: () => Promise<Response>,
): Promise<Response> {
  // caches.default exists only on the Workers runtime; in `next dev` (Node)
  // it's absent, so guard it and fall through to an uncached render locally.
  const cache =
    typeof caches !== "undefined" && "default" in caches
      ? caches.default
      : undefined;

  const hash = fnv1a(JSON.stringify(keyInputs));
  const cacheKey = new Request(
    new URL(`/__og-cache${keyPath}?k=${hash}`, SITE_URL).toString(),
    { method: "GET" },
  );

  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  // Buffer + rewrap so WE control Cache-Control (ImageResponse sets its own,
  // which would otherwise dictate the edge-cache TTL).
  const rendered = await render();
  const buf = await rendered.arrayBuffer();
  const response = new Response(buf, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": `public, max-age=${MAX_AGE_SECONDS}`,
    },
  });

  // Store at the edge for subsequent hits. waitUntil so it doesn't add latency
  // to this response. Guarded: getCloudflareContext only exists on the Worker
  // runtime (skipped in `next dev` / at build time).
  if (cache) {
    try {
      const { ctx } = getCloudflareContext();
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    } catch {
      // Not on the Worker runtime — skip caching.
    }
  }

  return response;
}

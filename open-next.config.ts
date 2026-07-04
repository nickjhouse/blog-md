import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";

// Caching overrides:
//  - incrementalCache: R2 — stores rendered ISR pages (binding
//    NEXT_INC_CACHE_R2_BUCKET → my-blog-cache), wrapped in a regional cache
//    (Cache API, per data center) in SHORT-LIVED mode: repeat hits within a
//    minute skip the R2 read entirely. Short-lived (not long-lived) because
//    the app leans on surgical on-demand revalidation (src/lib/revalidate.ts)
//    and no cache purge is configured — long-lived could serve up to ~30 min
//    of stale HTML in other regions after a revalidatePath. One minute of
//    cross-region staleness is an acceptable ceiling.
//  - queue: Durable-Object queue (binding NEXT_CACHE_DO_QUEUE → DOQueueHandler)
//    — synchronises/dedupes time-based revalidations in production.
//  - tagCache: D1 (binding NEXT_TAG_CACHE_D1 → my-blog-tags) — enables
//    on-demand revalidatePath/revalidateTag.
//  - enableCacheInterception: serve cached ISR pages from the routing layer
//    without entering the Next server — direct CPU savings on the Workers free
//    tier. Safe here: interception runs AFTER middleware (verified in
//    @opennextjs/aws routingHandler), so the Supabase session refresh still
//    executes; cached pages are cookieless by design; no PPR in use.
export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(r2IncrementalCache, {
    mode: "short-lived",
  }),
  queue: doQueue,
  tagCache: d1NextTagCache,
  enableCacheInterception: true,
});

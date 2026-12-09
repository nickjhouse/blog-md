import { getPostsForFeed } from "@/lib/seo";
import { SITE_URL } from "@/lib/site.config";
import { getSiteIdentity } from "@/lib/identity";
import { buildRssXml, rssResponse } from "@/lib/feed";
import { withEdgeCache } from "@/lib/edge-cache";

// Edge-cached for 10 minutes (see src/lib/edge-cache.ts): feed readers poll
// these constantly, and each uncached build costs about the whole free-plan
// CPU budget. A new post appears in the feed within 10 minutes.
const FEED_TTL_SECONDS = 600;

// Dynamic (not ISR) so a build without DB access can't bake in an empty feed;
// the edge cache above does the caching instead.
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  return withEdgeCache(req, FEED_TTL_SECONDS, () => buildFeed());
}

async function buildFeed(): Promise<Response> {
  const [posts, identity] = await Promise.all([
    getPostsForFeed(30),
    getSiteIdentity(),
  ]);

  const body = buildRssXml({
    title: identity.name,
    description: identity.description,
    link: SITE_URL,
    feedUrl: `${SITE_URL}/feed.xml`,
    language: identity.locale,
    posts,
  });
  return rssResponse(body);
}

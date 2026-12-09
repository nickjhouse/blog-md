import { getCategoryFeed } from "@/lib/seo";
import { SITE_URL } from "@/lib/site.config";
import { getSiteIdentity } from "@/lib/identity";
import { buildRssXml, rssResponse } from "@/lib/feed";
import { withEdgeCache } from "@/lib/edge-cache";

// Edge-cached for 10 minutes (see src/lib/edge-cache.ts): feed readers poll
// these constantly, and each uncached build costs about the whole free-plan
// CPU budget. A new post appears in the feed within 10 minutes.
const FEED_TTL_SECONDS = 600;

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(req: Request, ctx: Ctx): Promise<Response> {
  return withEdgeCache(req, FEED_TTL_SECONDS, () => buildFeed(ctx));
}

async function buildFeed({ params }: Ctx): Promise<Response> {
  const { slug } = await params;
  const [feed, identity] = await Promise.all([
    getCategoryFeed(decodeURIComponent(slug)),
    getSiteIdentity(),
  ]);
  if (!feed) return new Response("Not found", { status: 404 });

  const body = buildRssXml({
    title: `${identity.name} — ${feed.label}`,
    description: `Posts in ${feed.label} on ${identity.name}.`,
    link: `${SITE_URL}/category/${slug}`,
    feedUrl: `${SITE_URL}/category/${slug}/feed.xml`,
    language: identity.locale,
    posts: feed.posts,
  });
  return rssResponse(body);
}

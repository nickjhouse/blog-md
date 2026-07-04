import { NextResponse, type NextRequest } from "next/server";
import { getPostsPage } from "@/lib/posts";

// Request-dependent GET (reads searchParams; cursor pagination shouldn't be
// cached or it'd serve stale pages) → never cache.
export const dynamic = "force-dynamic";

// Legitimate cursor values are echoes of what this endpoint previously returned:
// a PostgREST timestamptz (ISO 8601, optional fractional seconds, Z or ±HH:MM
// offset) and a UUID. Anything else is rejected up front — getPostsPage
// interpolates the cursor into a PostgREST `.or()` filter string, where an
// unvalidated `,` or `)` would inject extra filter clauses. NOTE: the timestamp
// is validated but NOT re-serialized (e.g. via new Date().toISOString()) — that
// would truncate Postgres microseconds to JS milliseconds and break the
// keyset's `published_at.eq` tie-break, silently skipping rows.
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TS_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

// Public, read-only pagination endpoint backing the infinite-scroll feed. Returns
// the next page of published posts (optionally within a category) after the given
// keyset cursor, plus a `hasMore` flag.
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit")) || 10));
  const categoryId = searchParams.get("categoryId") || null;
  const cursorPublishedAt = searchParams.get("cursorPublishedAt");
  const cursorId = searchParams.get("cursorId");

  // Reject malformed inputs with a 400 (not a PostgREST 500 — or worse, an
  // injected filter). category_id is a uuid column, so garbage can 400 too.
  if (categoryId && !UUID_RE.test(categoryId)) {
    return NextResponse.json({ error: "Invalid category." }, { status: 400 });
  }
  if (
    (cursorPublishedAt || cursorId) &&
    !(
      cursorPublishedAt &&
      cursorId &&
      ISO_TS_RE.test(cursorPublishedAt) &&
      UUID_RE.test(cursorId)
    )
  ) {
    return NextResponse.json({ error: "Invalid cursor." }, { status: 400 });
  }

  const cursor =
    cursorPublishedAt && cursorId
      ? { publishedAt: cursorPublishedAt, id: cursorId }
      : null;

  try {
    const { posts, hasMore } = await getPostsPage({ limit, categoryId, cursor });
    return NextResponse.json({ posts, hasMore });
  } catch {
    return NextResponse.json({ error: "Failed to load posts." }, { status: 500 });
  }
}

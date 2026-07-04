import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export type CommentItem = {
  id: string;
  body: string;
  status: "visible" | "hidden" | "pending";
  created_at: string;
  edited_at: string | null;
  author_id: string;
  parent_id: string | null;
  author: { display_name: string | null; avatar_url: string | null } | null;
};

// Comments for a post, oldest first. RLS returns only visible comments to
// regular readers; admins also see hidden ones (flagged via `status`).
export async function getCommentsForPost(
  postId: string,
): Promise<CommentItem[]> {
  // Paged: a single select silently truncates at PostgREST's 1000-row cap —
  // a busy thread would just lose its newest comments. Deterministic order
  // (created_at, id) keeps pages stable while paging.
  const supabase = await createClient();
  const PAGE = 1000;
  const out: CommentItem[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("comments")
      .select(
        "id, body, status, created_at, edited_at, author_id, parent_id, author:profiles(display_name, avatar_url)",
      )
      .eq("post_id", postId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

// Admin-only: which of these author ids are currently blocked. Used to show
// Block vs Unblock. Kept separate so block state isn't broadcast to everyone.
// Service-role client: is_blocked isn't SELECT-grantable to the API roles
// (migration 0004). The only caller (GET /api/comments) gates this behind
// viewer.isAdmin, so the block state still reaches admins exclusively.
export async function getBlockedAuthorIds(
  authorIds: string[],
): Promise<string[]> {
  if (authorIds.length === 0) return [];
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("id")
    .in("id", authorIds)
    .eq("is_blocked", true);

  if (error) throw error;
  return (data ?? []).map((r) => r.id);
}

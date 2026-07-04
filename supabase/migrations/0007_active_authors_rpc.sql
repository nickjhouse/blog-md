-- Authors (author/admin role) with at least one live post — for the sitemap.
-- Modeled on active_categories/active_tags (0001): DB-side aggregation
-- replaces a whole-posts scan in JS that silently capped at PostgREST's
-- 1000-row limit, losing sitemap author entries past 1000 posts.
CREATE OR REPLACE FUNCTION "public"."active_authors"() RETURNS TABLE("id" "uuid", "display_name" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select pr.id, pr.display_name
  from public.profiles pr
  where pr.role in ('author', 'admin')
    and pr.display_name is not null
    and exists (
      select 1 from public.posts p
      where p.author_id = pr.id
        and p.status = 'published'
        and p.published_at <= now()
    )
  order by pr.display_name;
$$;

ALTER FUNCTION "public"."active_authors"() OWNER TO "postgres";

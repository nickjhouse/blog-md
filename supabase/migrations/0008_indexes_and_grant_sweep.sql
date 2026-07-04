-- Small performance indexes + finish the API-role privilege sweep.

-- Moderation queue: WHERE status = 'pending' ORDER BY created_at. Partial
-- index keeps it tiny (only pending rows) while serving both the queue list
-- and the pending count behind the admin nav badge.
CREATE INDEX IF NOT EXISTS "comments_pending_created_idx"
  ON "public"."comments" USING "btree" ("created_at")
  WHERE "status" = 'pending';

-- Un-indexed FK columns that back cascades/lookups: deleting a post scans
-- bookmarks; deleting a profile scans media (uploaded_by SET NULL) and
-- comment_reports (reporter_id).
CREATE INDEX IF NOT EXISTS "bookmarks_post_idx"
  ON "public"."bookmarks" USING "btree" ("post_id");
CREATE INDEX IF NOT EXISTS "media_uploaded_by_idx"
  ON "public"."media" USING "btree" ("uploaded_by");
CREATE INDEX IF NOT EXISTS "comment_reports_reporter_idx"
  ON "public"."comment_reports" USING "btree" ("reporter_id");

-- Finish what 0005 started: the 0001 baseline also granted REFERENCES,
-- TRIGGER, and MAINTAIN to the API roles on every table (and to future tables
-- via default privileges). None are reachable through PostgREST and none have
-- any legitimate API-role use — clear them like TRUNCATE. REVOKE is a no-op
-- where not granted, so this is safe to re-run.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format(
      'REVOKE REFERENCES, TRIGGER, MAINTAIN ON TABLE "public".%I FROM "anon", "authenticated"',
      t.tablename
    );
  END LOOP;
END $$;

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public"
  REVOKE REFERENCES, TRIGGER, MAINTAIN ON TABLES FROM "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public"
  REVOKE REFERENCES, TRIGGER, MAINTAIN ON TABLES FROM "authenticated";

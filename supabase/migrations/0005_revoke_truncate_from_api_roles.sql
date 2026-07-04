-- Sweep: revoke TRUNCATE from the API roles on every public table.
--
-- The 0001 baseline dump granted TRUNCATE (alongside REFERENCES/TRIGGER/
-- MAINTAIN) to anon and authenticated on every table, and its ALTER DEFAULT
-- PRIVILEGES statements grant the same to every FUTURE table. TRUNCATE is not
-- subject to RLS and empties a table wholesale. It is not reachable through
-- PostgREST (no API surface exposes it), so this is defense-in-depth rather
-- than a live vulnerability — but there is no legitimate reason for API roles
-- to hold it. 0004 revoked it on profiles; this covers everything else.

-- All existing public tables (dynamic, so any table added between the baseline
-- and this migration is covered too). REVOKE is a no-op where not granted.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format(
      'REVOKE TRUNCATE ON TABLE "public".%I FROM "anon", "authenticated"',
      t.tablename
    );
  END LOOP;
END $$;

-- Stop granting TRUNCATE to future tables. Must target the same grantor role
-- ("postgres") as the baseline's ALTER DEFAULT PRIVILEGES statements.
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public"
  REVOKE TRUNCATE ON TABLES FROM "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public"
  REVOKE TRUNCATE ON TABLES FROM "authenticated";

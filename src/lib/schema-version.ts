import { createAdminClient } from "@/lib/supabase/admin";
import { latestSchemaVersion, migrationNumber } from "@/lib/setup/core";
import { MIGRATIONS } from "@/lib/setup/migrations.generated";

// Is this site's database behind the code that's deployed?
//
// Every migration from 0012 on raises site_settings.schema_version to its own
// number, so comparing that with the newest bundled migration tells us — with
// only the secret key the site already has — whether an update brought SQL
// that hasn't run yet. /admin then shows an "Update database" banner, and
// /admin/updates applies the missing migrations after a Supabase sign-in.
//
// Databases from before 0012 have no schema_version column. For those, the
// columns earlier migrations added tell us roughly where they are; anything
// after that is re-applied, which is why migrations must be safe to re-run.

/** Newest migration this deploy ships. */
export const LATEST_SCHEMA_VERSION = latestSchemaVersion(MIGRATIONS);

// PostgREST / Postgres codes meaning "that column isn't there".
const MISSING_COLUMN = new Set(["PGRST204", "42703"]);

async function hasColumn(column: string): Promise<boolean | null> {
  const { error } = await createAdminClient()
    .from("site_settings")
    .select(column)
    .eq("id", true)
    .maybeSingle();
  if (!error) return true;
  return MISSING_COLUMN.has(error.code ?? "") ? false : null;
}

/**
 * The database's schema version, or null when it can't be read (no settings
 * row, Supabase unreachable). Null never triggers the banner.
 */
export async function getDatabaseVersion(): Promise<number | null> {
  try {
    const { data, error } = await createAdminClient()
      .from("site_settings")
      .select("schema_version")
      .eq("id", true)
      .maybeSingle();
    if (!error) {
      const v = (data as { schema_version?: unknown } | null)?.schema_version;
      return typeof v === "number" ? v : null;
    }
    if (!MISSING_COLUMN.has(error.code ?? "")) return null;
    // Before 0012: 0010 added google_signin_enabled. 0009 and earlier are part
    // of every supported install.
    const has0010 = await hasColumn("google_signin_enabled");
    if (has0010 === null) return null;
    return has0010 ? 10 : 9;
  } catch {
    return null;
  }
}

/** How many migrations the database is behind, or 0 if unknown / up to date. */
export async function pendingDatabaseUpdates(): Promise<number> {
  const version = await getDatabaseVersion();
  if (version === null || version >= LATEST_SCHEMA_VERSION) return 0;
  return MIGRATIONS.filter((m) => migrationNumber(m.name) > version).length;
}

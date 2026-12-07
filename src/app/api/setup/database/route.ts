import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-error";
import { getSupabaseUrl } from "@/lib/supabase/env";
import {
  MIGRATION_SPACING_MS,
  isMigrationVersionClash,
  mergeAllowList,
  pendingMigrations,
  projectRefFromUrl,
} from "@/lib/setup/core";
import { MIGRATIONS } from "@/lib/setup/migrations.generated";
import {
  ManagementApiError,
  applyMigration,
  getAuthConfig,
  getProject,
  listAppliedMigrations,
  runQuery,
  updateAuthConfig,
} from "@/lib/setup/management";
import { getSetupStatus, isUnlocked } from "@/lib/setup/status";

export const dynamic = "force-dynamic";

// POST /api/setup/database { token } — with a Supabase access token (used for
// this request only, never stored):
//  1. applies every bundled migration not yet in the project's migration
//     history, in order;
//  2. points Supabase Auth's Site URL + redirect allow-list at this site, so
//     confirmation / password-reset emails link here instead of localhost.
export async function POST(req: NextRequest) {
  const status = await getSetupStatus();
  if (status.kind === "locked") return jsonError("Not found.", 404);
  if (status.kind !== "open")
    return jsonError("Setup can't continue yet. Reload the page for details.", 409);
  if (!(await isUnlocked()))
    return jsonError("Your setup session expired. Reload and enter the setup password again.", 401);

  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!token) return jsonError("Paste your Supabase access token.", 400);

  const ref = projectRefFromUrl(getSupabaseUrl());
  if (!ref)
    return jsonError(
      "SUPABASE_URL must look like https://<project-ref>.supabase.co for automatic setup.",
      409,
    );

  const applied: string[] = [];
  try {
    await getProject(token, ref);
  } catch (e) {
    if (e instanceof ManagementApiError && (e.status === 401 || e.status === 403))
      return jsonError(`Supabase didn't accept that access token. ${PERMISSIONS_HINT}`, 400);
    if (e instanceof ManagementApiError && e.status === 404)
      return jsonError(
        "That access token can't see this blog's Supabase project. Make sure you're signed in to the account that owns it.",
        400,
      );
    return managementFailure(e, "checking the access token");
  }

  try {
    const done = await listAppliedMigrations(token, ref);
    if (done.length === 0) {
      // Tables already there but no migration history = set up by hand (SQL
      // editor). Re-running 0001 would fail half-way, so stop and explain.
      const [row] = await runQuery<{ present: boolean }>(
        token,
        ref,
        "select to_regclass('public.profiles') is not null as present",
      );
      if (row?.present)
        return jsonError(
          "This database already has blog-md tables that weren't installed by /setup. Use a fresh Supabase project, or finish setup by hand (see the README).",
          409,
        );
    }
    // Supabase versions each applied migration with a seconds-resolution
    // timestamp, so back-to-back applies can land in the same second and
    // clash. Space them out, and retry once if a clash happens anyway.
    let lastAppliedAt = 0;
    for (const m of pendingMigrations(MIGRATIONS, done)) {
      try {
        await sleep(lastAppliedAt + MIGRATION_SPACING_MS - Date.now());
        try {
          await applyMigration(token, ref, m.name, m.sql);
        } catch (e) {
          if (!(e instanceof ManagementApiError && isMigrationVersionClash(e.message))) throw e;
          await sleep(MIGRATION_SPACING_MS);
          await applyMigration(token, ref, m.name, m.sql);
        }
      } catch (e) {
        return managementFailure(e, `running migration ${m.name}`, applied);
      }
      lastAppliedAt = Date.now();
      applied.push(m.name);
    }
    // Make the new tables visible to the API right away.
    await runQuery(token, ref, "notify pgrst, 'reload schema'").catch(() => {});
  } catch (e) {
    return managementFailure(e, "reading the migration history", applied);
  }

  const siteUrl = req.nextUrl.origin;
  try {
    const auth = await getAuthConfig(token, ref);
    await updateAuthConfig(token, ref, {
      site_url: siteUrl,
      uri_allow_list: mergeAllowList(auth.uri_allow_list, `${siteUrl}/**`),
    });
  } catch (e) {
    return managementFailure(e, "updating the sign-in settings", applied);
  }

  return NextResponse.json({ ok: true, applied, siteUrl });
}

function sleep(ms: number) {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
}

// The scoped-token permissions /setup needs (also listed in SetupWizard).
const PERMISSIONS_HINT =
  "The token needs Read and write on: Project settings, Database, Migrations, and Auth config. Create a new token with those and try again.";

function managementFailure(e: unknown, step: string, applied: string[] = []) {
  console.error(`[setup] failed while ${step}:`, e);
  if (e instanceof ManagementApiError && (e.status === 401 || e.status === 403)) {
    return NextResponse.json(
      { error: `Supabase refused that while ${step}. ${PERMISSIONS_HINT}`, applied },
      { status: 400 },
    );
  }
  const detail = e instanceof Error ? e.message : String(e);
  return NextResponse.json(
    {
      error: `Something went wrong while ${step}: ${detail}`,
      applied,
    },
    { status: 502 },
  );
}

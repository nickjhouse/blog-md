import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-error";
import { requireAdmin, parseJson } from "@/lib/route-guards";
import { getSupabaseUrl } from "@/lib/supabase/env";
import {
  MIGRATION_SPACING_MS,
  isMigrationVersionClash,
  migrationsAfter,
  projectRefFromUrl,
} from "@/lib/setup/core";
import { MIGRATIONS } from "@/lib/setup/migrations.generated";
import {
  ManagementApiError,
  applyMigration,
  getProject,
  listAppliedMigrations,
  runQuery,
} from "@/lib/setup/management";
import { clearConnectedToken, getConnectedToken } from "@/lib/setup/connect";
import { getDatabaseVersion } from "@/lib/schema-version";
import { revalidateLayout } from "@/lib/revalidate";

export const dynamic = "force-dynamic";

// POST /api/admin/updates { token?, action, name? }: applies the migrations
// a blog-md update brought, for /admin/updates. Admin only. Uses the token
// "Connect with Supabase" left in a sealed cookie, or one the admin pasted
// (used for this request only, never stored). One step per call so the page
// can show progress:
//
//  action "plan"   → which migrations are missing (by the database's
//                    schema_version and Supabase's migration history);
//  action "apply"  → applies ONE of them and records it in that history;
//  action "finish" → reloads the API schema and forgets the connected token.
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if (gate instanceof NextResponse) return gate;

  const body = await parseJson<{ token?: unknown; action?: unknown; name?: unknown }>(req);
  const pasted = typeof body.token === "string" ? body.token.trim() : "";
  const token = pasted || (await getConnectedToken()) || "";
  if (!token)
    return jsonError(
      "Connect with Supabase first. If you already did, the connection may have expired: connect again.",
      400,
    );

  const ref = projectRefFromUrl(getSupabaseUrl());
  if (!ref)
    return jsonError(
      "SUPABASE_URL must look like https://<project-ref>.supabase.co to update the database from here. Run the SQL files in the Supabase SQL Editor instead.",
      409,
    );

  switch (body.action) {
    case "plan":
      return plan(token, ref, !pasted);
    case "apply":
      return apply(token, ref, typeof body.name === "string" ? body.name : "");
    case "finish": {
      await runQuery(token, ref, "notify pgrst, 'reload schema'").catch(() => {});
      if (!pasted) await clearConnectedToken();
      revalidateLayout();
      return NextResponse.json({ ok: true });
    }
    default:
      return jsonError("Unknown action.", 400);
  }
}

async function plan(token: string, ref: string, connected: boolean) {
  try {
    await getProject(token, ref);
  } catch (e) {
    if (e instanceof ManagementApiError && (e.status === 401 || e.status === 403))
      return jsonError(
        connected
          ? "Supabase didn't accept the connection. Click Connect with Supabase again."
          : "Supabase didn't accept that access token.",
        400,
      );
    if (e instanceof ManagementApiError && e.status === 404)
      return jsonError(
        `You're connected, but not to the organization that owns this blog's Supabase project (${ref}). Click Connect with Supabase again and pick that organization.`,
        400,
      );
    return failure(e, "checking access to your Supabase project");
  }

  const version = await getDatabaseVersion();
  if (version === null)
    return jsonError("Couldn't read this site's database version. Reload the page and try again.", 502);
  try {
    const applied = await listAppliedMigrations(token, ref);
    return NextResponse.json({
      ok: true,
      pending: migrationsAfter(MIGRATIONS, version, applied).map((m) => m.name),
      spacingMs: MIGRATION_SPACING_MS,
    });
  } catch (e) {
    return failure(e, "reading the migration history");
  }
}

async function apply(token: string, ref: string, name: string) {
  const m = MIGRATIONS.find((x) => x.name === name);
  if (!m) return jsonError("Unknown migration.", 400);
  try {
    // A retried click (or a double submit) never re-runs one.
    if ((await listAppliedMigrations(token, ref)).includes(m.name))
      return NextResponse.json({ ok: true, alreadyApplied: true });
    try {
      await applyMigration(token, ref, m.name, m.sql);
    } catch (e) {
      if (!(e instanceof ManagementApiError && isMigrationVersionClash(e.message))) throw e;
      await new Promise((r) => setTimeout(r, MIGRATION_SPACING_MS));
      await applyMigration(token, ref, m.name, m.sql);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return failure(e, `running ${m.name}`);
  }
}

function failure(e: unknown, step: string) {
  console.error(`[admin/updates] failed while ${step}:`, e);
  if (e instanceof ManagementApiError && (e.status === 401 || e.status === 403))
    return jsonError(
      `Supabase refused that while ${step}. Click Connect with Supabase again and approve access.`,
      400,
    );
  const detail = e instanceof Error ? e.message : String(e);
  return jsonError(`Something went wrong while ${step}: ${detail}`, 502);
}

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
import { clearConnectedToken, getConnectedToken } from "@/lib/setup/connect";

export const dynamic = "force-dynamic";

// POST /api/setup/database { token?, action, name? } — with a Supabase access
// token: either the one "Connect with Supabase" left in a sealed cookie (see
// src/lib/setup/connect.ts, deleted once the "auth" step succeeds), or one the
// owner pasted (sent with each call, used only for that request, never stored).
// A pasted token wins. The page drives it one step at a time so it can show
// progress:
//
//  action "plan"  → checks the token, returns the migrations still to apply;
//  action "apply" → applies ONE migration (`name`) and records it in the
//                   project's migration history;
//  action "auth"  → points Supabase Auth's Site URL + redirect allow-list at
//                   this site, so confirmation / reset emails link here.
//
// Supabase versions each applied migration with a seconds-resolution
// timestamp, so two applies in the same second clash. The page waits
// MIGRATION_SPACING_MS between "apply" calls, and "apply" retries once on that
// exact clash.
export async function POST(req: NextRequest) {
  const status = await getSetupStatus();
  if (status.kind === "locked") return jsonError("Not found.", 404);
  if (status.kind !== "open")
    return jsonError("Setup can't continue yet. Reload the page for details.", 409);
  if (!(await isUnlocked()))
    return jsonError("Your setup session expired. Reload and enter the setup password again.", 401);

  const body = (await req.json().catch(() => null)) as {
    token?: unknown;
    action?: unknown;
    name?: unknown;
  } | null;
  const pasted = typeof body?.token === "string" ? body.token.trim() : "";
  const token = pasted || (await getConnectedToken()) || "";
  if (!token)
    return jsonError(
      "Connect with Supabase first (or paste an access token). If you already connected, the connection may have expired: connect again.",
      400,
    );
  const hint = pasted ? PERMISSIONS_HINT : CONNECT_HINT;

  const ref = projectRefFromUrl(getSupabaseUrl());
  if (!ref)
    return jsonError(
      "SUPABASE_URL must look like https://<project-ref>.supabase.co for automatic setup.",
      409,
    );

  switch (body?.action) {
    case "plan":
      return plan(token, ref, hint, !pasted);
    case "apply":
      return apply(token, ref, typeof body?.name === "string" ? body.name : "", hint);
    case "auth": {
      const res = await configureAuth(token, ref, req.nextUrl.origin, hint);
      // Done with Supabase: forget the connected token right away.
      if (res.ok && !pasted) await clearConnectedToken();
      return res;
    }
    default:
      return jsonError("Unknown action.", 400);
  }
}

async function plan(token: string, ref: string, hint: string, connected: boolean) {
  try {
    await getProject(token, ref);
  } catch (e) {
    if (e instanceof ManagementApiError && (e.status === 401 || e.status === 403))
      return jsonError(
        connected
          ? `Supabase didn't accept the connection. ${hint}`
          : `Supabase didn't accept that access token. ${hint}`,
        400,
      );
    if (e instanceof ManagementApiError && e.status === 404)
      return jsonError(
        connected
          ? `You're connected, but not to the organization that owns this blog's Supabase project (${ref}). Click Connect with Supabase again and pick that organization.`
          : "That access token can't see this blog's Supabase project. Make sure you're signed in to the account that owns it.",
        400,
      );
    return managementFailure(e, "checking access to your Supabase project", hint);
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
    return NextResponse.json({
      ok: true,
      all: MIGRATIONS.map((m) => m.name),
      pending: pendingMigrations(MIGRATIONS, done).map((m) => m.name),
      spacingMs: MIGRATION_SPACING_MS,
    });
  } catch (e) {
    return managementFailure(e, "reading the migration history", hint);
  }
}

async function apply(token: string, ref: string, name: string, hint: string) {
  const m = MIGRATIONS.find((x) => x.name === name);
  if (!m) return jsonError("Unknown migration.", 400);
  try {
    // Idempotent: a retried click (or a double submit) never re-runs one.
    if ((await listAppliedMigrations(token, ref)).includes(m.name))
      return NextResponse.json({ ok: true, alreadyApplied: true });
    try {
      await applyMigration(token, ref, m.name, m.sql);
    } catch (e) {
      if (!(e instanceof ManagementApiError && isMigrationVersionClash(e.message))) throw e;
      await sleep(MIGRATION_SPACING_MS);
      await applyMigration(token, ref, m.name, m.sql);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return managementFailure(e, `running migration ${m.name}`, hint);
  }
}

async function configureAuth(token: string, ref: string, siteUrl: string, hint: string) {
  try {
    // Make the new tables visible to the API right away.
    await runQuery(token, ref, "notify pgrst, 'reload schema'").catch(() => {});
    const auth = await getAuthConfig(token, ref);
    await updateAuthConfig(token, ref, {
      site_url: siteUrl,
      uri_allow_list: mergeAllowList(auth.uri_allow_list, `${siteUrl}/**`),
    });
    return NextResponse.json({ ok: true, siteUrl });
  } catch (e) {
    return managementFailure(e, "updating the sign-in settings", hint);
  }
}

function sleep(ms: number) {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
}

// The scoped-token permissions /setup needs (also listed in SetupWizard).
const PERMISSIONS_HINT =
  "The token needs Read and write on: Project settings, Database, Migrations, and Auth config. Create a new token with those and try again.";
const CONNECT_HINT =
  "Click Connect with Supabase again and approve access, or paste an access token instead.";

function managementFailure(e: unknown, step: string, hint: string) {
  console.error(`[setup] failed while ${step}:`, e);
  if (e instanceof ManagementApiError && (e.status === 401 || e.status === 403)) {
    return NextResponse.json(
      { error: `Supabase refused that while ${step}. ${hint}` },
      { status: 400 },
    );
  }
  const detail = e instanceof Error ? e.message : String(e);
  return NextResponse.json(
    { error: `Something went wrong while ${step}: ${detail}` },
    { status: 502 },
  );
}

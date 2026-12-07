// Minimal Supabase Management API client for the /setup wizard.
// Docs: https://supabase.com/docs/reference/api
//
// The access token passed in here is the most powerful credential in the whole
// setup flow (it can manage the owner's Supabase account). It's only ever held
// in memory for the duration of one /api/setup/database request: never stored,
// logged, or returned.

const API = "https://api.supabase.com/v1";

export class ManagementApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(
  token: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    // Surface the API's own message (e.g. a SQL error) — the only person who
    // can reach this is the site owner mid-setup, and they need it to fix things.
    let detail = text;
    try {
      const j = JSON.parse(text) as { message?: string; error?: string };
      detail = j.message ?? j.error ?? text;
    } catch {
      /* not JSON */
    }
    throw new ManagementApiError(detail.slice(0, 2000) || res.statusText, res.status);
  }
  return (text ? JSON.parse(text) : null) as T;
}

/** Confirms the token can see this project (throws ManagementApiError if not). */
export async function getProject(token: string, ref: string) {
  return call<{ id: string; name: string }>(token, "GET", `/projects/${ref}`);
}

/** Names of migrations recorded in supabase_migrations.schema_migrations. */
export async function listAppliedMigrations(token: string, ref: string): Promise<string[]> {
  const rows = await call<Array<{ version: string; name?: string | null }> | null>(
    token,
    "GET",
    `/projects/${ref}/database/migrations`,
  );
  return (rows ?? []).map((r) => r.name ?? "").filter(Boolean);
}

/** Applies one migration and records it in the project's migration history. */
export async function applyMigration(token: string, ref: string, name: string, sql: string) {
  await call(token, "POST", `/projects/${ref}/database/migrations`, { name, query: sql });
}

/** Runs a SQL query; returns the result rows. */
export async function runQuery<Row = Record<string, unknown>>(
  token: string,
  ref: string,
  query: string,
): Promise<Row[]> {
  return (await call<Row[] | null>(token, "POST", `/projects/${ref}/database/query`, { query })) ?? [];
}

export type AuthConfig = { site_url?: string | null; uri_allow_list?: string | null };

export async function getAuthConfig(token: string, ref: string): Promise<AuthConfig> {
  return call<AuthConfig>(token, "GET", `/projects/${ref}/config/auth`);
}

export async function updateAuthConfig(token: string, ref: string, patch: AuthConfig) {
  await call(token, "PATCH", `/projects/${ref}/config/auth`, patch);
}

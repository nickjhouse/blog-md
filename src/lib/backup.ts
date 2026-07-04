import { createAdminClient } from "@/lib/supabase/admin";

// Minimal structural type for the bits of the R2 bucket binding we use, so this
// file doesn't hard-depend on @cloudflare/workers-types being present.
export interface R2Like {
  put(key: string, value: string): Promise<unknown>;
  list(opts?: {
    prefix?: string;
    cursor?: string;
  }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
  delete(keys: string | string[]): Promise<void>;
}

// Tables included in the backup. Order roughly parent→child for readability;
// transient/derived tables (newsletter_confirmations) are intentionally omitted.
const BACKUP_TABLES = [
  "profiles",
  "categories",
  "series",
  "posts",
  "tags",
  "post_tags",
  "comments",
  "reactions",
  "bookmarks",
  "media",
  "pages",
  "post_revisions",
  "contact_messages",
  "site_settings",
] as const;

// Deterministic pagination order for each table: its primary-key column(s).
// Without an explicit ORDER BY, Postgres gives no stable ordering across the
// paged requests below, so tables >PAGE rows could silently duplicate or drop
// rows between pages. Tables without a surrogate `id` list their natural or
// composite PK; everything else defaults to ["id"].
const ORDER_KEYS: Partial<Record<(typeof BACKUP_TABLES)[number], string[]>> = {
  post_tags: ["post_id", "tag_id"],
  reactions: ["post_id", "user_id"],
  bookmarks: ["user_id", "post_id"],
  media: ["path"],
};

const PAGE = 1000; // Supabase caps a select at 1000 rows — page through.
const KEEP_RUNS = 14; // retain the last N backup runs; older ones are pruned.

export type BackupResult = {
  ok: boolean;
  key?: string;
  tables?: Record<string, number>;
  error?: string;
};

// Dump every backup table to JSONL objects under backups/<timestamp>/, write a
// manifest, then prune old runs. Returns counts per table. Pure data export — no
// auth here; the caller authorizes.
export async function runBackup(bucket: R2Like): Promise<BackupResult> {
  const admin = createAdminClient();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-"); // sortable, key-safe
  const prefix = `backups/${stamp}`;
  const counts: Record<string, number> = {};

  for (const table of BACKUP_TABLES) {
    const lines: string[] = [];
    const orderKeys = ORDER_KEYS[table] ?? ["id"];
    let from = 0;
    for (;;) {
      let query = admin.from(table).select("*");
      for (const col of orderKeys) query = query.order(col, { ascending: true });
      const { data, error } = await query.range(from, from + PAGE - 1);
      if (error) return { ok: false, error: `${table}: ${error.message}` };
      const rows = (data ?? []) as unknown[];
      for (const row of rows) lines.push(JSON.stringify(row));
      if (rows.length < PAGE) break;
      from += PAGE;
    }
    counts[table] = lines.length;
    await bucket.put(`${prefix}/${table}.jsonl`, lines.join("\n"));
  }

  // ---- Supplementary exports (best-effort) ----
  // The DB tables above aren't the whole restore story: the real subscriber
  // list lives in Resend, and profiles reference auth.users (a schema PostgREST
  // can't select from). A failure here records a manifest warning instead of
  // failing the DB backup. Still NOT covered: Storage buckets (post images,
  // avatars, brand) — copying every object nightly would blow the Workers
  // subrequest budget; restore those from the buckets themselves.
  const warnings: string[] = [];

  try {
    const contacts = await exportResendContacts();
    if (contacts !== null) {
      counts["resend_contacts"] = contacts.length;
      await bucket.put(`${prefix}/resend_contacts.jsonl`, contacts.join("\n"));
    }
  } catch (e) {
    warnings.push(`resend_contacts: ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    const users = await exportAuthUsers(admin);
    counts["auth_users"] = users.length;
    await bucket.put(`${prefix}/auth_users.jsonl`, users.join("\n"));
  } catch (e) {
    warnings.push(`auth_users: ${e instanceof Error ? e.message : String(e)}`);
  }

  await bucket.put(
    `${prefix}/manifest.json`,
    JSON.stringify(
      {
        created_at: new Date().toISOString(),
        tables: counts,
        ...(warnings.length ? { warnings } : {}),
      },
      null,
      2,
    ),
  );

  await pruneOldRuns(bucket, KEEP_RUNS);
  return { ok: true, key: prefix, tables: counts };
}

// Resend audience as JSONL. null = not configured (no key) — skip silently.
// Paged via has_more/after; page cap bounds the Workers subrequest budget
// (10 x 100 = 1,000 contacts, the Resend free-tier audience limit). Throws on
// HTTP errors / cap overflow so the caller records a manifest warning.
async function exportResendContacts(): Promise<string[] | null> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;

  const MAX_PAGES = 10;
  const lines: string[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL("https://api.resend.com/contacts");
    url.searchParams.set("limit", "100");
    if (after) url.searchParams.set("after", after);
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Resend list ${res.status}`);
    const body = (await res.json()) as {
      data?: Record<string, unknown>[];
      has_more?: boolean;
    };
    const rows = body.data ?? [];
    for (const row of rows) lines.push(JSON.stringify(row));
    if (!body.has_more || rows.length === 0) return lines;
    after = String(rows[rows.length - 1].id ?? "");
    if (!after) return lines;
  }
  throw new Error("page cap hit — export incomplete");
}

// auth.users via the GoTrue admin API (PostgREST can't select the auth
// schema). Restores accounts' existence/metadata; sessions and identities
// re-establish on next login.
async function exportAuthUsers(
  admin: ReturnType<typeof createAdminClient>,
): Promise<string[]> {
  const PER_PAGE = 1000;
  const MAX_PAGES = 10;
  const lines: string[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: PER_PAGE,
    });
    if (error) throw error;
    const users = data?.users ?? [];
    for (const u of users) lines.push(JSON.stringify(u));
    if (users.length < PER_PAGE) return lines;
  }
  throw new Error("page cap hit — export incomplete");
}

// Keep only the newest `keep` run prefixes; delete objects from older runs.
async function pruneOldRuns(bucket: R2Like, keep: number): Promise<void> {
  const allKeys: string[] = [];
  const runs = new Set<string>();
  let cursor: string | undefined;
  do {
    const res = await bucket.list({ prefix: "backups/", cursor });
    for (const o of res.objects) {
      allKeys.push(o.key);
      const m = o.key.match(/^backups\/([^/]+)\//);
      if (m) runs.add(m[1]);
    }
    cursor = res.truncated ? res.cursor : undefined;
  } while (cursor);

  // Timestamps are fixed-width + lexically sortable → newest last; drop all but
  // the most recent `keep`.
  const stale = [...runs].sort().slice(0, Math.max(0, runs.size - keep));
  if (stale.length === 0) return;
  const staleSet = new Set(stale);
  const toDelete = allKeys.filter((k) => {
    const m = k.match(/^backups\/([^/]+)\//);
    return m ? staleSet.has(m[1]) : false;
  });
  // R2 delete accepts up to 1000 keys per call; chunk to be safe.
  for (let i = 0; i < toDelete.length; i += 1000) {
    await bucket.delete(toDelete.slice(i, i + 1000));
  }
}

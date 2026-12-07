import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { clientConfig } from "./env";

// ADMIN client using the SECRET key (sb_secret_...). Bypasses Row Level
// Security entirely.
//
// ⚠️  Use ONLY inside server route handlers (/api/admin/*, /api/comment),
//     and ONLY after verifying the caller is authorized. NEVER import this from
//     a Client Component or anything that ships to the browser.
export function createAdminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("SUPABASE_SECRET_KEY is not set");
  }

  const c = clientConfig(secretKey);
  return createSupabaseClient<Database>(c.url, c.key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: c.fetch ? { fetch: c.fetch } : undefined,
  });
}

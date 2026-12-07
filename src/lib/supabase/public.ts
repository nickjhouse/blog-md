import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { clientConfig, getSupabasePublishableKey } from "./env";

// Cookieless public client (publishable key, no session) for public,
// non-personalized reads like the sitemap and OG-image routes. Uses supabase-js
// directly so the Database generic is applied (the @supabase/ssr clients don't
// forward it). RLS still restricts to published/visible rows.
export function createPublicClient() {
  const c = clientConfig(getSupabasePublishableKey());
  return createSupabaseClient<Database>(c.url, c.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: c.fetch ? { fetch: c.fetch } : undefined,
  });
}

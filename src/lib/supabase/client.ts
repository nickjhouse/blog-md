"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./types";
import { clientConfig, getSupabasePublishableKey } from "./env";

// Browser-side Supabase client. Uses the PUBLISHABLE key (sb_publishable_...) —
// safe to ship to the browser. All access is constrained by Row Level Security.
export function createClient() {
  const c = clientConfig(getSupabasePublishableKey());
  return createBrowserClient<Database>(c.url, c.key, {
    global: c.fetch ? { fetch: c.fetch } : undefined,
  });
}

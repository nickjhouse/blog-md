import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";

// Serves the PUBLIC Supabase config (project URL + publishable key) to the
// browser at request time, for installs whose build didn't have the
// NEXT_PUBLIC_* values (e.g. the Deploy to Cloudflare button sets them as
// Worker runtime secrets). The root layout loads this as a blocking <script>
// only when the build didn't inline them — see src/lib/supabase/env.ts.
// Never add anything secret here: it's public by design.
export const dynamic = "force-dynamic";

export function GET() {
  const config = {
    url: getSupabaseUrl(),
    publishableKey: getSupabasePublishableKey(),
  };
  // JSON.stringify output is a valid JS literal; escape "<" so the payload can
  // never close a script context.
  const body = `window.__BLOG_MD_CONFIG__=${JSON.stringify(config).replace(/</g, "\\u003c")};`;
  return new Response(body, {
    headers: {
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}

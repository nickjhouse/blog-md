// Copy this file to src/lib/site.config.local.ts (gitignored) to override the
// defaults in site.config.ts without editing a tracked file. Only set what you
// want to change; anything left out keeps the site.config.ts default.
//
// Note: if Cloudflare builds your site from GitHub (Workers Builds / the
// Deploy button), a gitignored file isn't in that build. In that case set
// these in Admin → Settings → Identity instead — they're stored in the
// database and work with any deploy method.
import type { SiteConfigOverrides } from "@/lib/site.config";

const overrides: SiteConfigOverrides = {
  name: "My Blog",
  description: "A personal blog about… things.",
  contactEmail: "contact@example.com",
  // locale: "en",
};

export default overrides;

// Fallback for the "@site-config-local" import in site.config.ts, used when no
// src/lib/site.config.local.ts exists. Leave this empty — put your overrides
// in site.config.local.ts (see site.config.local.example.ts).
import type { SiteConfigOverrides } from "@/lib/site.config";

const overrides: SiteConfigOverrides = {};
export default overrides;

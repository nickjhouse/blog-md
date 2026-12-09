#!/usr/bin/env node
// Post-deploy cache heal — runs automatically after `npm run deploy` (npm
// "postdeploy" lifecycle hook). POSTs to /api/cron/revalidate, which
// invalidates the layout so pages prerendered at build with DEFAULT settings
// (no DB secret exists at build time) re-render with the live theme/identity.
// See src/app/api/cron/revalidate/route.ts for the full story.
//
// Config: NEXT_PUBLIC_SITE_URL + CRON_SECRET, from the environment or
// .env.local (environment wins). Never fails the deploy: missing config or an
// unreachable endpoint logs a warning and exits 0 — the site still self-heals
// via ISR within ~30 minutes per page.

import { readFileSync } from "node:fs";

function loadDotEnvLocal() {
  let text;
  try {
    text = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
  } catch {
    return;
  }
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const [, key, raw] = m;
    if (process.env[key] !== undefined) continue; // env wins
    process.env[key] = raw.replace(/^["']|["']$/g, "");
  }
}

loadDotEnvLocal();

const site = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
const secret = process.env.CRON_SECRET;

if (!site || !secret) {
  console.warn(
    "[post-deploy] Skipping cache revalidation: NEXT_PUBLIC_SITE_URL and/or " +
      "CRON_SECRET not set (env or .env.local). Prerendered pages will show " +
      "default theme/identity until ISR revalidates (~30 min per page) or an " +
      "admin saves settings.",
  );
  process.exit(0);
}

const url = new URL("/api/cron/revalidate", site).toString();
const ATTEMPTS = 3;
const DELAY_MS = 4000; // the new Worker version can take a moment to go live

for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (res.ok) {
      console.log("[post-deploy] Cache revalidated — live theme/identity restored.");
      process.exit(0);
    }
    console.warn(`[post-deploy] Attempt ${attempt}/${ATTEMPTS}: HTTP ${res.status}`);
  } catch (err) {
    console.warn(
      `[post-deploy] Attempt ${attempt}/${ATTEMPTS} failed: ${err?.message ?? err}`,
    );
  }
  if (attempt < ATTEMPTS) await new Promise((r) => setTimeout(r, DELAY_MS));
}

console.warn(
  "[post-deploy] Could not revalidate. Not fatal — pages self-heal via ISR, " +
    "or save any admin setting to heal immediately.",
);
process.exit(0);

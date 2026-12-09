import { readFileSync } from "node:fs";
// Content-Security-Policy + security headers for SSR/Worker responses.
// IMPORTANT: on Cloudflare Workers, public/_headers only applies to STATIC
// assets, not Worker-rendered pages — so page-level security headers must be set
// here (Next applies these to all routes it serves). 'unsafe-inline' is required
// for scripts/styles because Next injects inline bootstrap scripts + we render an
// inline theme <style>; a static header file can't issue per-request nonces.
//
// On 'unsafe-inline' (script-src): this is an ACCEPTED, not an oversight.
// Removing it needs per-request nonces, which are incompatible with the
// static/ISR pages (a nonce baked into cached HTML is reused constant =
// no security gain), and Next's per-page streaming inline scripts can't
// be hashed either. The real XSS vectors are already closed upstream
// (rehype-sanitize on user HTML, the SVG-upload validator) and the directives
// below stay strict, so this is a missing defense-in-depth layer, not an open
// hole.
// `next dev` (webpack HMR + eval source maps) runs modules via eval(), which
// needs 'unsafe-eval'. Production builds do NOT use eval, so we keep prod strict
// and only relax this in development.
const isDev = process.env.NODE_ENV !== "production";

const CSP = [
  "default-src 'self'",
  // blob: is needed for the image cropper's object-URL preview (avatar/cover/OG).
  "img-src 'self' data: blob: https:",
  "style-src 'self' 'unsafe-inline'",
  // challenges.cloudflare.com = Cloudflare Turnstile (script + iframe + verify).
  // *.sentry-cdn.com = Sentry browser Loader Script (lazy-loads the SDK bundle).
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://static.cloudflareinsights.com https://challenges.cloudflare.com https://js.sentry-cdn.com https://browser.sentry-cdn.com`,
  // *.sentry.io = Sentry event ingestion endpoint.
  "connect-src 'self' https://*.supabase.co https://cloudflareinsights.com https://challenges.cloudflare.com https://*.sentry.io",
  "frame-src https://challenges.cloudflare.com",
  "font-src 'self' data:",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  // Forms may only submit back to your own origin — blocks form-based data
  // exfiltration if markup were ever injected. Verified safe: every form is
  // same-origin or JS fetch; OAuth/reset/signup use same-origin redirects, not
  // cross-origin form posts.
  "form-action 'self'",
  // Upgrade any stray http subresource to https. Prod only — it would try to
  // upgrade the http://localhost dev server and break local development.
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
];

// Uploaded media (/media/…, src/app/media/[...path]/route.ts) gets a much
// tighter policy. Post images are stored exactly as uploaded, and an SVG can
// carry script. Shown in a post through <img>, an SVG can't run anything, but
// opening its URL directly would load it as a document on this site's origin.
// This policy (with `sandbox`) keeps such a file inert: no scripts, no
// requests, no access to the site's cookies or storage. It doesn't affect how
// images display in posts. The route sets the same header itself (keep the
// two in sync), so cached responses carry it too.
const MEDIA_CSP =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; sandbox";

// The blog-md version this site was built from, for Admin → Updates. Written
// by scripts/update-from-blog-md.sh with each update; absent in blog-md itself
// and on copies that don't have automatic updates yet.
function blogMdVersion() {
  try {
    const v = readFileSync(new URL("./.github/blog-md-version", import.meta.url), "utf8").trim();
    return /^[0-9a-f]{40}$/.test(v) ? v : "";
  } catch {
    return "";
  }
}

// Kept on process.env so every time Next re-reads this config during one build
// (it can load it in more than one process) the same id comes back.
const BUILD_ID = (process.env.BLOG_MD_BUILD_ID ||= `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    BLOG_MD_VERSION: blogMdVersion(),
    // Unique per build. The post-deploy heal (src/app/api/cron/heal-deploy)
    // uses it to tell a fresh deploy from one it has already healed.
    BLOG_MD_BUILD_ID: BUILD_ID,
  },
  images: {
    // Allow images served from Supabase Storage. Replace <project-ref> via env at runtime if needed.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Listed after the site-wide entry, so this CSP replaces that one here.
      {
        source: "/media/:path*",
        headers: [{ key: "Content-Security-Policy", value: MEDIA_CSP }],
      },
    ];
  },
  // The site feed lives at /feed.xml, but people and feed readers often guess
  // /rss.xml, /rss or /feed. Send those to the real feed instead of a slow
  // uncached 404. (These paths are also in RESERVED_SLUGS in src/lib/pages.ts.)
  async redirects() {
    return ["/rss.xml", "/rss", "/feed"].map((source) => ({
      source,
      destination: "/feed.xml",
      permanent: true,
    }));
  },
};

export default nextConfig;

// Integrate the OpenNext Cloudflare adapter with `next dev` so Cloudflare
// bindings work during local development.
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();

import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// No DB reads, so build it once at deploy time instead of booting the Worker's
// Next pipeline on every crawler hit (it was served with no-store before).
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/account", "/api", "/login", "/signup", "/reset"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

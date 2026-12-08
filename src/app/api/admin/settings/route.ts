import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, parseJson } from "@/lib/route-guards";
import { getSettings, updateSettings, type SiteSettings } from "@/lib/settings";
import { revalidateLayout } from "@/lib/revalidate";
import { createAdminClient } from "@/lib/supabase/admin";
import { nowISO } from "@/lib/published";
import { serverError } from "@/lib/api-error";

// Update site settings (approval toggle, notify toggle) — admin only.
export async function PUT(req: NextRequest) {
  const gate = await requireAdmin();
  if (gate instanceof NextResponse) return gate;

  const o = await parseJson(req);
  const patch: Partial<SiteSettings> = {};
  if (typeof o.require_comment_approval === "boolean") {
    patch.require_comment_approval = o.require_comment_approval;
  }
  if (typeof o.notify_on_comment === "boolean") {
    patch.notify_on_comment = o.notify_on_comment;
  }
  if (typeof o.rate_limit_seconds === "number") {
    patch.rate_limit_seconds = Math.max(0, Math.min(3600, Math.round(o.rate_limit_seconds)));
  }
  if (typeof o.max_links_per_comment === "number") {
    patch.max_links_per_comment = Math.max(0, Math.min(50, Math.round(o.max_links_per_comment)));
  }
  if (typeof o.auto_newsletter_on_publish === "boolean") {
    patch.auto_newsletter_on_publish = o.auto_newsletter_on_publish;
  }
  if (typeof o.auto_newsletter_include_authors === "boolean") {
    patch.auto_newsletter_include_authors = o.auto_newsletter_include_authors;
  }
  if (typeof o.bulk_publish_sends_newsletter === "boolean") {
    patch.bulk_publish_sends_newsletter = o.bulk_publish_sends_newsletter;
  }
  if (
    o.newsletter_prompt_trigger === "off" ||
    o.newsletter_prompt_trigger === "scroll" ||
    o.newsletter_prompt_trigger === "time" ||
    o.newsletter_prompt_trigger === "exit"
  ) {
    patch.newsletter_prompt_trigger = o.newsletter_prompt_trigger;
  }
  if (typeof o.newsletter_prompt_scroll_pct === "number") {
    patch.newsletter_prompt_scroll_pct = Math.max(
      1,
      Math.min(100, Math.round(o.newsletter_prompt_scroll_pct)),
    );
  }
  if (typeof o.newsletter_prompt_delay_seconds === "number") {
    patch.newsletter_prompt_delay_seconds = Math.max(
      0,
      Math.min(3600, Math.round(o.newsletter_prompt_delay_seconds)),
    );
  }
  if (typeof o.newsletter_prompt_redisplay_days === "number") {
    patch.newsletter_prompt_redisplay_days = Math.max(
      0,
      Math.min(365, Math.round(o.newsletter_prompt_redisplay_days)),
    );
  }
  if (typeof o.contact_enabled === "boolean") {
    patch.contact_enabled = o.contact_enabled;
  }

  // Belt-and-suspenders for the auto-newsletter toggle: when it flips on, mark
  // every already-live post as newsletter-handled so the catch-up cron can never
  // broadcast historical posts (see migration 0003 + the cron's recency window).
  // Runs BEFORE the settings write — if the backfill fails, the toggle stays off
  // rather than enabling with unhandled history. Idempotent, and deliberately
  // leaves scheduled (future-dated) posts untouched so their newsletter still
  // fires when they go live.
  if (patch.auto_newsletter_on_publish === true) {
    const current = await getSettings();
    if (!current.auto_newsletter_on_publish) {
      const now = nowISO();
      const { error } = await createAdminClient()
        .from("posts")
        .update({ newsletter_sent_at: now })
        .eq("status", "published")
        .lte("published_at", now)
        .is("newsletter_sent_at", null);
      if (error) return serverError(error);
    }
  }

  // Google sign-in toggle (migration 0010). Written on its own, not through
  // SiteSettings, so sites that haven't run 0010 yet keep every other setting
  // working; for them this write fails and says so.
  if (typeof o.google_signin_enabled === "boolean") {
    const { error } = await createAdminClient()
      .from("site_settings")
      .update({ google_signin_enabled: o.google_signin_enabled })
      .eq("id", true);
    if (error) return serverError(error);
  }

  await updateSettings(patch);
  // contact toggle + newsletter-prompt config are baked into cached pages.
  revalidateLayout();
  return NextResponse.json({ ok: true });
}

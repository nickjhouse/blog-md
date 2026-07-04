-- Backfill newsletter_sent_at on posts that are already live.
--
-- Why: the catch-up cron (/api/cron/newsletter) selects published posts where
-- newsletter_sent_at IS NULL. Posts published before the auto-newsletter
-- feature existed (or while the toggle was off) all match, so enabling
-- auto_newsletter_on_publish would broadcast up to 50 historical posts to the
-- entire audience. Marking them as handled closes that window permanently.
--
-- Uses published_at as the marker value (honest audit trail: "handled as of
-- publish"). Scheduled posts (status='published' with a FUTURE published_at)
-- are deliberately NOT touched — their newsletter should still fire when they
-- go live.
UPDATE "public"."posts"
SET "newsletter_sent_at" = "published_at"
WHERE "status" = 'published'
  AND "published_at" IS NOT NULL
  AND "published_at" <= now()
  AND "newsletter_sent_at" IS NULL;

# Blog.md

A self-hosted blog / CMS built to run on free tiers. Write posts in Markdown
with image uploads, organize them by category, tag, and series, and let readers
sign in to comment — with moderation, a newsletter, and a full theming system
baked in.

The defaults here are generic, so you can fork, rebrand, and deploy your own.

## Features

- **Authoring** — Markdown editor with live preview, image uploads, cover images, drafts, and scheduled publishing
- **Images** — captions and photo credits, light/dark image pairs, galleries, and tap-to-expand with zoom (see below)
- **Taxonomy** — categories, tags, and multi-post series
- **Comments** — Google / email sign-in, replies, reactions, bookmarks
- **Moderation** — approval queue, comment reports, user blocking, banned-term filters
- **Media Library** — multi-upload, drag-and-drop, bulk delete, usage tracking
- **Newsletter** — double opt-in signups (Resend), optional auto-send on publish
- **Theming** — in-admin color editor (light/dark) with export / import and save-as-default
- **SEO** — sitemap, RSS, JSON-LD, OpenGraph, and on-domain brand / OG images
- **Ops** — scheduled DB backups to R2, error alerting, optional Cloudflare Web Analytics


### Images in posts

Use **Insert image** or **Insert gallery** above the editor, or write the Markdown by hand:

```md
![Alt text](photo.jpg "The harbour at dawn | Photo: Jane Doe")

:::gallery
![First](a.jpg "Caption one")
![Second](b.jpg "| Image: NASA")
:::
```

- The quoted title is the **caption**; anything after `|` is the **credit**, shown smaller and muted.
- `:::gallery` … `:::` shows the images as a swipe strip: one row that readers swipe through, with a counter and arrows, with the next photo peeking in. Two images sit side by side. Tapping any photo opens it full screen. Outside this site the fences are plain text and the images still show.
- Add `#dark=other-file.svg` after an image URL for a version shown in dark mode.
- The **table** button in the toolbar inserts a starter table; select rows copied from a spreadsheet (tab- or comma-separated) first to turn them into a table.
- Readers can tap any post image to open it full screen and pinch, scroll or double-tap to zoom (useful for charts). Images you wrap in your own link keep going to that link.
- Captions, galleries and tap-to-expand apply to a post when it's next saved; older posts still get tap-to-expand on their images straight away.

## Tech stack

- **Next.js** (App Router) + **TypeScript** + **Tailwind CSS**
- **Supabase** — Postgres, Auth (Google + email/password), and Storage
- **Cloudflare Workers** — hosting via OpenNext (`@opennextjs/cloudflare`), with **R2** (ISR cache + backups) and **D1** (revalidation tag cache)
- Optional: **Resend** (email), **Turnstile** (bot protection), **Sentry** (errors)

Security rests on Postgres **Row Level Security**: only admins publish, only
signed-in non-blocked users comment, and the Supabase **secret key**
(`sb_secret_…`) never reaches the browser — it's used only in server-side routes.

## Prerequisites

- Node.js 20+
- A [Supabase](https://supabase.com) project (free tier works)
- A [Cloudflare](https://cloudflare.com) account for deployment (free tier works; not needed for local dev)

## One-click install (Deploy to Cloudflare)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/nickjhouse/blog-md)

The fastest way to get your own blog. You need a free
[Supabase](https://supabase.com) account and a free
[Cloudflare](https://cloudflare.com) account. Your blog runs on **your own**
Supabase project and Cloudflare account; nothing is shared with anyone else's.

1. **Create a Supabase project** (free tier is fine). From **Project Settings**,
   keep three values handy: the **Project URL** (Data API), the **publishable
   key** and the **secret key** (API Keys).
2. **Click the Deploy to Cloudflare button** above. Cloudflare copies this repo
   into your GitHub account, creates the storage the blog needs (two R2 buckets
   and a D1 database), and asks for four secrets: the three Supabase values,
   plus a `SETUP_PASSWORD` you make up. The form comes pre-filled with
   placeholders: **replace all four**. `/setup` won't start while any is still
   a placeholder, or while `SETUP_PASSWORD` is under 12 characters.
3. **Using your own domain? Connect it now**, before setup (optional, but
   easiest at this point). Setup points Supabase's sign-in emails at whatever
   address you run it on, so run it on the address you'll keep. Follow steps 1
   and 2 of [Custom domain](#custom-domain) below, then use your domain in the
   next step. `/setup` also shows these instructions while you're still on the
   `*.workers.dev` address.
4. When the deploy finishes, **open `https://<your-site>/setup`**, enter your
   setup password, and follow the three steps:
   1. It checks your Supabase keys.
   2. It builds the database. Click **Connect with Supabase**, sign in, and
      approve access for the organization that owns this blog's project. The
      access lasts under an hour and is never saved. This also points
      Supabase's sign-in emails at your site.

      Prefer not to connect? Paste a Supabase
      [access token](https://supabase.com/dashboard/account/tokens) instead:
      resource access **Project** (just this blog's project), with **Read and
      write** on **Project settings**, **Database**, **Migrations**, and
      **Auth config**, and *No access* for everything else. It's used once and
      never saved (delete it afterwards if you like).
   3. You create your admin account and name your blog.

   Then `/setup` locks itself for good (it's a 404 from then on) and you land in
   `/admin`, signed in.

Still manual, all optional: a [custom domain](#custom-domain), Google sign-in
(see **Supabase setup** step 4), email via Resend, Turnstile, Sentry, and
scheduled jobs.

## Custom domain

Your blog starts out at a free address like `my-blog.<you>.workers.dev`. To put
it on your own domain (say `blog.example.com`):

1. **Attach the domain to the Worker.** In the
   [Cloudflare dashboard](https://dash.cloudflare.com), open
   **Workers & Pages → your blog → Settings → Domains & Routes**, click
   **Add → Custom domain**, enter the domain, and save. Cloudflare creates the
   DNS record and HTTPS certificate for you; it can take a few minutes to go
   live. The domain must be in the same Cloudflare account. If it isn't yet,
   add it first (**Domains → Add a domain**, then switch your nameservers at
   your registrar as Cloudflare shows you), or buy one through Cloudflare.
2. **Tell the blog its address.** On the same **Settings** page, under
   **Variables and Secrets**, add `SITE_URL` = `https://blog.example.com` (no
   trailing slash). Choose type **Secret**: unlike plain-text variables,
   secrets survive future deploys. Without this, your RSS feed, sitemap,
   canonical links, share buttons and social-media preview cards keep pointing
   at the old address.

If you did this **before** running `/setup`, you're done: just run `/setup` on
the new domain. If you add the domain **after** setup, also do these:

3. **Supabase sign-in links.** In the Supabase dashboard, open
   **Authentication → URL Configuration**. Set **Site URL** to
   `https://blog.example.com`, and under **Redirect URLs** add
   `https://blog.example.com/**`. Otherwise confirmation and password-reset
   emails send people to the old address (or get rejected).
4. **Only if you set them up:** add the domain to your **Turnstile** widget's
   hostnames (Cloudflare → Turnstile → your widget → Settings), and, for
   Google sign-in, add it to **Authorized JavaScript origins** in your Google
   OAuth client. Git-connected builds that set `NEXT_PUBLIC_SITE_URL` as a
   build variable should change it there too.

The old `workers.dev` address keeps working after you add a domain. To turn it
off, go to **Settings → Domains & Routes** and disable `workers.dev`.

## Getting updates

A Deploy to Cloudflare copy is a separate repository, not a GitHub fork, so it
doesn't hear about blog-md's fixes on its own. It ships with a small workflow,
[`update-from-blog-md.yml`](./.github/workflows/update-from-blog-md.yml), that
does it for you:

- **Once a day** it checks blog-md for new commits and merges them into your
  `main` branch. Cloudflare redeploys your site as it does for any push. If that
  build fails, the current version stays live.
- **Your own changes are kept.** The names and IDs Cloudflare wrote into
  `wrangler.jsonc` always win, and so do your edits elsewhere unless blog-md
  changed the very same lines. In that case nothing is applied and an issue
  titled *blog-md update needs a hand* explains what to do.
- **Database changes** (a new file in `supabase/migrations/`) can't be run from
  GitHub. When the deployed code is newer than the database, `/admin` shows an
  **Update database** banner: click it, sign in to Supabase (the same
  **Connect with Supabase** as `/setup`; the access is used once and never
  saved), and the missing changes are applied. **Admin → Updates** shows the
  same, plus whether the site is on the latest blog-md. The site keeps working
  until you do; only the new feature waits. The update also opens a GitHub
  issue with the SQL, for anyone who'd rather paste it into the SQL Editor.
- **Update now:** in your repository, open **Actions → Update from blog-md →
  Run workflow**. The first time, GitHub may ask you to enable workflows on the
  Actions tab.

GitHub emails you about new issues, so you'll hear when something needs you.
The version your site is on is recorded in `.github/blog-md-version`.

Options, under **Settings → Secrets and variables → Actions**: set the variable
`BLOG_MD_UPDATES` to `pull-request` to review each update as a pull request
(also tick **Settings → Actions → General → Allow GitHub Actions to create and
approve pull requests**), or to `off` to stop updates. GitHub's built-in token
can't change workflow files, so when blog-md changes its own
`.github/workflows` files you get an issue with links to copy them by hand,
unless you add a `SYNC_TOKEN` secret (see the comments at the top of the
workflow file). On a public repository GitHub pauses scheduled workflows after
60 days without a commit; running the workflow by hand turns it back on.

**Deployed before this workflow existed?** Add it once: in your repository on
GitHub, choose **Add file → Create new file**, name it
`.github/workflows/update-from-blog-md.yml`, paste in
[the workflow](https://raw.githubusercontent.com/nickjhouse/blog-md/main/.github/workflows/update-from-blog-md.yml),
and commit. Then run it as above; the first update brings the rest.

## Quick start (local)

```bash
npm install
cp .env.example .env.local    # fill in your Supabase URL + keys
npm run dev                   # http://localhost:3000
```

On a fresh Supabase project, set `SETUP_PASSWORD` in `.env.local` and open
http://localhost:3000/setup to build the database and create your admin — or
follow the manual steps below.

The app boots before Supabase is fully configured — auth and data calls no-op
until the env vars are set.

## Supabase setup

> **Using `/setup`?** It does steps 3 and 5 below for you (and points the auth
> Site URL at your site). Follow this section only for a manual install, or to
> enable Google sign-in (step 4).

1. Create a project at [supabase.com](https://supabase.com).
2. **Project Settings → API**: copy the Project URL, the **publishable key**
   (`sb_publishable_…`), and the **secret key** (`sb_secret_…`) into `.env.local`.
   Set `ADMIN_EMAIL` to the address you'll sign in with.
3. **SQL Editor**: run the two baseline files in
   [`supabase/migrations/`](./supabase/migrations), **in order**:
   1. `0001_init.sql` — the full schema (tables, enums, RLS policies, the
      `public` + `private` helper functions, grants, indexes).
   2. `0002_baseline_supplement.sql` — the cross-schema pieces a schema dump
      can't carry: the `auth.users` signup trigger, the `ensure_rls` event
      trigger, the storage buckets + their policies, and the `site_settings`
      singleton row. **Both are required** — skip the supplement and signups,
      uploads, and saved settings will silently break.
4. **Authentication → Providers**: enable Email, and Google if you want it (add
   your Google OAuth credentials). Then turn on **Settings → Sign-in →
   Show "Continue with Google"** in `/admin`. The button is off by default and
   also stays hidden while Google isn't enabled in Supabase, so visitors never
   see a sign-in option that can't work.
5. **Create your admin account:** sign up at `/signup` using your `ADMIN_EMAIL`.
   This also creates your `profiles` row via the `on_auth_user_created` trigger
   (confirm the email first if Supabase email-confirmation is enabled). Then set
   the email in [`supabase/seed.sql`](./supabase/seed.sql) to that same address
   and run it to grant the account the `admin` role — after which `/admin` opens.

> **Note.** This baseline is a snapshot of the production schema, so RLS helper
> functions already live in a non-API-exposed `private` schema and the
> service-role-only tables already carry explicit deny-all policies — the
> security hardening is baked in, not applied incrementally. The original
> step-by-step migration history (53 incremental files) lives in the project's
> git history if you ever need to trace how a piece of the schema came to be.

> **Generated types.** `src/lib/supabase/types.ts` is committed and already
> matches this schema, so a fresh install needs nothing. You only regenerate it
> if you later **change** the schema (add a table/column/enum):
> `npx supabase gen types typescript --linked > src/lib/supabase/types.ts`, then
> commit the result. The build never runs this for you.

> **Adding a migration.** Put the new `NNNN_name.sql` file in
> `supabase/migrations/`, then run `npm run gen:migrations` and commit the
> regenerated `src/lib/setup/migrations.generated.ts` — that's the copy
> `/setup` and **Admin → Updates** apply (a Worker has no filesystem). Make it
> safe to run twice, and end it with
> `update public.site_settings set schema_version = greatest(schema_version, NNNN);`
> (its own number): that's how existing sites notice they're behind and show
> the **Update database** banner. `npm test` fails if you forget either step.

> **`ensure_rls` / RLS auto-enable.** The baseline installs an `ensure_rls` event
> trigger (its function `rls_auto_enable` lives in `private`) that auto-enables
> RLS on any newly created `public` table — a safety net so a new table is never
> left unprotected. If the Supabase advisor ever flags a **`public.rls_auto_enable`**
> (note: `public`, not `private`), that's a stray duplicate from a separate setup
> snippet, not from this baseline. The baseline's copy is in `private`; drop the
> public one — it's orphaned (the event trigger points at `private`):
> `drop function if exists public.rls_auto_enable();`

## Tests & CI

`npm test` runs the unit suite with Node's built-in test runner — zero test
dependencies. Tests execute the TypeScript sources directly via Node's native
type stripping (requires **Node >= 22.6**; a tiny `--import` hook in
`scripts/` resolves the `@/` path alias). The suite covers the pure logic most
prone to silent regressions: profanity allow-list spans, TOC entity decoding /
id de-duplication, export→import round-tripping, post-input validation and
mass-assignment whitelisting, media-URL parsing (including malformed
%-sequences), locale-aware date formatting, the open-redirect guard, the LCS
diff, and slugify.

GitHub Actions (`.github/workflows/ci.yml`) runs `tsc --noEmit`, `eslint`, and
the tests on every push/PR — so a broken push fails in CI rather than
surfacing for the first time in the Cloudflare build.

## Cloudflare deploy (OpenNext)

1. Create the resources (names are yours to choose — just match them in
   `wrangler.jsonc`):

   ```bash
   wrangler r2 bucket create my-blog-cache
   wrangler r2 bucket create my-blog-backups
   wrangler d1 create my-blog-tags        # copy the printed database_id
   ```

2. Edit the committed `wrangler.jsonc`: put in your resource names and the D1
   `database_id` (it ships with placeholder defaults for the Deploy button).

3. Provide the env vars in the Cloudflare dashboard (**Worker → Settings →
   Variables**). Keep `SUPABASE_SECRET_KEY` and anything `*_SECRET` as
   **encrypted secrets** (or `wrangler secret put …`); public `NEXT_PUBLIC_*`
   values go under **Build variables**.
4. Deploy:

   ```bash
   npm run deploy        # build + deploy (run `wrangler login` first)
   ```

   Pages are prerendered **at build time without DB access**, so a fresh
   deploy starts out holding an empty copy of the static pages (default
   title/theme, "No posts yet"). The Worker clears that copy by itself: before
   the first request of a new deploy it invalidates the cached pages
   (`/api/cron/heal-deploy`, called in-process from `worker.ts`, recorded once
   per build in the tag-cache D1 database). Nothing to configure. The
   `postdeploy` hook (`scripts/post-deploy-revalidate.mjs`) does the same over
   HTTP when `CRON_SECRET` is set, and is now only a belt-and-braces extra.

Size note: since September 2026 Cloudflare counts only the **uncompressed**
Worker size, capped at **64 MiB on every plan** (the old 3 MB-compressed free
plan cap is gone). blog-md builds to about **12.5 MiB** uncompressed (~2.8 MB
gzip), so there's plenty of headroom. Wrangler prints `Total Upload` on every
deploy; that's the number that counts. Startup time (global scope must run in
under 1 second) is the practical reason to still avoid very large dependencies.

Quota note: `next/image` optimization runs through the Workers **Images**
binding — the free plan includes **5,000 unique transformations per month**
(each image × each rendered width counts once; transformed variants are then
edge-cached). A media-heavy site or a cache flush can exhaust it, after which
transformations pass through unoptimized. Usage is visible under **Images →
Transformations** in the Cloudflare dashboard.

You can also connect the repo under **Workers & Pages → Connect to Git**, which
detects the OpenNext setup. Git-connected builds don't run npm's `postdeploy`
hook, and they don't need to: the Worker clears the build-time copy of the
static pages on its own on the first request after each deploy (see step 4).

## Scheduled jobs

**Newsletter sends for scheduled posts** and the **nightly DB backup** run on a
Cloudflare **Cron Trigger** that ships with the Worker — `wrangler.jsonc` →
`triggers.crons`, handled by `scheduled()` in `worker.ts`. Deploying (or the
Deploy to Cloudflare button) sets it up; there's nothing to configure and no
secret to create.

- One expression, `*/15 * * * *`, drives both jobs. The free plan allows **5
  cron triggers per account**, so each blog uses just one of them.
- Every 15 minutes: `/api/cron/newsletter` sends posts whose future
  `published_at` has just passed. It's a no-op unless **Admin → Settings →
  auto-newsletter** is on, and idempotent (a post is never sent twice).
- On the 03:00 UTC tick: `/api/cron/backup` writes JSONL snapshots of every
  table — plus the Resend audience (when `RESEND_API_KEY` is set) and
  `auth.users` — to `BACKUP_R2_BUCKET`. Storage buckets (post images, avatars,
  brand mark) are NOT included — restore those from the buckets themselves. A
  failed run surfaces through the error-alert email, and each run's
  `manifest.json` is written last (a missing manifest = incomplete run).
- Both calls happen in-process (the scheduled handler calls the app's own fetch
  handler with a random per-isolate token), so they never go over the network
  and don't need `CRON_SECRET`.
- Runs show under the Worker's **Settings → Trigger Events** (cron history) and
  in **Observability → Logs** as `[cron] …` lines. To test locally:
  `npx wrangler dev --test-scheduled`, then open
  `http://localhost:8787/__scheduled?cron=*/15+*+*+*+*`.
- To turn the jobs off, delete the `triggers` block (or remove the trigger in
  the dashboard).

**Upgrading from the pg_cron setup?** Older installs scheduled the newsletter
and backup with pg_cron (`auto-newsletter`, `db-backup`). Migration `0011`
removes those two jobs, since the Cron Trigger now runs them, so applying
pending migrations is all an upgrade needs.

`CRON_SECRET` is still used by the post-deploy revalidate script (see the
deploy steps above), so keep it if you set it.

### Data retention (pg_cron)

Data retention runs entirely inside Postgres — no Worker route, no pg_net, no
secret, and no setup step. `private.prune_data()` (migration `0006`) deletes
analytics events older than 180 days, caps post revisions at the newest 30 per
post, drops error-alert fingerprints not seen in 90 days, and clears newsletter
confirmations expired more than 7 days ago. Migration `0011` schedules it with
`pg_cron` daily at 03:30 UTC — after the 03:00 backup, so each backup captures
data before it's pruned. `/setup` (or `supabase db push`) applies that migration
like any other, so there's nothing to paste.

Runs show in Supabase under **Integrations → Cron** (job `prune-data`). To turn
it off, run `select cron.unschedule('prune-data');` in the SQL Editor.

The function returns per-table deleted-row counts, so `cron.job_run_details`
shows what each run did. Retention values live in the function body — adjust
with a follow-up migration if needed.

## Bot protection — Turnstile (optional)

Cloudflare Turnstile guards the **newsletter signup** (verified by the app) and
the **auth forms** — signup, login, password reset (verified by Supabase's native
CAPTCHA). The comment form isn't gated — it already requires a signed-in account.
The feature is inert until configured, so you can deploy first and flip it on.
The secret lives in **two different places** depending on which form it protects:

1. **Cloudflare dashboard → Turnstile** → create a widget for your domain; copy
   the **site key** and **secret key** (Managed or Invisible mode both work).
2. **Site key** → set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` as a Cloudflare **build**
   variable (inlined client-side, not a runtime secret). This renders the widget
   on the newsletter + auth forms.
3. **Newsletter** → set the secret as a **Worker** runtime secret:
   `npx wrangler secret put TURNSTILE_SECRET_KEY`. `/api/newsletter` enforces it.
4. **Auth forms (the Supabase side)** → Supabase verifies the token, so the secret
   goes in the **Supabase dashboard**, not the Worker:
   **Authentication → Settings → Bot and Abuse Protection (CAPTCHA)** → enable,
   choose **Turnstile**, and paste the **secret key**.

> **Rollout order matters for auth.** Deploy the app *with the site-key build
> variable* **first**, then enable CAPTCHA in Supabase. Once enabled, Supabase
> rejects any auth request without a token, so the widget must already be live —
> and keep the site key set for as long as Supabase CAPTCHA is on, or auth breaks.

## Environment variables

All variables are documented inline in [`.env.example`](./.env.example).

**Required:** the Supabase project URL and publishable key, `SUPABASE_SECRET_KEY`,
and the site URL. Each public value can be given either way:

| Value | Build-time name (inlined) | Runtime name (Worker secret/var, no rebuild) |
| --- | --- | --- |
| Supabase project URL | `NEXT_PUBLIC_SUPABASE_URL` | `SUPABASE_URL` |
| Supabase publishable key | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `SUPABASE_PUBLISHABLE_KEY` |
| Site URL | `NEXT_PUBLIC_SITE_URL` | `SITE_URL` |

Runtime names win when both are set. When the build didn't have the Supabase
values, the browser loads them from `/runtime-config.js` (public values only).

**For `/setup`:** `SETUP_PASSWORD` (any password you make up, 12+ characters,
not the `.dev.vars.example` placeholder). Only used
until setup finishes. `ADMIN_EMAIL` is only used by the manual seed path.
`SUPABASE_CONNECT_URL` is optional: **Connect with Supabase** goes through a
small sign-in helper at `https://blog-md.com` (it holds the Supabase OAuth
app's client secret, which can't live in this public repo, and stores nothing).
To use your own helper instead, set this to its URL (the helper's code is in
the blog-md-site repo under `src/worker.js`).

**Optional** (each feature stays inert until configured): Resend (`RESEND_*`,
`NOTIFY_*`), Turnstile (`*TURNSTILE*`), Sentry (`NEXT_PUBLIC_SENTRY_LOADER_URL`),
Cloudflare Analytics (`NEXT_PUBLIC_CF_ANALYTICS_TOKEN`), and cron (`CRON_SECRET`).

## Customization

- **Name / tagline / contact** — set at runtime in **Settings → Identity** (the
  `/setup` wizard fills these in). To change the code-level defaults without
  editing a tracked file, copy `src/lib/site.config.local.example.ts` to
  `src/lib/site.config.local.ts` (gitignored) and override what you need; then
  pulling upstream updates never conflicts with your branding. (A gitignored
  file isn't in a build Cloudflare runs from GitHub, so for git-connected
  deploys use Settings → Identity.)
- **Brand icon / favicon** — replace `public/brand/icon.svg` and bump the `?v=`
  in `BRAND_ICON` (`src/lib/site.config.ts`). Admins can also upload one in
  **Settings → Brand**.
- **Theme colors** — edit live in **Settings → Theme** (with export / import), or
  change the defaults in `src/app/globals.css` and `src/lib/theme.ts`.

## License

The project code is [MIT](./LICENSE).

Third-party assets keep their own licenses (the MIT license does **not** cover
them): the bundled font **Source Serif 4** (`public/fonts/`) is © Adobe, licensed
under the [SIL Open Font License 1.1](https://openfontlicense.org) — see
`public/fonts/OFL.txt` for the full text and the reserved-font-name notice.

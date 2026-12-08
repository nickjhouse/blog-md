"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { MIN_ADMIN_PASSWORD } from "@/lib/setup/core";
import { USERNAME_HINT } from "@/lib/username";

type Props = {
  unlocked: boolean;
  schema: "missing" | "outdated" | "ready";
  publishableKeyOk: boolean | null;
  origin: string;
  configuredSiteUrl: string;
  projectRef: string | null;
  connectAvailable: boolean;
  supabaseConnected: boolean;
  connectError: string | null;
};

const inputClass =
  "mt-1 w-full rounded-md border border-(--border) bg-transparent px-3 py-2 text-sm outline-hidden focus:border-(--border-strong)";
const buttonClass =
  "rounded-md bg-(--button-bg) px-4 py-2 text-sm font-medium text-(--button-fg) disabled:opacity-50";
const muted = "text-sm text-black/60 dark:text-white/60";

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

export function SetupWizard(props: Props) {
  if (!props.unlocked) return <UnlockStep />;
  return <Steps {...props} />;
}

// ---- Step 0: setup password --------------------------------------------------

function UnlockStep() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { ok, data } = await post("/api/setup/unlock", { password });
    if (ok) {
      window.location.reload();
      return;
    }
    setError(String(data.error ?? "Something went wrong."));
    setBusy(false);
  }

  return (
    <section className="max-w-md">
      <h1 className="text-2xl font-bold">Set up your blog</h1>
      <p className={`mt-2 ${muted}`}>
        Enter the setup password you chose when you deployed this site. This
        keeps anyone else who finds this page from claiming your blog.
      </p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <label className="block text-sm">
          Setup password
          <input
            type="password"
            autoComplete="off"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </label>
        {error ? <p role="alert" className="text-sm text-(--danger)">{error}</p> : null}
        <button type="submit" disabled={busy} className={buttonClass}>
          {busy ? "Checking…" : "Continue"}
        </button>
      </form>
    </section>
  );
}

// ---- Steps 1–3 ------------------------------------------------------------------

function StepCard({
  n,
  title,
  done,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="rounded-lg border border-(--border) p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <span
          aria-hidden
          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${
            done ? "bg-green-600 text-white" : "border border-(--border)"
          }`}
        >
          {done ? "✓" : n}
        </span>
        {title}
        {done ? <span className="sr-only">(done)</span> : null}
      </h2>
      <div className="mt-3 space-y-3">{children}</div>
    </li>
  );
}

function Steps({
  schema,
  publishableKeyOk,
  origin,
  configuredSiteUrl,
  projectRef,
  connectAvailable,
  supabaseConnected,
  connectError,
}: Props) {
  const [dbReady, setDbReady] = useState(schema === "ready");
  const connectionOk = publishableKeyOk !== false;
  const siteUrlMismatch =
    origin && configuredSiteUrl.replace(/\/+$/, "") !== origin.replace(/\/+$/, "");
  // Still on Cloudflare's free *.workers.dev address: offer to switch to the
  // owner's own domain BEFORE step 2, because step 2 points Supabase sign-in
  // emails at whatever address this page is open on, and /setup is gone after.
  const onWorkersDev = /\.workers\.dev$/i.test(hostOf(origin));

  return (
    <section className="max-w-2xl">
      <h1 className="text-2xl font-bold">Set up your blog</h1>
      <p className={`mt-2 ${muted}`}>
        Three steps. When you finish, this page switches itself off for good and
        takes you to your dashboard.
      </p>
      {onWorkersDev && !dbReady ? <DomainCallout origin={origin} /> : null}
      <ol className="mt-6 space-y-4">
        <StepCard n={1} title="Connect to Supabase" done={connectionOk}>
          {connectionOk ? (
            <p className="text-sm">Your Supabase keys work.</p>
          ) : (
            <p role="alert" className="text-sm text-(--danger)">
              Supabase rejected the publishable key. Check{" "}
              <code>SUPABASE_PUBLISHABLE_KEY</code> in your Worker&apos;s settings,
              then reload.
            </p>
          )}
        </StepCard>

        <StepCard n={2} title="Set up the database" done={dbReady}>
          {dbReady ? (
            <p className="text-sm">Your database is ready.</p>
          ) : (
            <DatabaseStep
              disabled={!connectionOk}
              projectRef={projectRef}
              connectAvailable={connectAvailable}
              connected={supabaseConnected}
              connectError={connectError}
              onDone={() => setDbReady(true)}
            />
          )}
        </StepCard>

        <StepCard n={3} title="Create your admin account and name your blog" done={false}>
          {dbReady ? (
            <FinishStep />
          ) : (
            <p className={muted}>Finish step 2 first.</p>
          )}
        </StepCard>
      </ol>

      {siteUrlMismatch ? (
        <p className={`mt-6 ${muted}`}>
          Heads up: links in your feeds, sitemap and share cards currently use{" "}
          <code>{configuredSiteUrl}</code>, not <code>{origin}</code>. To fix
          that, add <code>SITE_URL</code> with your blog&apos;s address
          {onWorkersDev ? " (your own domain, if you add one)" : null} in
          Cloudflare under <strong>Settings → Variables and Secrets</strong>{" "}
          (type <em>Secret</em>). You can do this after setup.
        </p>
      ) : null}
    </section>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

// Shown while the blog is still on its *.workers.dev address. Written for
// people who have never touched the Cloudflare dashboard.
function DomainCallout({ origin }: { origin: string }) {
  const worker = hostOf(origin).split(".")[0] || "your blog";
  return (
    <aside className="mt-6 space-y-3 rounded-lg border border-(--border-strong) p-5 text-sm">
      <h2 className="font-semibold">Want your blog on your own domain? Add it first.</h2>
      <p>
        Your blog is at <code>{origin}</code> right now. Step 2 tells Supabase to
        send sign-in emails (confirmations, password resets) with links to this
        exact address. If you plan to use your own domain, like{" "}
        <code>blog.example.com</code>, connect it before you go on, then finish
        setup from there:
      </p>
      <ol className="list-decimal space-y-2 pl-6">
        <li>
          In the{" "}
          <a
            href="https://dash.cloudflare.com/?to=/:account/workers-and-pages"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Cloudflare dashboard
          </a>
          , open <strong>Workers &amp; Pages → {worker} → Settings</strong>. Under{" "}
          <strong>Domains &amp; Routes</strong>, click <strong>Add</strong>, choose{" "}
          <strong>Custom domain</strong>, type your domain, and save. Cloudflare
          sets up the DNS record and the HTTPS certificate for you. (Your domain
          has to be in this Cloudflare account. If it isn&apos;t yet, add it under{" "}
          <strong>Domains → Add a domain</strong>, or buy one in Cloudflare.)
        </li>
        <li>
          On the same Settings page, under{" "}
          <strong>Variables and Secrets</strong>, click <strong>Add</strong>.
          Choose type <strong>Secret</strong>, name it <code>SITE_URL</code>, and
          set the value to your full address, like{" "}
          <code>https://blog.example.com</code> (no slash at the end). This is
          the address your feeds, sitemap and share links use.
        </li>
        <li>
          Wait a minute or two, then open <code>https://your-domain/setup</code>{" "}
          and continue there. You&apos;ll enter your setup password again.
        </li>
      </ol>
      <p className={muted}>
        No domain yet? Just carry on. You can add one later; the README section{" "}
        <a
          href="https://github.com/nickjhouse/blog-md#custom-domain"
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          Custom domain
        </a>{" "}
        lists what to update when you do.
      </p>
    </aside>
  );
}

type ProgressState = "waiting" | "running" | "done" | "failed";
type ProgressItem = { label: string; state: ProgressState };
const AUTH_STEP = "Point sign-in emails at this site";
const PROGRESS_ICON: Record<ProgressState, string> = {
  waiting: "·",
  running: "…",
  done: "✓",
  failed: "✗",
};

// Minimum permissions for a scoped Supabase access token, as named in the
// dashboard's "Generate token" form. Keep in sync with the Management API
// calls in src/app/api/setup/database/route.ts (project lookup, migration
// history + apply, a schema check query, auth config read + update — which
// also needs Project settings write).
const TOKEN_PERMISSIONS: { group: string; name: string }[] = [
  { group: "Project", name: "Project settings" },
  { group: "Database", name: "Database" },
  { group: "Database", name: "Migrations" },
  { group: "Application services", name: "Auth config" },
];

function DatabaseStep({
  disabled,
  projectRef,
  connectAvailable,
  connected,
  connectError,
  onDone,
}: {
  disabled: boolean;
  projectRef: string | null;
  connectAvailable: boolean;
  connected: boolean;
  connectError: string | null;
  onDone: () => void;
}) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressItem[]>([]);

  const mark = (label: string, state: ProgressState) =>
    setProgress((items) => items.map((i) => (i.label === label ? { ...i, state } : i)));

  // Drives the database route one step at a time (plan → each migration →
  // sign-in settings) so the owner sees progress instead of a long spinner.
  // With an empty `pasted`, the server uses the "Connect with Supabase" token
  // it holds in a cookie.
  async function run(pasted: string) {
    setBusy(true);
    setError(null);
    setProgress([]);

    const fail = (data: Record<string, unknown>, label?: string) => {
      if (label) mark(label, "failed");
      setError(String(data.error ?? "Something went wrong."));
      setBusy(false);
    };
    const body = (extra: Record<string, unknown>) =>
      pasted ? { token: pasted, ...extra } : extra;

    const planned = await post("/api/setup/database", body({ action: "plan" }));
    if (!planned.ok) return fail(planned.data);
    const all = (planned.data.all as string[]) ?? [];
    const pending = new Set((planned.data.pending as string[]) ?? []);
    const spacingMs = Number(planned.data.spacingMs) || 1100;
    setProgress([
      ...all.map((name) => ({
        label: name,
        state: (pending.has(name) ? "waiting" : "done") as ProgressState,
      })),
      { label: AUTH_STEP, state: "waiting" },
    ]);

    let first = true;
    for (const name of all.filter((n) => pending.has(n))) {
      if (!first) await new Promise((r) => setTimeout(r, spacingMs));
      first = false;
      mark(name, "running");
      const r = await post("/api/setup/database", body({ action: "apply", name }));
      if (!r.ok) return fail(r.data, name);
      mark(name, "done");
    }

    mark(AUTH_STEP, "running");
    const auth = await post("/api/setup/database", body({ action: "auth" }));
    if (!auth.ok) return fail(auth.data, AUTH_STEP);
    mark(AUTH_STEP, "done");

    setToken("");
    onDone();
  }

  const retry = error && progress.length;

  return (
    <div className="space-y-3">
      <p className="text-sm">
        This creates your blog&apos;s tables in Supabase and points sign-in
        emails (password resets, confirmations) at this site. It needs
        permission to manage this blog&apos;s Supabase project, used only
        during setup and never saved.
      </p>

      {connected ? (
        <div className="space-y-3">
          <p className="text-sm">
            <span aria-hidden className="text-green-600">✓</span> Connected to
            Supabase.
          </p>
          <button
            type="button"
            onClick={() => run("")}
            disabled={busy || disabled}
            className={buttonClass}
          >
            {busy ? "Setting up…" : retry ? "Try again" : "Set up database"}
          </button>
        </div>
      ) : connectAvailable ? (
        <div className="space-y-2">
          {disabled ? (
            <span aria-disabled className={`inline-block ${buttonClass} opacity-50`}>
              Connect with Supabase
            </span>
          ) : (
            // A plain link on purpose: this leaves the app for Supabase.
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a href="/api/setup/supabase/start" className={`inline-block ${buttonClass}`}>
              Connect with Supabase
            </a>
          )}
          <p className={muted}>
            You&apos;ll sign in to Supabase and approve access for the
            organization that owns this blog&apos;s project
            {projectRef ? (
              <>
                {" "}
                (<code>{projectRef}</code>)
              </>
            ) : null}
            , then come straight back here.
          </p>
          {connectError ? (
            <p role="alert" className="text-sm text-(--danger)">
              {connectError}
            </p>
          ) : null}
        </div>
      ) : null}

      <ProgressList progress={progress} />
      {error ? <p role="alert" className="text-sm text-(--danger)">{error}</p> : null}

      {connected && !busy ? (
        <details className="text-sm">
          <summary className="cursor-pointer">Use an access token instead</summary>
          <div className="mt-3">
            <TokenForm
              token={token}
              setToken={setToken}
              projectRef={projectRef}
              busy={busy}
              disabled={disabled}
              retry={!!retry}
              onSubmit={() => run(token)}
            />
          </div>
        </details>
      ) : null}
      {!connected ? (
        <details className="text-sm" open={!connectAvailable || undefined}>
          <summary className="cursor-pointer">
            {connectAvailable ? "Or paste an access token instead" : "Paste an access token"}
          </summary>
          <div className="mt-3">
            <TokenForm
              token={token}
              setToken={setToken}
              projectRef={projectRef}
              busy={busy}
              disabled={disabled}
              retry={!!retry}
              onSubmit={() => run(token)}
            />
          </div>
        </details>
      ) : null}
    </div>
  );
}

function ProgressList({ progress }: { progress: ProgressItem[] }) {
  if (!progress.length) return null;
  return (
    <ul aria-live="polite" className="space-y-1 text-sm">
      {progress.map((p) => (
        <li key={p.label} className="flex items-center gap-2">
          <span aria-hidden className="inline-block w-4 text-center">
            {PROGRESS_ICON[p.state]}
          </span>
          <span className={p.state === "waiting" ? muted : undefined}>{p.label}</span>
          <span className="sr-only">({p.state})</span>
        </li>
      ))}
    </ul>
  );
}

// The fallback: a hand-made, scoped Supabase access token.
function TokenForm({
  token,
  setToken,
  projectRef,
  busy,
  disabled,
  retry,
  onSubmit,
}: {
  token: string;
  setToken: (t: string) => void;
  projectRef: string | null;
  busy: boolean;
  disabled: boolean;
  retry: boolean;
  onSubmit: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-3"
    >
      <ol className="list-decimal space-y-2 pl-6 text-sm">
        <li>
          Open{" "}
          <a
            href="https://supabase.com/dashboard/account/tokens"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Supabase → Account → Access Tokens
          </a>{" "}
          and click <strong>Generate new token</strong>.
        </li>
        <li>
          <strong>Name:</strong> anything, e.g. &quot;blog setup&quot;.{" "}
          <strong>Expires in:</strong> the shortest option is fine; you only
          need it for the next few minutes.
        </li>
        <li>
          <strong>Resource access:</strong> choose <strong>Project</strong>,
          pick your organization, then this blog&apos;s project
          {projectRef ? (
            <>
              {" "}
              (its ID is <code>{projectRef}</code>)
            </>
          ) : null}
          .
        </li>
        <li>
          <strong>Permissions:</strong> leave everything at <em>No access</em>{" "}
          except these four, which need <strong>Read and write</strong>:
          <ul className="mt-1 list-disc space-y-0.5 pl-6">
            {TOKEN_PERMISSIONS.map((p) => (
              <li key={p.name}>
                <strong>{p.name}</strong>{" "}
                <span className={muted}>(under {p.group})</span>
              </li>
            ))}
          </ul>
        </li>
        <li>
          Click <strong>Review access</strong>, create the token, copy it, and
          paste it below. You can delete it on that same page once setup is done.
        </li>
      </ol>
      <label className="block text-sm">
        Supabase access token
        <input
          type="password"
          autoComplete="off"
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="sbp_…"
          className={inputClass}
        />
      </label>
      <button type="submit" disabled={busy || disabled} className={buttonClass}>
        {busy ? "Setting up…" : retry ? "Try again" : "Set up database"}
      </button>
    </form>
  );
}

function FinishStep() {
  const [form, setForm] = useState({
    email: "",
    password: "",
    username: "",
    siteName: "",
    siteDescription: "",
    contactEmail: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const field =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { ok, data } = await post("/api/setup/finish", form);
    if (!ok) {
      setError(String(data.error ?? "Something went wrong."));
      setBusy(false);
      return;
    }
    // Setup is locked now. Sign in and head to the dashboard.
    const { error: signInError } = await createClient().auth.signInWithPassword({
      email: form.email,
      password: form.password,
    });
    window.location.href = signInError ? "/login?next=/admin" : "/admin";
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Your admin account</legend>
        <label className="block text-sm">
          Email
          <input type="email" autoComplete="email" required value={form.email} onChange={field("email")} className={inputClass} />
        </label>
        <label className="block text-sm">
          Password
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={MIN_ADMIN_PASSWORD}
            value={form.password}
            onChange={field("password")}
            className={inputClass}
          />
          <span className={muted}>At least {MIN_ADMIN_PASSWORD} characters.</span>
        </label>
        <label className="block text-sm">
          Username
          <input
            required
            pattern="[a-zA-Z0-9\-]{3,20}"
            value={form.username}
            onChange={field("username")}
            className={inputClass}
          />
          <span className={muted}>Shown on your posts. {USERNAME_HINT}</span>
        </label>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Your blog</legend>
        <label className="block text-sm">
          Blog name
          <input required maxLength={80} value={form.siteName} onChange={field("siteName")} className={inputClass} />
        </label>
        <label className="block text-sm">
          Tagline <span className={muted}>(optional)</span>
          <input maxLength={300} value={form.siteDescription} onChange={field("siteDescription")} className={inputClass} />
        </label>
        <label className="block text-sm">
          Public contact email <span className={muted}>(optional, shown on the privacy page)</span>
          <input type="email" value={form.contactEmail} onChange={field("contactEmail")} className={inputClass} />
        </label>
        <p className={muted}>You can change all of these later in Admin → Settings.</p>
      </fieldset>
      {error ? <p role="alert" className="text-sm text-(--danger)">{error}</p> : null}
      <button type="submit" disabled={busy} className={buttonClass}>
        {busy ? "Finishing…" : "Finish setup"}
      </button>
    </form>
  );
}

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

function Steps({ schema, publishableKeyOk, origin, configuredSiteUrl, projectRef }: Props) {
  const [dbReady, setDbReady] = useState(schema === "ready");
  const connectionOk = publishableKeyOk !== false;
  const siteUrlMismatch =
    origin && configuredSiteUrl.replace(/\/+$/, "") !== origin.replace(/\/+$/, "");

  return (
    <section className="max-w-2xl">
      <h1 className="text-2xl font-bold">Set up your blog</h1>
      <p className={`mt-2 ${muted}`}>
        Three steps. When you finish, this page switches itself off for good and
        takes you to your dashboard.
      </p>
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
          <code>{configuredSiteUrl}</code>. To use <code>{origin}</code> (or your
          own domain later), add a Worker variable <code>SITE_URL</code> with that
          address in Cloudflare (Settings → Variables and Secrets). You can do
          this after setup.
        </p>
      ) : null}
    </section>
  );
}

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
  onDone,
}: {
  disabled: boolean;
  projectRef: string | null;
  onDone: () => void;
}) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState<string[]>([]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { ok, data } = await post("/api/setup/database", { token });
    setApplied(Array.isArray(data.applied) ? (data.applied as string[]) : []);
    if (ok) {
      setToken("");
      onDone();
      return;
    }
    setError(String(data.error ?? "Something went wrong."));
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <p className="text-sm">
        This creates your blog&apos;s tables in Supabase and points sign-in
        emails (password resets, confirmations) at this site. It needs a
        Supabase access token, used once and never saved.
      </p>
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
      {applied.length ? (
        <p className={muted}>Applied: {applied.join(", ")}</p>
      ) : null}
      {error ? <p role="alert" className="text-sm text-(--danger)">{error}</p> : null}
      <button type="submit" disabled={busy || disabled} className={buttonClass}>
        {busy ? "Setting up… (this can take a minute)" : "Set up database"}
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

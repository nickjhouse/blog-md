"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// Client side of /admin/updates: Connect with Supabase (or paste a token),
// then apply the missing migrations one at a time with visible progress.

type State = "waiting" | "running" | "done" | "failed";
const ICON: Record<State, string> = { waiting: "·", running: "…", done: "✓", failed: "✗" };

const buttonClass =
  "inline-block rounded-md bg-(--button-bg) px-4 py-2 text-sm font-medium text-(--button-fg) disabled:opacity-50";
const inputClass =
  "mt-1 w-full rounded-md border border-(--border) bg-transparent px-3 py-2 text-sm outline-hidden focus:border-(--border-strong)";
const muted = "text-sm text-black/60 dark:text-white/60";

async function post(body: unknown) {
  const res = await fetch("/api/admin/updates", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

export function DatabaseUpdate({
  behind,
  versionKnown,
  latest,
  connectAvailable,
  connected,
  connectError,
  projectRef,
}: {
  behind: string[];
  versionKnown: boolean;
  latest: number;
  connectAvailable: boolean;
  connected: boolean;
  connectError: string | null;
  projectRef: string | null;
}) {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ name: string; state: State }[]>([]);
  const [finished, setFinished] = useState(false);

  const mark = (name: string, state: State) =>
    setProgress((items) => items.map((i) => (i.name === name ? { ...i, state } : i)));

  async function run(pasted: string) {
    setBusy(true);
    setError(null);
    setProgress([]);
    const body = (extra: Record<string, unknown>) =>
      pasted ? { token: pasted, ...extra } : extra;
    const fail = (data: Record<string, unknown>, name?: string) => {
      if (name) mark(name, "failed");
      setError(String(data.error ?? "Something went wrong."));
      setBusy(false);
    };

    const planned = await post(body({ action: "plan" }));
    if (!planned.ok) return fail(planned.data);
    const pending = (planned.data.pending as string[]) ?? [];
    const spacingMs = Number(planned.data.spacingMs) || 1100;
    setProgress(pending.map((name) => ({ name, state: "waiting" })));

    for (const [i, name] of pending.entries()) {
      if (i > 0) await new Promise((r) => setTimeout(r, spacingMs));
      mark(name, "running");
      const r = await post(body({ action: "apply", name }));
      if (!r.ok) return fail(r.data, name);
      mark(name, "done");
    }

    await post(body({ action: "finish" }));
    setToken("");
    setBusy(false);
    setFinished(true);
    router.refresh();
  }

  if (!versionKnown) {
    return (
      <p role="alert" className="text-sm text-(--danger)">
        Couldn&apos;t read this site&apos;s database version. Reload the page to try again.
      </p>
    );
  }

  if (behind.length === 0 || finished) {
    return (
      <div className="space-y-3">
        <ProgressList progress={progress} />
        <p className="text-sm">
          <span aria-hidden className="text-green-600">✓</span> Your database is up to date
          (version {latest}). If an update ever brings database changes, a banner at the top
          of the admin will ask you to apply them here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Your site was updated, and the update includes database changes that
        haven&apos;t been applied yet. The site keeps working in the meantime, but the
        features that need them stay off until you apply them:
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {behind.map((n) => (
          <li key={n}>
            <code>{n}</code>
          </li>
        ))}
      </ul>
      <p className={muted}>
        Applying them needs permission to change this blog&apos;s Supabase project. It&apos;s
        used for this update only and never saved. Changes that are already in your database
        are skipped.
      </p>

      {connected ? (
        <div className="space-y-2">
          <p className="text-sm">
            <span aria-hidden className="text-green-600">✓</span> Connected to Supabase.
          </p>
          <button type="button" onClick={() => run("")} disabled={busy} className={buttonClass}>
            {busy ? "Updating…" : error ? "Try again" : "Update database"}
          </button>
        </div>
      ) : connectAvailable ? (
        <div className="space-y-2">
          {/* A plain link on purpose: this leaves the app for Supabase. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/api/admin/updates/connect" className={buttonClass}>
            Connect with Supabase
          </a>
          <p className={muted}>
            You&apos;ll sign in to Supabase and approve access for the organization that owns
            this blog&apos;s project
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
      {error ? (
        <p role="alert" className="text-sm text-(--danger)">
          {error}
        </p>
      ) : null}

      <details className="text-sm" open={!connectAvailable || undefined}>
        <summary className="cursor-pointer">Paste an access token instead</summary>
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (token.trim()) void run(token.trim());
          }}
        >
          <p className={muted}>
            Create one at{" "}
            <a
              href="https://supabase.com/dashboard/account/tokens"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              supabase.com/dashboard/account/tokens
            </a>{" "}
            with <b>Read and write</b> on Project settings, Database and Migrations for this
            project. It&apos;s used once and never saved.
          </p>
          <label className="block text-sm">
            Access token
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className={inputClass}
            />
          </label>
          <button type="submit" disabled={busy || !token.trim()} className={buttonClass}>
            Update database
          </button>
        </form>
      </details>

      <p className={muted}>
        Prefer to do it by hand? Run each file from <code>supabase/migrations/</code> listed
        above, in order, in the Supabase SQL Editor. This page notices once they&apos;ve run.
      </p>
    </div>
  );
}

function ProgressList({ progress }: { progress: { name: string; state: State }[] }) {
  if (!progress.length) return null;
  return (
    <ul aria-live="polite" className="space-y-1 text-sm">
      {progress.map((p) => (
        <li key={p.name} className="flex items-center gap-2">
          <span aria-hidden className="inline-block w-4 text-center">
            {ICON[p.state]}
          </span>
          <span className={p.state === "waiting" ? muted : undefined}>{p.name}</span>
        </li>
      ))}
    </ul>
  );
}

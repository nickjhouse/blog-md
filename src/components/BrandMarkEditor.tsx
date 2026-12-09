"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

const MAX_SVG = 100_000;
const MAX_PNG = 150_000;

function PreviewSwatch({
  label,
  bg,
  url,
}: {
  label: string;
  bg: string;
  url: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className="flex items-center gap-4 rounded-lg border border-(--border) px-5 py-4"
        style={{ background: bg }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" width={16} height={16} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" width={32} height={32} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" width={48} height={48} />
      </div>
      <span className="text-xs text-(--muted)">{label}</span>
    </div>
  );
}

type Variant = "light" | "dark";
type Pending = { file: File; url: string };

export function BrandMarkEditor({
  currentUrl,
  currentDarkUrl,
  isCustom,
  lightBg,
  darkBg,
}: {
  currentUrl: string;
  /** Uploaded dark-mode mark, or null when the light mark is used for both. */
  currentDarkUrl: string | null;
  isCustom: boolean;
  /** Effective light-mode page background (theme defaults + overrides). */
  lightBg: string;
  /** Effective dark-mode page background (theme defaults + overrides). */
  darkBg: string;
}) {
  const router = useRouter();
  const lightInputRef = useRef<HTMLInputElement>(null);
  const darkInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Record<Variant, Pending | null>>({
    light: null,
    dark: null,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function setVariant(variant: Variant, next: Pending | null) {
    setPending((prev) => {
      if (prev[variant]) URL.revokeObjectURL(prev[variant].url);
      return { ...prev, [variant]: next };
    });
  }

  function clearAll() {
    setVariant("light", null);
    setVariant("dark", null);
    if (lightInputRef.current) lightInputRef.current.value = "";
    if (darkInputRef.current) darkInputRef.current.value = "";
  }

  function pick(variant: Variant, f: File | null) {
    setError(null);
    if (!f) {
      setVariant(variant, null);
      return;
    }
    const isSvg = f.type === "image/svg+xml" || f.name.toLowerCase().endsWith(".svg");
    const isPng = f.type === "image/png" || f.name.toLowerCase().endsWith(".png");
    if (!isSvg && !isPng) {
      setError("Choose an SVG or PNG file.");
      return;
    }
    if (isSvg && f.size > MAX_SVG) {
      setError("SVG is too large (max 100 KB).");
      return;
    }
    if (isPng && f.size > MAX_PNG) {
      setError("PNG is too large (max 150 KB).");
      return;
    }
    setVariant(variant, { file: f, url: URL.createObjectURL(f) });
  }

  async function upload() {
    const order: Variant[] = ["light", "dark"];
    if (!order.some((v) => pending[v])) return;
    setBusy(true);
    setError(null);
    for (const variant of order) {
      const p = pending[variant];
      if (!p) continue;
      const body = new FormData();
      body.append("file", p.file);
      body.append("variant", variant);
      const res = await fetch("/api/admin/settings/brand", { method: "POST", body });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "Upload failed.");
        setBusy(false);
        router.refresh();
        return;
      }
      setVariant(variant, null);
    }
    setBusy(false);
    clearAll();
    router.refresh();
  }

  async function remove(darkOnly: boolean) {
    setBusy(true);
    setError(null);
    const res = await fetch(
      darkOnly ? "/api/admin/settings/brand?variant=dark" : "/api/admin/settings/brand",
      { method: "DELETE" },
    );
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "Reset failed.");
      return;
    }
    clearAll();
    router.refresh();
  }

  // Each swatch shows the mark readers will see on that background: a pending
  // pick first, then the saved mark. With no dark version, dark shows light.
  const lightShown = pending.light?.url ?? currentUrl;
  const darkShown = pending.dark?.url ?? currentDarkUrl ?? lightShown;
  const hasPending = Boolean(pending.light || pending.dark);
  const hasDark = currentDarkUrl !== null;

  const fileInput = (variant: Variant) => (
    <input
      ref={variant === "light" ? lightInputRef : darkInputRef}
      type="file"
      accept="image/svg+xml,image/png,.svg,.png"
      className="hidden"
      onChange={(e) => pick(variant, e.target.files?.[0] ?? null)}
    />
  );

  return (
    <div className="max-w-xl">
      <p className="text-sm text-(--muted)">
        This icon is used for both the browser favicon and the nav logo. Upload an
        SVG (preferred — crisp at any size) or PNG with a square-ish viewBox.
      </p>
      <p className="mt-2 text-sm text-(--muted)">
        Optionally add a dark version for dark mode. The nav logo then switches
        with the site&apos;s light/dark toggle. The browser tab icon can only
        follow the visitor&apos;s device setting, and Safari mostly shows the
        light one. Without a dark version, the main mark is used in both modes,
        so make sure it reads on both backgrounds.
      </p>

      <div className="mt-5 flex flex-wrap gap-4">
        <PreviewSwatch label="On light" bg={lightBg} url={lightShown} />
        <PreviewSwatch
          label={hasDark || pending.dark ? "On dark (dark version)" : "On dark"}
          bg={darkBg}
          url={darkShown}
        />
      </div>
      {hasPending ? (
        <p className="mt-2 text-xs text-(--accent)">
          Preview of the selected file{pending.light && pending.dark ? "s" : ""} — not
          saved yet.
        </p>
      ) : (
        <p className="mt-2 text-xs text-(--muted)">
          {isCustom ? "Showing your uploaded mark" : "Showing the default mark"}
          {hasDark ? " with your dark version." : "."}
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {fileInput("light")}
        {fileInput("dark")}
        <button
          type="button"
          onClick={() => lightInputRef.current?.click()}
          disabled={busy}
          className="rounded-md border border-(--border-strong) px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          Choose main mark…
        </button>
        <button
          type="button"
          onClick={() => darkInputRef.current?.click()}
          disabled={busy}
          className="rounded-md border border-(--border-strong) px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {hasDark ? "Replace dark version…" : "Add dark version…"}
        </button>
        <button
          type="button"
          onClick={upload}
          disabled={!hasPending || busy}
          className="rounded-md bg-(--button-bg) px-3 py-1.5 text-sm font-medium text-(--button-fg) disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save icon"}
        </button>
      </div>

      {hasDark || isCustom ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {hasDark ? (
            <button
              type="button"
              onClick={() => remove(true)}
              disabled={busy}
              className="rounded-md px-3 py-1.5 text-sm text-(--muted) hover:text-(--foreground) disabled:opacity-50"
            >
              Remove dark version
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => remove(false)}
            disabled={busy}
            className="rounded-md px-3 py-1.5 text-sm text-(--muted) hover:text-(--foreground) disabled:opacity-50"
          >
            Reset to default
          </button>
        </div>
      ) : null}

      {pending.light ? (
        <p className="mt-2 text-xs text-(--muted)">Selected: {pending.light.file.name}</p>
      ) : null}
      {pending.dark ? (
        <p className="mt-2 text-xs text-(--muted)">
          Selected dark version: {pending.dark.file.name}
        </p>
      ) : null}
      {error ? (
        <p className="mt-3 text-sm text-(--danger)">{error}</p>
      ) : null}
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  SITE_SOCIALS,
  SOCIAL_URL_MAX,
  type SiteSocialKey,
  type SiteSocialLinks,
} from "@/lib/site-socials";
import { SOCIAL_ICON_PATHS } from "@/lib/social-icons";

const fieldClass =
  "mt-1 w-full rounded-md border border-(--border) bg-(--surface) px-3 py-2 text-sm focus:border-(--border-strong)";

export function SocialLinksSettingsForm({
  current,
}: {
  current: SiteSocialLinks;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<SiteSocialKey, string>>(
    () =>
      Object.fromEntries(
        SITE_SOCIALS.map(({ key }) => [key, current[key] ?? ""]),
      ) as Record<SiteSocialKey, string>,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    const res = await fetch("/api/admin/settings/socials", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "Save failed.");
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <div className="max-w-xl">
      <p className="text-sm text-(--muted)">
        Links to your profiles, shown as icons in the site footer. All fields
        are optional: leave one blank and its icon is hidden.
      </p>

      <div className="mt-5 space-y-4">
        {SITE_SOCIALS.map(({ key, label, placeholder }) => (
          <label key={key} className="block">
            <span className="flex items-center gap-2 text-sm font-medium">
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="currentColor"
                aria-hidden="true"
                className="text-(--muted)"
              >
                <path d={SOCIAL_ICON_PATHS[key]} />
              </svg>
              {label}
            </span>
            <input
              type="url"
              inputMode="url"
              value={values[key]}
              maxLength={SOCIAL_URL_MAX}
              placeholder={placeholder}
              onChange={(e) => {
                const v = e.target.value;
                setValues((prev) => ({ ...prev, [key]: v }));
                setSaved(false);
              }}
              className={fieldClass}
            />
          </label>
        ))}
      </div>

      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="rounded-md bg-(--button-bg) px-3 py-1.5 text-sm font-medium text-(--button-fg) disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save changes"}
        </button>
        {saved ? <span className="text-sm text-(--success)">Saved.</span> : null}
        {error ? (
          <span role="alert" className="text-sm text-(--danger)">
            {error}
          </span>
        ) : null}
      </div>
    </div>
  );
}

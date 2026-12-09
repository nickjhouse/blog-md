"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { GoogleProviderState } from "@/lib/google-signin-core";

const muted = "text-black/60 dark:text-white/60";

// Settings → Sign-in: how readers sign in. Today that's the "Continue with
// Google" switch; email and password sign-in is always on.
export function SignInSettings({
  google,
  projectRef,
}: {
  google: { enabled: boolean; migrated: boolean; provider: GoogleProviderState };
  projectRef: string | null;
}) {
  const router = useRouter();
  const [googleOn, setGoogleOn] = useState(google.enabled);
  const [error, setError] = useState<string | null>(null);

  async function setGoogle(next: boolean) {
    setError(null);
    setGoogleOn(next);
    const res = await fetch("/api/admin/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ google_signin_enabled: next }),
    });
    if (!res.ok) {
      setGoogleOn(!next);
      setError("Could not save the Google sign-in setting.");
      return;
    }
    router.refresh();
  }

  const callback = projectRef
    ? `https://${projectRef}.supabase.co/auth/v1/callback`
    : "https://<your-project-ref>.supabase.co/auth/v1/callback";

  return (
    <div className="space-y-8">
      {error ? <p className="text-sm text-(--danger)">{error}</p> : null}

      <section>
        <h2 className="text-lg font-semibold">Email and password</h2>
        <p className={`mt-1 text-sm ${muted}`}>
          Always on. Readers sign up with an email address and confirm it by email.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Google</h2>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={googleOn}
            disabled={!google.migrated}
            onChange={(e) => setGoogle(e.target.checked)}
          />
          Show “Continue with Google” on the sign-in and sign-up pages
        </label>
        <p className={`mt-1 text-sm ${muted}`}>
          {!google.migrated ? (
            <>
              This setting needs a database update first.{" "}
              <Link prefetch={false} href="/admin/updates" className="underline">
                Update the database
              </Link>
              . Until then the button shows only when Google is enabled in Supabase.
            </>
          ) : google.provider === "enabled" ? (
            "Google is enabled in Supabase."
          ) : google.provider === "disabled" ? (
            "Google isn’t enabled in Supabase yet, so the button stays hidden even when this is on."
          ) : (
            "Couldn’t check whether Google is enabled in Supabase."
          )}
        </p>

        {google.provider !== "enabled" ? (
          <details className="mt-4 text-sm" open={google.provider === "disabled" || undefined}>
            <summary className="cursor-pointer font-medium">How to set up Google sign-in</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>
                In the{" "}
                <a
                  href="https://console.cloud.google.com/apis/credentials"
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  Google Cloud console
                </a>
                , create an OAuth client ID (type <b>Web application</b>). Add your site&apos;s
                address under <b>Authorized JavaScript origins</b>, and this under{" "}
                <b>Authorized redirect URIs</b>: <code className="break-all">{callback}</code>
              </li>
              <li>
                In the{" "}
                <a
                  href="https://supabase.com/dashboard"
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  Supabase dashboard
                </a>
                , open <b>Authentication → Sign In / Providers → Google</b>, turn it on, and paste
                the client ID and secret.
              </li>
              <li>
                Tick the box above. The button appears within a few minutes.
              </li>
            </ol>
          </details>
        ) : null}
      </section>
    </div>
  );
}

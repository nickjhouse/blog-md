import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { SetupWizard } from "@/components/SetupWizard";
import { siteConfig } from "@/lib/site.config";
import { checkPublishableKey, getSetupStatus, isUnlocked } from "@/lib/setup/status";
import { projectRefFromUrl } from "@/lib/setup/core";
import { getSupabaseUrl } from "@/lib/supabase/env";
import { getConnectBaseUrl, getConnectedToken } from "@/lib/setup/connect";
import { CONNECT_ERRORS } from "@/lib/setup/oauth";

export const metadata: Metadata = {
  title: "Set up your blog",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

// One-time setup for a freshly deployed site: connect Supabase, build the
// database, create the admin account, name the blog — then this page is a 404
// for good. See src/lib/setup/status.ts for when it locks.
export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ supabase?: string | string[] }>;
}) {
  const status = await getSetupStatus();
  if (status.kind === "locked") notFound();

  if (status.kind === "env-missing") {
    return (
      <section className="max-w-xl">
        <h1 className="text-2xl font-bold">Set up your blog</h1>
        {status.missing.length > 0 && (
          <>
            <p className="mt-3 text-sm">
              A few settings are missing from this site&apos;s Cloudflare Worker, so
              setup can&apos;t start yet:
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6 font-mono text-sm">
              {status.missing.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </>
        )}
        {status.problems.map((p) => (
          <p key={p} role="alert" className="mt-3 text-sm text-(--danger)">
            {p}
          </p>
        ))}
        <p className="mt-4 text-sm text-black/60 dark:text-white/60">
          Add them in the Cloudflare dashboard under{" "}
          <strong>Workers &amp; Pages → your blog → Settings → Variables and Secrets</strong>{" "}
          (as type <em>Secret</em>), then reload this page. The Supabase values are
          in your Supabase project under <strong>Project Settings → API Keys</strong>{" "}
          and <strong>Data API</strong>. <code>SETUP_PASSWORD</code> is any long
          password you make up (at least 12 characters, not the example value);
          you&apos;ll type it on the next screen.
        </p>
      </section>
    );
  }

  if (status.kind === "db-error") {
    return (
      <section className="max-w-xl">
        <h1 className="text-2xl font-bold">Set up your blog</h1>
        <p role="alert" className="mt-3 text-sm text-(--danger)">
          {status.message}
        </p>
        <p className="mt-3 text-sm text-black/60 dark:text-white/60">
          Fix the setting in Cloudflare (Settings → Variables and Secrets), then
          reload this page.
        </p>
      </section>
    );
  }

  const unlocked = await isUnlocked();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = host ? `${proto}://${host}` : "";

  const connectCode = (await searchParams).supabase;
  const connectError =
    typeof connectCode === "string" ? (CONNECT_ERRORS[connectCode] ?? null) : null;

  return (
    <SetupWizard
      unlocked={unlocked}
      connectAvailable={getConnectBaseUrl() !== null}
      supabaseConnected={unlocked && (await getConnectedToken()) !== null}
      connectError={connectError}
      schema={status.schema}
      publishableKeyOk={unlocked ? await checkPublishableKey() : null}
      origin={origin}
      configuredSiteUrl={siteConfig.url}
      projectRef={projectRefFromUrl(getSupabaseUrl())}
    />
  );
}

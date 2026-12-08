import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getAdminContext } from "@/lib/auth";
import { getSupabaseUrl } from "@/lib/supabase/env";
import { projectRefFromUrl, migrationNumber } from "@/lib/setup/core";
import { MIGRATIONS } from "@/lib/setup/migrations.generated";
import { getConnectBaseUrl, getConnectedToken } from "@/lib/setup/connect";
import { CONNECT_ERRORS } from "@/lib/setup/oauth";
import { LATEST_SCHEMA_VERSION, getDatabaseVersion } from "@/lib/schema-version";
import { DatabaseUpdate } from "@/components/DatabaseUpdate";
import { BLOG_MD_REPO, getUpdateStatus, type UpdateStatus } from "@/lib/blog-md-updates";

export const metadata: Metadata = { title: "Updates" };
export const dynamic = "force-dynamic";

// /admin/updates: whether this site is on the latest blog-md (code arrives by
// itself through the "Update from blog-md" GitHub workflow), and the one thing
// an owner may have to do here: apply the database changes an update brought,
// after a "Connect with Supabase" sign-in. The admin layout links here with a
// banner while the database is behind (src/lib/schema-version.ts).
export default async function DatabasePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await getAdminContext())) redirect("/admin");

  const [version, code] = await Promise.all([getDatabaseVersion(), getUpdateStatus()]);
  const behind =
    version === null
      ? []
      : MIGRATIONS.filter((m) => migrationNumber(m.name) > version).map((m) => m.name);

  const connectCode = (await searchParams).supabase;
  const connectError =
    typeof connectCode === "string" ? (CONNECT_ERRORS[connectCode] ?? null) : null;

  return (
    <section className="max-w-xl space-y-8">
      <h1 className="text-2xl font-bold">Updates</h1>
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Site</h2>
        <CodeStatus status={code} />
      </div>
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Database</h2>
        <DatabaseUpdate
        behind={behind}
        versionKnown={version !== null}
        latest={LATEST_SCHEMA_VERSION}
        connectAvailable={getConnectBaseUrl() !== null}
        connected={(await getConnectedToken()) !== null}
        connectError={connectError}
        projectRef={projectRefFromUrl(getSupabaseUrl())}
        />
      </div>
    </section>
  );
}

const muted = "text-sm text-black/60 dark:text-white/60";

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

function CodeStatus({ status }: { status: UpdateStatus }) {
  const short = (sha: string) => <code>{sha.slice(0, 7)}</code>;
  switch (status.kind) {
    case "not-set-up":
      return (
        <p className="text-sm">
          Automatic updates aren&apos;t set up for this site yet, so new blog-md fixes and
          features won&apos;t arrive on their own.{" "}
          <a href="https://blog-md.com/install#updates" className="underline">
            Set them up in two minutes
          </a>
          .
        </p>
      );
    case "unknown":
      return (
        <p className="text-sm">
          Updates install automatically. This site is on blog-md {short(status.installed)}.
          Couldn&apos;t check for a newer version just now.
        </p>
      );
    case "current":
      return (
        <p className="text-sm">
          <span aria-hidden className="text-green-600">✓</span> You&apos;re on the latest
          blog-md ({short(status.installed)}, {when(status.latest.date)}). New versions
          install automatically, usually within a day.
        </p>
      );
    case "behind":
      return (
        <div className="space-y-1">
          <p className="text-sm">
            A newer version of blog-md is out ({when(status.latest.date)}). It installs
            automatically within a day, and your site redeploys by itself.
          </p>
          <p className={muted}>
            You&apos;re on {short(status.installed)}; the latest is {short(status.latest.sha)}.{" "}
            <a href={`${BLOG_MD_REPO}/compare/${status.installed}...${status.latest.sha}`} className="underline">
              See what&apos;s new
            </a>
            .
          </p>
        </div>
      );
    case "stuck":
      return (
        <div className="space-y-1">
          <p role="alert" className="text-sm">
            A newer version of blog-md came out on {when(status.latest.date)}, but this
            site still hasn&apos;t installed it. Your site is fine as it is; the update just
            needs a look.
          </p>
          <p className={muted}>
            Open your blog&apos;s repository on GitHub and check its <b>Issues</b> tab: the
            updater explains there what stopped it. If there&apos;s nothing, open{" "}
            <b>Actions → Update from blog-md</b> and click <b>Run workflow</b>. If you review
            updates as pull requests, merge the open &quot;Update from blog-md&quot; one.
          </p>
        </div>
      );
  }
}

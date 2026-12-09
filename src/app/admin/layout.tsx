import { redirect } from "next/navigation";
import { getViewerContext, getMfaStepUpRequired } from "@/lib/auth";
import { countUnreadContactMessages } from "@/lib/contact";
import { countModerationQueue } from "@/lib/moderation";
import { AdminNav } from "@/components/AdminNav";
import Link from "next/link";
import { pendingDatabaseUpdates } from "@/lib/schema-version";

// Guards every /admin route. Admits CONTRIBUTORS (authors + admins); readers go
// home, logged-out users to sign-in. This is the coarse gate — each admin-only
// page re-checks for admin via getAdminContext, and every /api/admin/* route
// re-checks independently. Authors only reach the dashboard + post editor.
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const viewer = await getViewerContext();
  if (!viewer) redirect("/login?next=/admin");
  if (!viewer.isAuthor) redirect("/");

  // If they have MFA enrolled but the session is still aal1, force the step-up
  // before any admin surface loads. (Users without a factor are unaffected.)
  if (await getMfaStepUpRequired()) redirect("/verify?next=/admin");

  // Persistent utility nav (admin-only; authors only manage their own posts).
  // Rendered here rather than on the dashboard so every admin surface —
  // editor included — keeps section navigation and the moderation/messages
  // badges in view; no pogo-sticking through /admin to switch sections.
  const [unreadMessages, moderationCount, dbUpdates] = viewer.isAdmin
    ? await Promise.all([
        countUnreadContactMessages(),
        countModerationQueue(),
        pendingDatabaseUpdates(),
      ])
    : [0, 0, 0];

  return (
    <>
      {/* The deployed code is newer than the database: a blog-md update
          brought migrations that haven't run (src/lib/schema-version.ts). */}
      {dbUpdates > 0 ? (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-(--border) px-4 py-3 text-sm"
        >
          <span>
            Your site was updated and needs a matching database update
            ({dbUpdates} {dbUpdates === 1 ? "change" : "changes"}).
          </span>
          <Link
            prefetch={false}
            href="/admin/updates"
            className="shrink-0 rounded-md bg-(--button-bg) px-3 py-1.5 font-medium text-(--button-fg)"
          >
            Update database
          </Link>
        </div>
      ) : null}
      {viewer.isAdmin ? (
        <AdminNav
          unreadMessages={unreadMessages}
          moderationCount={moderationCount}
          databaseUpdates={dbUpdates}
        />
      ) : null}
      {children}
    </>
  );
}

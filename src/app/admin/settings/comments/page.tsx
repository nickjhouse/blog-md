import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getAdminContext } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { getModerationTerms } from "@/lib/terms";
import { CommentsSettings } from "@/components/CommentsSettings";
import {
  getGoogleProviderState,
  getGoogleSignInSetting,
} from "@/lib/google-signin";

export const metadata: Metadata = { title: "Comments · Settings" };
export const dynamic = "force-dynamic";

export default async function CommentsSettingsPage() {
  if (!(await getAdminContext())) redirect("/admin");
  const [settings, terms, google, googleProvider] = await Promise.all([
    getSettings(),
    getModerationTerms(),
    getGoogleSignInSetting(),
    getGoogleProviderState({ fresh: true }),
  ]);
  return (
    <CommentsSettings
      settings={settings}
      terms={terms}
      google={{
        enabled: google.enabled ?? false,
        migrated: google.migrated,
        provider: googleProvider,
      }}
    />
  );
}

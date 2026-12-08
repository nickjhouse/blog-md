import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getAdminContext } from "@/lib/auth";
import { getSupabaseUrl } from "@/lib/supabase/env";
import { projectRefFromUrl } from "@/lib/setup/core";
import { SignInSettings } from "@/components/SignInSettings";
import {
  getGoogleProviderState,
  getGoogleSignInSetting,
} from "@/lib/google-signin";

export const metadata: Metadata = { title: "Sign-in · Settings" };
export const dynamic = "force-dynamic";

export default async function SignInSettingsPage() {
  if (!(await getAdminContext())) redirect("/admin");
  const [google, provider] = await Promise.all([
    getGoogleSignInSetting(),
    getGoogleProviderState({ fresh: true }),
  ]);
  return (
    <SignInSettings
      google={{ enabled: google.enabled ?? false, migrated: google.migrated, provider }}
      projectRef={projectRefFromUrl(getSupabaseUrl())}
    />
  );
}

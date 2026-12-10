import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getAdminContext } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { SocialLinksSettingsForm } from "@/components/SocialLinksSettingsForm";

export const metadata: Metadata = { title: "Social links · Settings" };
export const dynamic = "force-dynamic";

export default async function SocialLinksSettingsPage() {
  if (!(await getAdminContext())) redirect("/admin");

  const s = await getSettings();
  return <SocialLinksSettingsForm current={s.social_links} />;
}

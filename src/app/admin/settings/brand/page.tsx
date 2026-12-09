import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getAdminContext } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { resolveBrandIcon, resolveBrandIconDark } from "@/lib/brand";
import { getEffectiveTheme } from "@/lib/theme";
import { BrandMarkEditor } from "@/components/BrandMarkEditor";

export const metadata: Metadata = { title: "Brand mark · Settings" };
export const dynamic = "force-dynamic";

export default async function BrandSettingsPage() {
  if (!(await getAdminContext())) redirect("/admin");

  const settings = await getSettings();
  // Preview each swatch on the site's real page background for that mode
  // (defaults + any theme overrides), not on the admin's current mode.
  const lightBg = getEffectiveTheme(settings.theme_overrides, "light")["--background"];
  const darkBg = getEffectiveTheme(settings.theme_overrides, "dark")["--background"];
  return (
    <BrandMarkEditor
      currentUrl={resolveBrandIcon(settings)}
      currentDarkUrl={resolveBrandIconDark(settings)}
      isCustom={settings.brand_icon_path !== null}
      lightBg={lightBg}
      darkBg={darkBg}
    />
  );
}

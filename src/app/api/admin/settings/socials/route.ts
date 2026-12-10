import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin, parseJson } from "@/lib/route-guards";
import { updateSettings } from "@/lib/settings";
import { validateSiteSocials } from "@/lib/site-socials";
import { revalidateLayout } from "@/lib/revalidate";

export const dynamic = "force-dynamic";

// Replace the site's social profile links (footer icons). Admin-only. The body
// is the whole set: any field left empty or omitted is cleared (= hidden).
export async function PUT(req: NextRequest) {
  const gate = await requireAdmin();
  if (gate instanceof NextResponse) return gate;

  const result = validateSiteSocials(await parseJson(req));
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  const error = await updateSettings({ social_links: result.links });
  if (error) {
    const missing = error.code === "PGRST204" || error.code === "42703";
    return NextResponse.json(
      {
        error: missing
          ? "Run the latest database update (Admin → Updates) to enable social links."
          : "Save failed.",
      },
      { status: missing ? 409 : 500 },
    );
  }
  // The footer renders on every cached page.
  revalidateLayout();
  return NextResponse.json({ ok: true });
}

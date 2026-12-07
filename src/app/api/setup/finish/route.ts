import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-error";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPublicClient } from "@/lib/supabase/public";
import { validateFinishInput } from "@/lib/setup/core";
import { clearUnlockCookie, getSetupStatus, isUnlocked } from "@/lib/setup/status";

export const dynamic = "force-dynamic";

// POST /api/setup/finish — creates the first admin account, saves the blog's
// name/tagline/contact, and LOCKS /setup for good.
//
// The lock is claimed first, atomically (`setup_completed_at is null` → now()),
// so two simultaneous submissions can't both create an admin. If anything after
// the claim fails, the claim is released so the owner can try again.
export async function POST(req: NextRequest) {
  const status = await getSetupStatus();
  if (status.kind === "locked") return jsonError("Not found.", 404);
  if (status.kind !== "open" || status.schema !== "ready")
    return jsonError("Set up the database first.", 409);
  if (!(await isUnlocked()))
    return jsonError("Your setup session expired. Reload and enter the setup password again.", 401);

  const parsed = validateFinishInput(await req.json().catch(() => null));
  if (!parsed.ok) return jsonError(parsed.error, 400);
  const input = parsed.value;

  const admin = createAdminClient();

  const claim = await admin
    .from("site_settings")
    .update({ setup_completed_at: new Date().toISOString() })
    .eq("id", true)
    .is("setup_completed_at", null)
    .select("id");
  if (claim.error) {
    console.error("[setup] lock claim failed:", claim.error);
    return jsonError("Couldn't save to the database. Please try again.", 500);
  }
  if (!claim.data?.length) return jsonError("Setup was already completed.", 409);

  const release = async () => {
    await admin.from("site_settings").update({ setup_completed_at: null }).eq("id", true);
  };

  try {
    const userId = await createOrVerifyUser(input.email, input.password, input.username);
    if ("error" in userId) {
      await release();
      return jsonError(userId.error, 400);
    }

    // The on_auth_user_created trigger made the profile; upsert in case it
    // didn't (e.g. an older account), then grant admin.
    const profile = await admin
      .from("profiles")
      .upsert({ id: userId.id, display_name: input.username, role: "admin" }, { onConflict: "id" });
    if (profile.error) throw profile.error;

    const identity = await admin
      .from("site_settings")
      .update({
        site_name: input.siteName,
        site_description: input.siteDescription || null,
        contact_email: input.contactEmail || null,
      })
      .eq("id", true);
    if (identity.error) throw identity.error;
  } catch (e) {
    console.error("[setup] finish failed:", e);
    await release();
    return jsonError("Something went wrong creating your account. Please try again.", 500);
  }

  await clearUnlockCookie();
  // New name/tagline everywhere (layout, feeds, OG images).
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}

async function createOrVerifyUser(
  email: string,
  password: string,
  username: string,
): Promise<{ id: string } | { error: string }> {
  const admin = createAdminClient();
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true, // the owner is right here — no confirmation email
    user_metadata: { username },
  });
  if (created.data.user) return { id: created.data.user.id };

  // Already signed up through /signup before running setup? Accept that
  // account only if they prove it's theirs with its password.
  const msg = created.error?.message ?? "";
  if (/already (been )?registered|already exists/i.test(msg)) {
    const signIn = await createPublicClient().auth.signInWithPassword({ email, password });
    if (signIn.data.user) return { id: signIn.data.user.id };
    return {
      error: "An account with that email already exists, and that password doesn't match it.",
    };
  }
  console.error("[setup] createUser failed:", created.error);
  return { error: `Supabase couldn't create the account: ${msg || "unknown error"}` };
}

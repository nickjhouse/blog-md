import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/route-guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings, updateSettings } from "@/lib/settings";
import { BRAND_BUCKET } from "@/lib/brand";
import { validateSvgUpload, MAX_SVG_BYTES } from "@/lib/svg-sanitize";
import { revalidateLayout } from "@/lib/revalidate";

export const dynamic = "force-dynamic";

// PostgREST / Postgres codes meaning "that column isn't there".
const MISSING_COLUMN = new Set(["PGRST204", "42703"]);

const MAX_PNG_BYTES = 150_000; // 150 KB
// Storage keys for each variant. The dark mark is optional.
const KEYS = {
  light: { svg: "icon.svg", png: "icon.png" },
  dark: { svg: "icon-dark.svg", png: "icon-dark.png" },
} as const;
type Variant = keyof typeof KEYS;

function parseVariant(value: unknown): Variant | null {
  if (value === null || value === undefined || value === "" || value === "light") {
    return "light";
  }
  return value === "dark" ? "dark" : null;
}

// First 8 bytes of every PNG file.
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isPng(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  return PNG_SIGNATURE.every((b, i) => bytes[i] === b);
}

// Upload a new brand mark (SVG or PNG). Admin-only. Form field `variant=dark`
// uploads the optional dark-mode version instead of the main (light) mark. The file is validated +
// (for SVG) sanitized server-side BEFORE it touches storage — uploads
// deliberately route through here rather than going browser-direct.
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if (gate instanceof NextResponse) return gate;

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }
  const variant = parseVariant(form?.get("variant"));
  if (!variant) {
    return NextResponse.json({ error: "Unknown variant." }, { status: 400 });
  }
  const keys = KEYS[variant];

  const buf = new Uint8Array(await file.arrayBuffer());
  const type = file.type;

  let key: string;
  let body: Uint8Array | string;
  let contentType: string;

  if (type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
    if (buf.byteLength > MAX_SVG_BYTES) {
      return NextResponse.json({ error: "SVG is too large (max 100 KB)." }, { status: 400 });
    }
    const result = validateSvgUpload(new TextDecoder().decode(buf));
    if (!result.ok) {
      return NextResponse.json({ error: result.reason }, { status: 400 });
    }
    key = keys.svg;
    body = result.svg;
    contentType = "image/svg+xml";
  } else if (type === "image/png" || file.name.toLowerCase().endsWith(".png")) {
    if (buf.byteLength > MAX_PNG_BYTES) {
      return NextResponse.json({ error: "PNG is too large (max 150 KB)." }, { status: 400 });
    }
    if (!isPng(buf)) {
      return NextResponse.json({ error: "File is not a valid PNG." }, { status: 400 });
    }
    key = keys.png;
    body = buf;
    contentType = "image/png";
  } else {
    return NextResponse.json(
      { error: "Unsupported file type. Upload an SVG or PNG." },
      { status: 400 },
    );
  }

  const supabase = createAdminClient();
  const { error: upErr } = await supabase.storage
    .from(BRAND_BUCKET)
    .upload(key, body, { contentType, upsert: true });
  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 500 });
  }

  // Remove the other format's file so a stale one isn't served after a switch.
  const otherKey = key === keys.svg ? keys.png : keys.svg;
  await supabase.storage.from(BRAND_BUCKET).remove([otherKey]);

  const current = await getSettings();
  const patch =
    variant === "dark"
      ? { brand_icon_dark_path: key }
      : { brand_icon_path: key };
  const updErr = await updateSettings({
    ...patch,
    brand_icon_version: current.brand_icon_version + 1,
  });
  if (updErr) {
    // Don't leave a file in storage that no setting points at.
    if (variant === "dark") await supabase.storage.from(BRAND_BUCKET).remove([key]);
    return NextResponse.json(
      {
        error:
          variant === "dark" && MISSING_COLUMN.has(updErr.code ?? "")
            ? "Your database needs an update before it can store a dark mark. Go to Admin → Updates and run the database update, then try again."
            : updErr.message,
      },
      { status: 500 },
    );
  }

  // The brand mark renders in the header/footer of every cached page.
  revalidateLayout();
  return NextResponse.json({ ok: true });
}

// Reset to the committed default mark. Admin-only. Clears both the light and
// dark marks (the resolver falls back to /public) and bumps the version so
// caches refresh. `?variant=dark` removes only the dark version.
export async function DELETE(req: NextRequest) {
  const gate = await requireAdmin();
  if (gate instanceof NextResponse) return gate;

  const darkOnly = req.nextUrl.searchParams.get("variant") === "dark";
  const supabase = createAdminClient();
  await supabase.storage
    .from(BRAND_BUCKET)
    .remove(
      darkOnly
        ? [KEYS.dark.svg, KEYS.dark.png]
        : [KEYS.light.svg, KEYS.light.png, KEYS.dark.svg, KEYS.dark.png],
    );

  const current = await getSettings();
  const version = current.brand_icon_version + 1;
  // Only touch brand_icon_dark_path when it's set: on a database that hasn't
  // had the 0013 update yet the column doesn't exist, and a full reset must
  // still work there.
  const err = await updateSettings(
    darkOnly
      ? { brand_icon_dark_path: null, brand_icon_version: version }
      : current.brand_icon_dark_path !== null
        ? { brand_icon_path: null, brand_icon_dark_path: null, brand_icon_version: version }
        : { brand_icon_path: null, brand_icon_version: version },
  );
  if (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }

  // Reverting the mark also changes the chrome on every cached page.
  revalidateLayout();
  return NextResponse.json({ ok: true });
}

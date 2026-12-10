import { NextResponse, type NextRequest } from "next/server";
import { getViewerContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  AVATAR_BUCKET,
  MAX_AVATAR_BYTES,
  isMissingBucket,
  sniffAvatarType,
} from "@/lib/avatar-upload";

export const dynamic = "force-dynamic";

// Upload the signed-in user's avatar. The profile page used to upload straight
// from the browser to Supabase Storage, but when Storage rejects a request its
// error response has no CORS headers, so the browser only reports a bare
// "NetworkError" / "Failed to fetch" and the real reason is lost. Going through
// here keeps the request same-origin and returns Storage's actual message.
//
// The file is the cropped image the page produces (WebP), checked by its bytes.
// It's stored under the caller's own folder ({userId}/…), the same layout the
// "avatars owner write" policy expects, so nothing else changes. Light on CPU:
// no image work happens here, only a byte check and a pass-through upload.
export async function POST(req: NextRequest) {
  const viewer = await getViewerContext();
  if (!viewer) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided." }, { status: 400 });
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return NextResponse.json({ error: "Image is too large (max 1 MB)." }, { status: 400 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffAvatarType(bytes);
  if (!type) {
    return NextResponse.json(
      { error: "Unsupported image. Choose a PNG, JPEG, WebP or SVG file." },
      { status: 400 },
    );
  }

  const folder = viewer.userId;
  const path = `${folder}/${crypto.randomUUID()}.${type.ext}`;
  const db = createAdminClient();
  const upload = () =>
    db.storage.from(AVATAR_BUCKET).upload(path, bytes, {
      contentType: type.contentType,
      cacheControl: "31536000",
      upsert: false,
    });

  let { error } = await upload();
  // Sites whose database setup predates the avatars bucket (or where it was
  // deleted) get it created on first use, public like the setup creates it.
  if (error && isMissingBucket(error.message)) {
    const { error: createErr } = await db.storage.createBucket(AVATAR_BUCKET, {
      public: true,
    });
    if (!createErr || /already exists/i.test(createErr.message)) {
      ({ error } = await upload());
    }
  }
  if (error) {
    return NextResponse.json({ error: `Upload failed: ${error.message}` }, { status: 500 });
  }

  const { data } = db.storage.from(AVATAR_BUCKET).getPublicUrl(path);
  return NextResponse.json({ url: data.publicUrl, path });
}

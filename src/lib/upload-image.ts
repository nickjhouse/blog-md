import { createClient } from "@/lib/supabase/client";
import { MEDIA_BUCKET } from "@/lib/media-url";
import { svgDimensions } from "@/lib/svg-size";
import { storageName } from "@/lib/media-name";
import { readSvgMeta, rememberSvgMeta, type SvgMeta } from "@/lib/svg-meta";

// Client-side image upload, shared by the editor and the Media Library.
// Downscales rasters to WebP ≤maxWidth, uploads to the post-images bucket with
// an immutable cache header, and records metadata in the media table. For SVGs
// it also reads the file's own <desc>/<title> and source credit (svg-meta.ts),
// stores the text as the library item's alt, and remembers both for the editor.

async function downscale(
  file: File,
  maxWidth = 1600,
  quality = 0.85,
): Promise<{ file: File; width: number | null; height: number | null }> {
  if (isSvg(file)) {
    // No bitmap to measure — read the size from the SVG's own attributes so
    // posts can reserve its space (no layout jump when it loads).
    const dim = svgDimensions(await file.text().catch(() => ""));
    return { file, width: dim?.width ?? null, height: dim?.height ?? null };
  }
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    return { file, width: null, height: null };
  }
  try {
    const bitmap = await createImageBitmap(file);
    const ow = bitmap.width;
    const oh = bitmap.height;
    if (ow <= maxWidth) {
      bitmap.close?.();
      return { file, width: ow, height: oh };
    }
    const w = maxWidth;
    const h = Math.round((oh * maxWidth) / ow);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close?.();
      return { file, width: ow, height: oh };
    }
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((res) =>
      canvas.toBlob(res, "image/webp", quality),
    );
    if (!blob || blob.size >= file.size) {
      return { file, width: ow, height: oh };
    }
    const base = file.name.replace(/\.[^.]+$/, "");
    return {
      file: new File([blob], `${base}.webp`, { type: "image/webp" }),
      width: w,
      height: h,
    };
  } catch {
    return { file, width: null, height: null };
  }
}

export type Uploaded = { url: string; path: string; alt: string | null };

function isSvg(file: File): boolean {
  return file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
}

export async function uploadImage(file: File): Promise<Uploaded> {
  const supabase = createClient();
  // Read before anything else touches the file: the raw text still has its
  // <metadata> block.
  const meta: SvgMeta | null = isSvg(file)
    ? readSvgMeta(await file.text().catch(() => ""))
    : null;
  const { file: optimized, width, height } = await downscale(file);
  // Readable name + random tag, e.g. "harbour-light-3f9a2c1b.webp" (media-name.ts).
  const path = storageName(optimized.name);
  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(path, optimized, {
      cacheControl: "31536000",
      upsert: false,
      contentType: optimized.type,
    });
  if (error) throw new Error(error.message);
  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);

  // Record metadata (best-effort; the file is the source of truth).
  await fetch("/api/admin/media", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path,
      size_bytes: optimized.size,
      content_type: optimized.type,
      width,
      height,
      alt: meta?.alt || null,
    }),
  }).catch(() => {});

  if (meta) rememberSvgMeta(data.publicUrl, meta);
  return { url: data.publicUrl, path, alt: meta?.alt || null };
}

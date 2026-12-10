// Avatar uploads: what the server accepts. The profile page crops the picked
// image (raster or SVG) in the browser and sends a small WebP, so only raster
// formats are stored, never the original file. That keeps SVG avatars safe
// (nothing scriptable lands in the public avatars bucket) without a sanitizer.

export const AVATAR_BUCKET = "avatars";
export const MAX_AVATAR_BYTES = 1_000_000; // 1 MB; a 400px WebP is ~20–60 KB.

export type AvatarType = { contentType: string; ext: string };

const startsWith = (b: Uint8Array, sig: number[], at = 0) =>
  b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v);

/** The image type from the file's first bytes, or null if it isn't one we store. */
export function sniffAvatarType(bytes: Uint8Array): AvatarType | null {
  // "RIFF" .... "WEBP"
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return { contentType: "image/webp", ext: "webp" };
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { contentType: "image/png", ext: "png" };
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return { contentType: "image/jpeg", ext: "jpg" };
  }
  return null;
}

/** Storage error messages that mean the avatars bucket doesn't exist yet. */
export function isMissingBucket(message: string | undefined): boolean {
  return /bucket not found/i.test(message ?? "");
}

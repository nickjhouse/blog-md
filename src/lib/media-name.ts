// Storage names for uploaded media: the original file name, cleaned up, plus a
// short random tag, e.g. "Harbour at Dawn (light).PNG" → "harbour-at-dawn-light-3f9a2c1b.png".
//
// - Readable names are a small plus for image search, and keep "-light" /
//   "-dark" so pairs can be matched again later from the Media Library.
// - The random tag keeps every name unique, so an upload never overwrites
//   another file and files can still be cached as immutable for a year.
// - Only lowercase a–z, 0–9 and dashes survive, so names are safe in URLs,
//   Markdown and the light/dark `#dark=` syntax (themed-image.ts).
//
// Files uploaded before this kept their random UUID names; displayName() and
// pairing just treat those as unpaired.

import { pairByName } from "@/lib/themed-image";

const MAX_STEM = 60;
const TAG = /-[0-9a-f]{8}$/;

function slugify(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // accents: é → e
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Cap the length at a dash, keeping a trailing -light / -dark.
function capStem(stem: string): string {
  if (stem.length <= MAX_STEM) return stem;
  const m = stem.match(/-(light|dark)$/);
  const suffix = m ? m[0] : "";
  const room = MAX_STEM - suffix.length;
  let base = stem.slice(0, stem.length - suffix.length).slice(0, room);
  const dash = base.lastIndexOf("-");
  if (dash > room * 0.5) base = base.slice(0, dash);
  return base.replace(/-+$/, "") + suffix;
}

function randomTag(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function storageName(fileName: string, tag: string = randomTag()): string {
  const dot = fileName.lastIndexOf(".");
  const rawExt = dot > 0 ? fileName.slice(dot + 1).toLowerCase() : "";
  const ext = /^[a-z0-9]{1,5}$/.test(rawExt) ? rawExt : "bin";
  // Drop a tag-shaped ending so re-uploading a downloaded file doesn't stack tags.
  const stem = capStem(slugify(dot > 0 ? fileName.slice(0, dot) : fileName).replace(TAG, "")) || "image";
  return `${stem}-${tag}.${ext}`;
}

// The readable part of a stored name ("harbour-at-dawn-light.png"), or null for
// older files stored under a bare UUID.
export function displayName(path: string): string | null {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  if (!TAG.test(stem) || /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(stem)) return null;
  return stem.replace(TAG, "") + (dot > 0 ? name.slice(dot) : "");
}

// For a stored file named like "map-light-…" / "map-dark-…", its partner in
// `paths`, and which of the two is the light one.
export function findPartner(
  path: string,
  paths: string[],
): { light: string; dark: string } | null {
  const me = displayName(path);
  if (!me) return null;
  for (const other of paths) {
    if (other === path) continue;
    const them = displayName(other);
    if (!them) continue;
    const pair = pairByName(me, them);
    if (pair) return pair.light === 0 ? { light: path, dark: other } : { light: other, dark: path };
  }
  return null;
}

// Light/dark image pairs in post markdown.
//
//   ![Track map](https://…/post-images/abc.svg#dark=def.svg)
//
// renders BOTH images; CSS in globals.css hides whichever doesn't match the
// active theme (the `dark` class the toggle puts on <html>), so the picture
// flips the moment a reader toggles — not just when their OS setting changes.
// The value after `#dark=` is either a full http(s) URL or a bare filename,
// which is resolved against the light image's folder (so two uploads in the
// same Media Library bucket just need the dark file's name).
//
// Pure and dependency-free: used by the markdown pipeline (server), the media
// usage/dimension scan, and the editor's image picker (client).

export const DARK_MARKER = "#dark=";

// A bare (relative) filename/path: safe URL characters only, no scheme, and not
// protocol-relative ("//host/…").
const BARE = /^[A-Za-z0-9._~%/-]+$/;

export function splitThemedSrc(
  src: string,
): { light: string; dark: string } | null {
  const i = src.indexOf(DARK_MARKER);
  if (i <= 0) return null;
  const light = src.slice(0, i);
  const raw = src.slice(i + DARK_MARKER.length).trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return { light, dark: raw };
  if (!BARE.test(raw) || raw.startsWith("//")) return null;
  if (raw.startsWith("/")) return { light, dark: raw }; // site-absolute
  const base = light.split(/[?#]/)[0];
  return { light, dark: base.slice(0, base.lastIndexOf("/") + 1) + raw };
}

// Markdown for a pair. When both files live in the same folder (always true for
// Media Library uploads) the dark one is written as just its filename.
export function themedImageMarkdown(
  alt: string,
  light: string,
  dark: string,
): string {
  const dir = (u: string) => u.slice(0, u.lastIndexOf("/") + 1);
  const darkRef =
    dir(light) && dir(light) === dir(dark) && !/[?#]/.test(dark)
      ? dark.slice(dir(dark).length)
      : dark;
  return `![${alt}](${light}${DARK_MARKER}${darkRef})`;
}

// Given two picked files' names, decide which is the light one and which the
// dark one, by a `-light` / `-dark` (or `_light`, ` dark`, `.dark`) suffix
// before the extension with the rest of the name matching. Returns null when
// they don't form such a pair.
export function pairByName(
  a: string,
  b: string,
): { light: 0 | 1; dark: 0 | 1 } | null {
  const parse = (name: string) => {
    const stem = name.replace(/\.[^./]+$/, "");
    const m = stem.match(/^(.*?)[-_. ](light|dark)$/i);
    return m ? { base: m[1].toLowerCase(), mode: m[2].toLowerCase() } : null;
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb || pa.base !== pb.base || pa.mode === pb.mode) return null;
  return pa.mode === "light" ? { light: 0, dark: 1 } : { light: 1, dark: 0 };
}

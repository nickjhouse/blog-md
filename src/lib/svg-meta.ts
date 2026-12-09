// Accessible text and source credit read from an SVG's own metadata, used to
// pre-fill the editor's image details when an SVG is uploaded or picked.
//
//   alt text ← Iptc4xmpCore:AltTextAccessibility in <metadata>, else <desc>,
//              else <title>
//   caption  ← dc:description inside <metadata>
//   credit   ← dc:source inside <metadata> (offered behind an opt-in checkbox;
//              dc:creator is ignored)
//
// XMP keeps text fields in a language container (rdf:Alt > rdf:li xml:lang=…):
// the xml:lang="x-default" entry is used if there is one, otherwise the first.
// Plain text directly inside the element works too.
//
// This reads the raw file text, before any sanitizing: cleaners such as
// stripEditorCruft() in svg-sanitize.ts drop <metadata> entirely. Everything
// returned is plain text: markup is stripped, entities decoded, whitespace
// collapsed and the length capped. It's only ever used as a form value and
// then escaped like anything typed by hand.
//
// Regex-based on purpose, with no DOMParser, so it's unit-testable in Node and
// works the same anywhere.

export const SVG_ALT_MAX = 300;
export const SVG_CREDIT_MAX = 200;
export const SVG_CAPTION_MAX = 300;

export type SvgMeta = { alt: string; caption: string; credit: string };

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

// Cut at a word boundary and add an ellipsis when over `max` characters.
function cap(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "")}…`;
}

export function svgPlainText(fragment: string, max: number): string {
  const text = fragment
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inner: string) =>
      inner.replace(/&/g, "&amp;").replace(/</g, "&lt;"),
    )
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ");
  // Decode after stripping, so an encoded "&lt;b&gt;" stays literal text. Then
  // drop control characters and collapse whitespace.
  const clean = decodeEntities(text)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cap(clean, max);
}

// Inner text of the first <name>…</name> (any namespace prefix allowed when
// `prefixed`), or "" if absent.
function firstElement(svg: string, name: string, prefixed = false): string {
  const tag = prefixed ? `[\\w.-]+:${name}` : name;
  const m = new RegExp(`<(${tag})\\b[^>]*?(?:/>|>([\\s\\S]*?)</\\1\\s*>)`, "i").exec(svg);
  return m?.[2] ?? "";
}

// Inner text of an XMP element given by its exact qualified name (case
// matters: dc:description is not rdf:Description). When it holds a language
// container, pick the x-default entry, else the first.
function xmpText(metadata: string, qname: string): string {
  const q = qname.replace(/[.]/g, "\\.");
  const m = new RegExp(`<(${q})\\b[^>]*?(?:/>|>([\\s\\S]*?)</\\1\\s*>)`).exec(metadata);
  const inner = m?.[2] ?? "";
  const items = [...inner.matchAll(/<rdf:li\b([^>]*)>([\s\S]*?)<\/rdf:li\s*>/g)];
  if (items.length === 0) return inner;
  const def = items.find((li) => /xml:lang\s*=\s*["']x-default["']/i.test(li[1]));
  return (def ?? items[0])[2];
}

export function readSvgMeta(svgText: string): SvgMeta {
  // Comments could hide a fake <desc>; ignore them throughout.
  const svg = svgText.replace(/<!--[\s\S]*?-->/g, "");
  const metadata = firstElement(svg, "metadata");
  const alt =
    svgPlainText(xmpText(metadata, "Iptc4xmpCore:AltTextAccessibility"), SVG_ALT_MAX) ||
    svgPlainText(firstElement(svg, "desc"), SVG_ALT_MAX) ||
    svgPlainText(firstElement(svg, "title"), SVG_ALT_MAX);
  const caption = svgPlainText(xmpText(metadata, "dc:description"), SVG_CAPTION_MAX);
  const credit = metadata ? svgPlainText(firstElement(metadata, "source", true), SVG_CREDIT_MAX) : "";
  return { alt, caption, credit };
}

export function isSvgUrl(url: string): boolean {
  return /\.svg(?:[?#]|$)/i.test(url);
}

// Metadata read at upload time, keyed by the uploaded file's URL, so the editor
// doesn't have to fetch a file it has just read. Files picked from the library
// are fetched instead (see loadSvgMeta).
const uploaded = new Map<string, SvgMeta>();

export function rememberSvgMeta(url: string, meta: SvgMeta) {
  uploaded.set(url, meta);
}

export async function loadSvgMeta(url: string): Promise<SvgMeta | null> {
  const known = uploaded.get(url);
  if (known) return known;
  if (!isSvgUrl(url)) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const meta = readSvgMeta(await res.text());
    uploaded.set(url, meta);
    return meta;
  } catch {
    return null;
  }
}

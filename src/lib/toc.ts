import { slugify } from "@/lib/slug";

// Table-of-contents extraction. Runs at render over stored body_html, so it
// works for every post regardless of when it was saved (no migration/re-save):
// it ensures each h2/h3 has a unique, slugified id and returns the heading list.

export type TocItem = { id: string; text: string; level: 2 | 3 };

// Decode in ONE pass with a single regex: every entity is replaced exactly
// once, so an author's literal "&lt;" (stored as "&amp;lt;" or "&#x26;lt;")
// stays "&lt;" — sequential .replace() calls would double-decode it.
// Numeric references matter because rehype-stringify encodes "&" in heading
// text as "&#x26;", not "&amp;".
const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

const fromCodePoint = (cp: number, raw: string): string =>
  Number.isInteger(cp) && cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)
    ? String.fromCodePoint(cp)
    : raw;

const decodeEntities = (s: string): string =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (raw, body: string) => {
      if (body[0] === "#") {
        const hex = body[1] === "x" || body[1] === "X";
        return fromCodePoint(parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10), raw);
      }
      return NAMED[body] ?? raw;
    })
    .trim();

export function buildToc(html: string): { html: string; toc: TocItem[] } {
  const toc: TocItem[] = [];
  const used = new Set<string>();
  const unique = (base: string): string => {
    const root = base || "section";
    let candidate = root;
    let n = 2;
    while (used.has(candidate)) candidate = `${root}-${n++}`;
    used.add(candidate);
    return candidate;
  };

  const out = html.replace(
    /<h([23])([^>]*)>([\s\S]*?)<\/h\1>/g,
    (match, lvl: string, attrs: string, inner: string) => {
      const text = decodeEntities(inner);
      if (!text) return match;
      const level = (lvl === "3" ? 3 : 2) as 2 | 3;

      const existing = attrs.match(/\sid="([^"]+)"/);
      let id: string;
      let newAttrs = attrs;
      if (existing) {
        // De-dupe explicit ids too: two headings hand-authored with the same
        // id would otherwise produce a TOC where both entries jump to the
        // first one. First occurrence keeps the id; later ones get -2, -3…
        if (used.has(existing[1])) {
          id = unique(existing[1]);
          newAttrs = attrs.replace(/\sid="[^"]*"/, ` id="${id}"`);
        } else {
          id = existing[1];
          used.add(id);
        }
      } else {
        id = unique(slugify(text));
        newAttrs = `${attrs} id="${id}"`;
      }
      toc.push({ id, text, level });
      return `<h${lvl}${newAttrs}>${inner}</h${lvl}>`;
    },
  );

  return { html: out, toc };
}

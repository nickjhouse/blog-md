// ============================================================================
// SVG upload validator for the brand mark editor.
//
// Strategy: STRIP KNOWN-HARMLESS EXTRAS, then ALLOWLIST + REJECT.
//   1. stripEditorCruft() removes things design tools (Inkscape, Illustrator,
//      Figma, Sketch) add that do nothing in a browser: <metadata> blocks,
//      sodipodi:/inkscape: elements and attributes, their xmlns declarations,
//      and a plain external DOCTYPE. This is removal only, by text, with no
//      parse/serialize round-trip; everything else keeps its exact bytes (SVG
//      attribute case like `viewBox` is preserved).
//   2. The strict validator then runs on the RESULT. It is the only gate: if
//      a removal ever glued fragments into something risky (e.g.
//      `<scr<metadata/>ipt>`), the validator sees and rejects it.
// Zero dependencies → runs in the Cloudflare Workers runtime (no jsdom), and
// is fully unit-testable.
//
// Threat model: the mark is rendered via <img> (a non-scripting context), but
// the file is also reachable at its public storage URL, where a direct
// navigation could execute embedded script in the storage origin. We block
// scripts, event handlers, foreign content, external references, and dangerous
// URI schemes so the stored file is inert no matter how it's loaded.
// ============================================================================

export const MAX_SVG_BYTES = 100_000; // 100 KB

// Elements an icon legitimately needs. Anything else (script, foreignObject,
// image, a, iframe, animate/SMIL, style, ...) is rejected by omission.
const ALLOWED_ELEMENTS = new Set([
  "svg",
  "g",
  "defs",
  "title",
  "desc",
  "symbol",
  "use",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "lineargradient",
  "radialgradient",
  "stop",
  "clippath",
  "mask",
  "pattern",
  // <style> blocks (Illustrator writes `.st0{fill:#fff}`). @import and
  // external url() are rejected below, so CSS can't fetch anything.
  "style",
  // Filter primitives (Figma/Sketch drop shadows and blurs). feImage, the one
  // that loads an image, is left out.
  "filter",
  "feblend",
  "fecolormatrix",
  "fecomponenttransfer",
  "fefunca",
  "fefuncb",
  "fefuncg",
  "fefuncr",
  "fecomposite",
  "feflood",
  "fegaussianblur",
  "femerge",
  "femergenode",
  "femorphology",
  "feoffset",
]);

// Namespace prefixes whose elements/attributes are editor bookkeeping only.
const EDITOR_PREFIXES = "sodipodi|inkscape|rdf|cc|dc|sketch|serif|figma";

// Remove harmless editor additions. Removal only — see the header comment.
// Exported for tests.
export function stripEditorCruft(svg: string): string {
  let out = svg;
  // <metadata>…</metadata> (RDF/Creative Commons blocks) or <metadata/>.
  out = out.replace(/<\s*(?:[a-z]+:)?metadata\b[^>]*\/\s*>/gi, "");
  out = out.replace(
    /<\s*((?:[a-z]+:)?metadata)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    "",
  );
  // Editor-namespace elements: paired (e.g. <sodipodi:namedview>…</…>) first,
  // then self-closing, then any stray open/close tags.
  const pre = `(?:${EDITOR_PREFIXES})`;
  out = out.replace(
    new RegExp(`<\\s*(${pre}:[a-z0-9_-]+)\\b[^>]*[^/]>[\\s\\S]*?<\\s*\\/\\s*\\1\\s*>`, "gi"),
    "",
  );
  out = out.replace(new RegExp(`<\\s*\\/?\\s*${pre}:[a-z0-9_-]+\\b[^>]*>`, "gi"), "");
  // Editor-namespace attributes and their xmlns declarations.
  out = out.replace(
    new RegExp(`\\s(?:xmlns:)?${pre}(?::[a-z0-9_.-]+)?\\s*=\\s*("[^"]*"|'[^']*')`, "gi"),
    "",
  );
  // A plain external DOCTYPE (Illustrator's `<!DOCTYPE svg PUBLIC …>`). One
  // with an internal subset `[ … ]` (entities) is left in and rejected.
  out = out.replace(/<!DOCTYPE\s+svg\b[^>[]*>/i, "");
  return out;
}

export type SvgValidation =
  | { ok: true; svg: string }
  | { ok: false; reason: string };

function fail(reason: string): SvgValidation {
  return { ok: false, reason };
}

// Validate an uploaded SVG. Returns the cleaned bytes (editor extras removed,
// see stripEditorCruft) on success.
export function validateSvgUpload(input: string): SvgValidation {
  const svg = stripEditorCruft(input.trim()).trim();

  if (svg.length === 0) return fail("File is empty.");
  if (Buffer.byteLength(svg, "utf8") > MAX_SVG_BYTES) {
    return fail("SVG is too large (max 100 KB).");
  }

  // Analyze a copy with comments removed so commented-out markup neither hides
  // nor triggers false matches. (Stored output keeps the original bytes.)
  const scan = svg.replace(/<!--[\s\S]*?-->/g, "");

  // Block DOCTYPE / entity declarations (XXE + billion-laughs) and CDATA.
  const lower = scan.toLowerCase();
  if (lower.includes("<!doctype")) return fail("DOCTYPE is not allowed.");
  if (lower.includes("<!entity")) return fail("Entity declarations are not allowed.");
  if (lower.includes("<![cdata[")) return fail("CDATA sections are not allowed.");

  // Allow only a single leading <?xml …?> processing instruction; reject others.
  const withoutXmlDecl = scan.replace(/^\s*<\?xml[^>]*\?>/i, "");
  if (/<\?/.test(withoutXmlDecl)) {
    return fail("Processing instructions are not allowed.");
  }

  // Must actually be an SVG document.
  if (!/^\s*(?:<\?xml[^>]*\?>\s*)?<\s*svg[\s>]/i.test(scan)) {
    return fail("File does not start with an <svg> element.");
  }

  // Every element name must be on the allowlist (namespace prefix stripped).
  const tagRe = /<\s*\/?\s*([a-zA-Z][a-zA-Z0-9:_-]*)/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(scan)) !== null) {
    const raw = m[1].toLowerCase();
    const name = raw.includes(":") ? raw.slice(raw.indexOf(":") + 1) : raw;
    if (!ALLOWED_ELEMENTS.has(name)) {
      return fail(`Disallowed element: <${m[1]}>.`);
    }
  }

  // No event handlers (onload, onclick, …).
  if (/(?:^|\s)on[a-z]+\s*=/i.test(scan)) {
    return fail("Inline event handlers are not allowed.");
  }

  // Inline style="" and <style> are allowed (Inkscape writes style="fill:…",
  // Illustrator writes .st0 classes) but may not pull anything in: @import and
  // legacy IE expression() are rejected here, and url() must be a local
  // #fragment (checked below, across the whole file).
  if (/@import/i.test(scan)) return fail("CSS @import is not allowed.");
  if (/expression\s*\(/i.test(scan)) return fail("CSS expression() is not allowed.");
  // CSS escapes (\75 rl( = url() could hide a url() from the check below.
  if (/<\s*style\b[\s\S]*\\/i.test(scan) || /\bstyle\s*=\s*("|')[^"']*\\/i.test(scan)) {
    return fail("Escaped characters in CSS are not allowed.");
  }

  // No dangerous URI schemes anywhere.
  if (/javascript:/i.test(scan)) return fail("javascript: URIs are not allowed.");
  if (/\bdata:/i.test(scan)) return fail("data: URIs are not allowed.");

  // href / xlink:href must be local fragment refs only (e.g. url(#grad)).
  const hrefRe = /\b(?:xlink:)?href\s*=\s*("|')(.*?)\1/gi;
  while ((m = hrefRe.exec(scan)) !== null) {
    if (!m[2].trim().startsWith("#")) {
      return fail("External href references are not allowed.");
    }
  }
  // Unquoted href is rejected outright (can't be reliably bounded).
  if (/\b(?:xlink:)?href\s*=\s*[^"'\s>]/i.test(scan)) {
    return fail("Malformed href reference.");
  }

  // url(...) must reference a local fragment only.
  const urlRe = /url\(\s*('|")?\s*([^)'"]*)/gi;
  while ((m = urlRe.exec(scan)) !== null) {
    if (!m[2].trim().startsWith("#")) {
      return fail("External url() references are not allowed.");
    }
  }

  // Quality gate: an icon must have a viewBox so it scales at any size.
  if (!/\bviewBox\s*=/.test(scan)) {
    return fail("SVG must include a viewBox.");
  }

  return { ok: true, svg };
}

// Captions, photo credits, galleries and tap-to-expand for post images.
//
// Captions and credits ride in the standard Markdown image title, so posts stay
// portable (anywhere else the title is just a tooltip):
//
//   ![Alt text](photo.jpg "The harbour at dawn | Photo: Jane Doe")
//
// Everything before the first "|" is the caption; everything after it is the
// credit, shown smaller and muted. A title of just "| Photo: Jane Doe" is a
// credit with no caption.
//
// Galleries are a fenced block of images. Elsewhere (GitHub, other Markdown
// tools, RSS) the fences read as plain text lines and the images as images:
//
//   :::gallery
//   ![One](a.jpg "First caption")
//   ![Two](b.jpg)
//   :::
//
// All of this runs as rehype steps AFTER rehype-sanitize (see markdown.ts): the
// sanitizer has already vetted every src and dropped anything unsafe, and these
// steps only rearrange those vetted <img>s into fixed, known-safe structure
// (figure / figcaption / span / a with the img's own src) with classes chosen
// here. Authors still can't set classes or attributes of their own.
//
// Pure and dependency-free so the editor (client) can use the Markdown helpers.

import { splitThemedSrc, themedImageMarkdown } from "@/lib/themed-image";

export type HastNode = {
  type?: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

// ---------------------------------------------------------------------------
// Caption / credit
// ---------------------------------------------------------------------------

export function splitCaption(title: string): { caption: string; credit: string } {
  const i = title.indexOf("|");
  if (i === -1) return { caption: title.trim(), credit: "" };
  return { caption: title.slice(0, i).trim(), credit: title.slice(i + 1).trim() };
}

// A bare name typed into the editor's Credit field ("Jane Doe") reads better as
// "Photo: Jane Doe". Anything that already carries a label ("Image: NASA",
// "Source: …", "© Getty", "Photo by …") is kept as typed.
export function normalizeCredit(credit: string): string {
  const c = credit.trim();
  if (!c) return "";
  if (c.includes(":") || c.startsWith("©") || /^(photo|image|picture|courtesy|via|source|credit)\b/i.test(c))
    return c;
  return `Photo: ${c}`;
}

// The Markdown title for a caption + credit pair ("" when both are empty).
export function captionTitle(caption: string, credit: string): string {
  const clean = (s: string) => s.replace(/\s+/g, " ").replace(/\|/g, "/").trim();
  const cap = clean(caption);
  const cred = clean(normalizeCredit(credit));
  if (!cap && !cred) return "";
  return cred ? (cap ? `${cap} | ${cred}` : `| ${cred}`) : cap;
}

export type ImageSpec = {
  url: string;
  dark?: string;
  alt?: string;
  caption?: string;
  credit?: string;
};

// One image line: `![alt](url "caption | credit")`, or a light/dark pair.
export function imageMarkdown(img: ImageSpec): string {
  const alt = (img.alt ?? "").replace(/\s+/g, " ").replace(/[[\]]/g, "").trim();
  const base = img.dark
    ? themedImageMarkdown(alt, img.url, img.dark)
    : `![${alt}](${img.url})`;
  const title = captionTitle(img.caption ?? "", img.credit ?? "");
  if (!title) return base;
  const quoted = title.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `${base.slice(0, -1)} "${quoted}")`;
}

export function galleryMarkdown(images: ImageSpec[]): string {
  return [":::gallery", ...images.map(imageMarkdown), ":::"].join("\n");
}

// ---------------------------------------------------------------------------
// hast helpers
// ---------------------------------------------------------------------------

const el = (
  tagName: string,
  className: string[] | null,
  children: HastNode[],
  extra: Record<string, unknown> = {},
): HastNode => ({
  type: "element",
  tagName,
  properties: className ? { className, ...extra } : { ...extra },
  children,
});

const isImg = (n: HastNode) => n.type === "element" && n.tagName === "img";
const isBlankText = (n: HastNode) => n.type === "text" && !(n.value ?? "").trim();
const isBr = (n: HastNode) => n.type === "element" && n.tagName === "br";

// The figcaption for an image title, or null for none.
function figcaption(title: unknown): HastNode | null {
  if (typeof title !== "string" || !title.trim()) return null;
  const { caption, credit } = splitCaption(title);
  if (!caption && !credit) return null;
  const kids: HastNode[] = [];
  if (caption) kids.push({ type: "text", value: caption });
  if (credit) {
    if (caption) kids.push({ type: "text", value: " " });
    kids.push(el("span", ["credit"], [{ type: "text", value: credit }]));
  }
  return el("figcaption", null, kids);
}

// Wrap an img in the tap-to-expand link. The href is the image itself (the
// light half of a pair), so without JavaScript — or in a feed reader — a tap
// still opens the full image; with it, the site's viewer intercepts the click.
// The title moves into the figcaption, so it's dropped from the img (no
// duplicate tooltip).
function zoomLink(img: HastNode, keepTitle: boolean): HastNode {
  const props = { ...img.properties };
  if (!keepTitle) delete props.title;
  const src = typeof props.src === "string" ? props.src : "";
  // No src survived sanitizing (e.g. a javascript: URL): nothing to expand.
  if (!src) return { ...img, properties: props };
  const href = splitThemedSrc(src)?.light ?? src;
  return el("a", ["img-zoom"], [{ ...img, properties: props }], { href });
}

function figureFor(img: HastNode, className: string): HastNode {
  const cap = figcaption(img.properties?.title);
  return el("figure", [className], [
    zoomLink(img, false),
    ...(cap ? [cap] : []),
  ]);
}

// ---------------------------------------------------------------------------
// Galleries: `:::gallery` … `:::` at the top level of the post
// ---------------------------------------------------------------------------

const OPEN = /^\s*:::\s*gallery[^\S\n]*(?:\n|$)/i;
const CLOSE = /(?:^|\n)[^\S\n]*:::\s*$/;

function firstText(p: HastNode): HastNode | null {
  const c = p.children?.[0];
  return c && c.type === "text" ? c : null;
}
function lastText(p: HastNode): HastNode | null {
  const c = p.children?.[p.children.length - 1];
  return c && c.type === "text" ? c : null;
}
const isP = (n: HastNode) => n.type === "element" && n.tagName === "p";

// A gallery is a swipe strip: one row of slides that scrolls sideways (CSS
// scroll-snap, so phones swipe natively and it works without JavaScript), with
// the next slide peeking in from the edge. From three images up it gets a nav
// row (counter + prev/next), which stays hidden until the GalleryStrip script
// runs. Two images sit side by side and one is a plain figure, so neither gets
// controls. Icons are drawn in CSS, so no SVG goes through here.
function galleryNode(images: HastNode[]): HastNode {
  const n = images.length;
  const track = el(
    "div",
    ["gallery-track"],
    images.map((img) => figureFor(img, "gallery-item")),
  );
  const kids: HastNode[] = [track];
  if (n >= 3) {
    kids.push(
      el("div", ["gallery-nav"], [
        el("span", ["gallery-count"], [{ type: "text", value: `1 / ${n}` }]),
        el("button", ["gallery-prev"], [], { type: "button", ariaLabel: "Previous image" }),
        el("button", ["gallery-next"], [], { type: "button", ariaLabel: "Next image" }),
      ]),
    );
  }
  return el("div", ["gallery"], kids, { dataCount: String(n) });
}

export function rehypeGalleries() {
  return (tree: HastNode) => {
    const kids = tree.children;
    if (!kids) return;
    const out: HastNode[] = [];
    for (let i = 0; i < kids.length; i++) {
      const node = kids[i];
      const open = isP(node) ? firstText(node) : null;
      if (!open || !OPEN.test(open.value ?? "")) {
        out.push(node);
        continue;
      }
      // Find the closing fence: the first paragraph (this one included) whose
      // last text ends with a line of just ":::".
      let j = i;
      let found = -1;
      for (; j < kids.length; j++) {
        const k = kids[j];
        if (k.type === "text" && isBlankText(k)) continue;
        if (!isP(k)) break; // headings, lists, code… end the search: no gallery
        const t = lastText(k);
        let v = t?.value ?? "";
        if (t === open) v = v.replace(OPEN, "");
        if (t && CLOSE.test(v)) {
          found = j;
          break;
        }
      }
      if (found === -1) {
        out.push(node);
        continue;
      }
      // Collect the inline content between the fences.
      const inline: HastNode[] = [];
      for (let k = i; k <= found; k++) {
        const p: HastNode = kids[k];
        if (!isP(p)) continue;
        const children: HastNode[] = [...(p.children ?? [])];
        if (k === i && children[0]?.type === "text") {
          children[0] = { ...children[0], value: (children[0].value ?? "").replace(OPEN, "") };
        }
        const last = children.length - 1;
        if (k === found && children[last]?.type === "text") {
          children[last] = {
            ...children[last],
            value: (children[last].value ?? "").replace(CLOSE, ""),
          };
        }
        inline.push(...children);
      }
      const images = inline.filter(isImg);
      const leftovers = inline.filter(
        (n) => !isImg(n) && !isBlankText(n) && !isBr(n),
      );
      if (images.length > 0) out.push(galleryNode(images));
      // Never silently drop words someone typed inside the fences.
      if (leftovers.length > 0) out.push(el("p", null, leftovers));
      i = found;
    }
    tree.children = out;
  };
}

// ---------------------------------------------------------------------------
// Standalone images → <figure> (with a caption when the image has a title)
// ---------------------------------------------------------------------------

// A paragraph holding exactly one image (and only whitespace around it) becomes
// a figure: tap-to-expand link + optional caption/credit. Images that sit inside
// a sentence keep their title as a tooltip but are still made expandable;
// images an author wrapped in their own link are left alone.
export function rehypeFigures() {
  return (tree: HastNode) => {
    const walk = (node: HastNode, inLink: boolean) => {
      if (!node.children) return;
      node.children = node.children.map((child) => {
        if (child.type !== "element") return child;
        if (child.tagName === "p" && !inLink) {
          const meaningful = (child.children ?? []).filter((n) => !isBlankText(n));
          if (meaningful.length === 1 && isImg(meaningful[0])) {
            return figureFor(meaningful[0], "post-figure");
          }
        }
        if (isImg(child) && !inLink) return zoomLink(child, true);
        // Already-built gallery figures carry their own links.
        if (child.tagName === "div" && hasClass(child, "gallery")) return child;
        walk(child, inLink || child.tagName === "a");
        return child;
      });
    };
    walk(tree, false);
  };
}

function hasClass(n: HastNode, c: string): boolean {
  const cls = n.properties?.className;
  return Array.isArray(cls) && cls.includes(c);
}

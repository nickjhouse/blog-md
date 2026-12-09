import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import { pathFromUrl } from "@/lib/media-url";
import { splitThemedSrc } from "@/lib/themed-image";
import { rehypeFigures, rehypeGalleries } from "@/lib/image-figures";

type HastNode = {
  type?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

export type ImageDimensions = Map<string, { width: number; height: number }>;

// Light/dark pairs: `![alt](light.svg#dark=dark.svg)` becomes two <img>s with
// `themed-light` / `themed-dark` classes, and globals.css hides the one that
// doesn't match the active theme. Both share the alt text; the hidden one is
// display:none, so screen readers announce the image once and (being
// loading="lazy") it isn't downloaded until a reader toggles to it. Runs AFTER
// sanitize: sanitize has already vetted the src's scheme, and splitThemedSrc
// only accepts an http(s) URL or a bare path for the dark half. The classes are
// added here rather than allowed through the sanitizer, so authors still can't
// set arbitrary classes.
function rehypeThemedImages() {
  return (tree: HastNode) => {
    const walk = (node: HastNode) => {
      if (!node.children) return;
      const out: HastNode[] = [];
      for (const child of node.children) {
        const src = child.properties?.src;
        const pair =
          child.type === "element" && child.tagName === "img" && typeof src === "string"
            ? splitThemedSrc(src)
            : null;
        if (pair) {
          for (const [mode, url] of [
            ["light", pair.light],
            ["dark", pair.dark],
          ] as const) {
            out.push({
              ...child,
              properties: {
                ...child.properties,
                src: url,
                className: [`themed-${mode}`],
              },
            });
          }
          continue;
        }
        walk(child);
        out.push(child);
      }
      node.children = out;
    };
    walk(tree);
  };
}

// Defer offscreen body images and decode them off the main thread, and — when
// the image's stored dimensions are known — stamp width/height so the browser
// reserves its slot before it loads (no layout shift). Runs AFTER sanitize so
// the added attributes survive (and only ever adds safe, known-numeric ones).
function rehypeLazyImages(dims?: ImageDimensions) {
  return (tree: HastNode) => {
    const walk = (node: HastNode) => {
      if (node.type === "element" && node.tagName === "img") {
        const props = (node.properties = node.properties ?? {});
        props.loading ??= "lazy";
        props.decoding ??= "async";
        const src = typeof props.src === "string" ? props.src : null;
        const path = src ? pathFromUrl(src) : null;
        const dim = path && dims ? dims.get(path) : undefined;
        if (dim && props.width == null && props.height == null) {
          props.width = dim.width;
          props.height = dim.height;
        }
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  };
}

// Markdown -> sanitized HTML. Runs server-side (admin routes) so the same
// conversion is used for both Preview and Publish — guaranteeing parity — and
// the sanitization can't be bypassed. rehype-sanitize strips any unsafe HTML.
// Built per call so the optional `dims` map can be bound to the image plugin.
// Only ever runs in admin save/preview paths (never on public render), so the
// pipeline-construction cost is irrelevant.
export async function markdownToSafeHtml(
  markdown: string,
  dims?: ImageDimensions,
): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSanitize)
    // Order matters: galleries first (they consume the `:::gallery` fences),
    // then standalone figures/captions, then the light/dark split — which walks
    // into the figures and tap-to-expand links these build.
    .use(rehypeGalleries)
    .use(rehypeFigures)
    .use(rehypeThemedImages)
    .use(rehypeLazyImages, dims)
    .use(rehypeStringify)
    .process(markdown);
  return String(file);
}

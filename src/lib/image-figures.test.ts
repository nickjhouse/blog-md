import { describe, it } from "node:test";
import assert from "node:assert/strict";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
const { splitCaption, captionTitle, imageMarkdown, galleryMarkdown } =
  await import("@/lib/image-figures");
const { markdownToSafeHtml } = await import("@/lib/markdown");
const { deriveExcerpt } = await import("@/lib/content");

describe("captions and credits", () => {
  it("splits a title at the first |", () => {
    assert.deepEqual(splitCaption("The harbour at dawn | Photo: Jane Doe"), {
      caption: "The harbour at dawn",
      credit: "Photo: Jane Doe",
    });
    assert.deepEqual(splitCaption("Just a caption"), { caption: "Just a caption", credit: "" });
    assert.deepEqual(splitCaption("| Image: NASA"), { caption: "", credit: "Image: NASA" });
  });

  it("builds titles, labelling bare credits", () => {
    assert.equal(captionTitle("Harbour", "Jane Doe"), "Harbour | Photo: Jane Doe");
    assert.equal(captionTitle("", "Image: NASA"), "| Image: NASA");
    assert.equal(captionTitle("A | B", ""), "A / B");
    assert.equal(captionTitle(" ", " "), "");
    assert.equal(captionTitle("x", "© Getty"), "x | © Getty");
  });

  it("writes image Markdown with an escaped title", () => {
    assert.equal(imageMarkdown({ url: "a.jpg", alt: "Car" }), "![Car](a.jpg)");
    assert.equal(
      imageMarkdown({ url: "a.jpg", alt: "Car", caption: 'The "Ring"', credit: "Jo" }),
      '![Car](a.jpg "The \\"Ring\\" | Photo: Jo")',
    );
    assert.equal(
      imageMarkdown({ url: "/m/a.svg", dark: "/m/b.svg", caption: "Map" }),
      '![](/m/a.svg#dark=b.svg "Map")',
    );
  });

  it("round-trips through the renderer", async () => {
    const md = imageMarkdown({ url: "a.jpg", alt: "Car", caption: 'The "Ring"', credit: "Jo" });
    const html = await markdownToSafeHtml(md);
    assert.match(html, /<figure class="post-figure">/);
    assert.match(html, /<figcaption>The "Ring" <span class="credit">Photo: Jo<\/span><\/figcaption>/);
    assert.doesNotMatch(html, /title=/);
  });
});

describe("figures", () => {
  it("makes a standalone image an expandable figure", async () => {
    const html = await markdownToSafeHtml("![Chart](c.svg)");
    assert.equal(
      html,
      '<figure class="post-figure"><a class="img-zoom" href="c.svg"><img src="c.svg" alt="Chart" loading="lazy" decoding="async"></a></figure>',
    );
  });

  it("keeps inline images inline (tooltip title) but expandable", async () => {
    const html = await markdownToSafeHtml('Text ![x](i.png "tip") more');
    assert.match(html, /^<p>Text <a class="img-zoom" href="i.png"><img[^>]+title="tip"/);
  });

  it("leaves author-linked images alone", async () => {
    const html = await markdownToSafeHtml("[![L](a.jpg)](https://example.com)");
    assert.doesNotMatch(html, /img-zoom|figure/);
  });

  it("links the light half of a light/dark pair", async () => {
    const html = await markdownToSafeHtml('![M](/m/a.svg#dark=b.svg "Map")');
    assert.match(html, /<a class="img-zoom" href="\/m\/a.svg"><img src="\/m\/a.svg"[^>]*class="themed-light"/);
    assert.match(html, /<img src="\/m\/b.svg"[^>]*class="themed-dark"/);
    assert.match(html, /<figcaption>Map<\/figcaption>/);
  });

  it("stays safe: unsafe src is dropped, caption text is escaped", async () => {
    const html = await markdownToSafeHtml('![x](javascript:alert(1) "<b onmouseover=x>hi</b>")');
    assert.doesNotMatch(html, /javascript|<b|href=/);
    assert.match(html, /&#x3C;b onmouseover=x>hi&#x3C;\/b>/);
  });

  it("raw HTML can't fake the classes", async () => {
    const html = await markdownToSafeHtml('<div class="gallery"><a class="img-zoom" href="javascript:x">y</a></div>');
    assert.doesNotMatch(html, /class=|javascript/);
  });
});

describe("galleries", () => {
  it("renders a fenced block as a grid of figures", async () => {
    const html = await markdownToSafeHtml(
      galleryMarkdown([{ url: "a.jpg", alt: "A", caption: "Cap" }, { url: "b.jpg", alt: "B" }]),
    );
    assert.equal(
      html,
      '<div class="gallery" data-count="2"><div class="gallery-track">' +
        '<figure class="gallery-item"><a class="img-zoom" href="a.jpg"><img src="a.jpg" alt="A" loading="lazy" decoding="async"></a><figcaption>Cap</figcaption></figure>' +
        '<figure class="gallery-item"><a class="img-zoom" href="b.jpg"><img src="b.jpg" alt="B" loading="lazy" decoding="async"></a></figure>' +
        "</div></div>",
    );
  });

  it("adds a nav row (counter, prev, next) from three images up", async () => {
    const html = await markdownToSafeHtml(":::gallery\n![A](a.jpg)\n![B](b.jpg)\n![C](c.jpg)\n:::");
    assert.match(html, /^<div class="gallery" data-count="3"><div class="gallery-track">/);
    assert.equal((html.match(/class="gallery-item"/g) ?? []).length, 3);
    assert.match(
      html,
      /<div class="gallery-nav"><span class="gallery-count">1 \/ 3<\/span><button class="gallery-prev" type="button" aria-label="Previous image"><\/button><button class="gallery-next" type="button" aria-label="Next image"><\/button><\/div><\/div>$/,
    );
    const two = await markdownToSafeHtml(":::gallery\n![A](a.jpg)\n![B](b.jpg)\n:::");
    assert.doesNotMatch(two, /gallery-nav/);
  });

  it("accepts blank lines between the images", async () => {
    const html = await markdownToSafeHtml(":::gallery\n\n![A](a.jpg)\n\n![B](b.jpg)\n\n:::\n\nAfter");
    assert.match(html, /^<div class="gallery" data-count="2">/);
    assert.match(html, /<p>After<\/p>$/);
    assert.doesNotMatch(html, /:::/);
  });

  it("keeps stray text and leaves unclosed fences as text", async () => {
    const stray = await markdownToSafeHtml(":::gallery\n![A](a.jpg)\nhello\n:::");
    assert.match(stray, /<p>\s*hello<\/p>/);
    const open = await markdownToSafeHtml(":::gallery\n![A](a.jpg)");
    assert.match(open, /^<p>:::gallery/);
    const code = await markdownToSafeHtml("```\n:::gallery\n![A](a.jpg)\n:::\n```");
    assert.match(code, /^<pre><code>:::gallery/);
  });

  it("drops fences from the derived excerpt", () => {
    assert.equal(
      deriveExcerpt('Intro.\n\n:::gallery\n![A](a.jpg "Harbour (2024)")\n:::\n\nOutro.'),
      "Intro. Outro.",
    );
  });
});

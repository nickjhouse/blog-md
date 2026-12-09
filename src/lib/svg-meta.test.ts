import { test } from "node:test";
import assert from "node:assert/strict";
import { readSvgMeta, svgPlainText, isSvgUrl, SVG_ALT_MAX, SVG_CAPTION_MAX } from "@/lib/svg-meta";

// Shaped like a chart exported by a plotting script: title, desc, and Dublin
// Core metadata with a source and a creator.
const CHART = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="620" role="img">
<title>Sample: monthly rainfall</title><desc>Bar chart of monthly rainfall
  for a sample city, January to June. April is the wettest month.</desc>
<metadata><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/">
<rdf:Description><dc:title>Sample: monthly rainfall</dc:title>
<dc:source>Data: sample values for testing</dc:source>
<dc:creator>Example Studio</dc:creator></rdf:Description></rdf:RDF></metadata>
<rect width="1000" height="620" fill="#fff"/>
</svg>`;

test("alt comes from <desc>, whitespace collapsed", () => {
  assert.equal(
    readSvgMeta(CHART).alt,
    "Bar chart of monthly rainfall for a sample city, January to June. April is the wettest month.",
  );
});

test("credit comes from dc:source in <metadata>; dc:creator is ignored", () => {
  assert.equal(readSvgMeta(CHART).credit, "Data: sample values for testing");
});

test("falls back to <title> when there is no <desc>", () => {
  const svg = CHART.replace(/<desc>[\s\S]*?<\/desc>/, "");
  assert.equal(readSvgMeta(svg).alt, "Sample: monthly rainfall");
});

test("empty <desc> falls back to <title>", () => {
  assert.equal(readSvgMeta(CHART.replace(/<desc>[\s\S]*?<\/desc>/, "<desc>  </desc>")).alt, "Sample: monthly rainfall");
  assert.equal(readSvgMeta(CHART.replace(/<desc>[\s\S]*?<\/desc>/, "<desc/>")).alt, "Sample: monthly rainfall");
});

test("a file with no metadata gives empty caption and credit", () => {
  assert.deepEqual(readSvgMeta('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'), {
    alt: "",
    caption: "",
    credit: "",
  });
  const descOnly = readSvgMeta('<svg><desc>Just a description</desc><rect/></svg>');
  assert.deepEqual(descOnly, { alt: "Just a description", caption: "", credit: "" });
});

// The standard XMP form: text fields in a language container.
const XMP = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg"><desc>From desc</desc>
<metadata><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:Iptc4xmpCore="http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/">${inner}</rdf:Description>
</rdf:RDF></x:xmpmeta></metadata><rect/></svg>`;

test("caption from dc:description as plain text", () => {
  const svg = CHART.replace("<dc:source>", "<dc:description>April was the  wettest month.</dc:description><dc:source>");
  assert.equal(readSvgMeta(svg).caption, "April was the wettest month.");
});

test("caption from dc:description in rdf:Alt: x-default wins", () => {
  const svg = XMP(`<dc:description><rdf:Alt>
    <rdf:li xml:lang="fr">Avril, le mois le plus humide</rdf:li>
    <rdf:li xml:lang="x-default">April, the wettest month</rdf:li>
  </rdf:Alt></dc:description>`);
  assert.equal(readSvgMeta(svg).caption, "April, the wettest month");
});

test("caption from rdf:Alt without x-default uses the first entry", () => {
  const svg = XMP(`<dc:description><rdf:Alt><rdf:li xml:lang="en">First</rdf:li><rdf:li xml:lang="de">Zweite</rdf:li></rdf:Alt></dc:description>`);
  assert.equal(readSvgMeta(svg).caption, "First");
});

test("rdf:Description is not mistaken for dc:description", () => {
  assert.equal(readSvgMeta(XMP("<dc:source>S</dc:source>")).caption, "");
});

test("alt prefers Iptc4xmpCore:AltTextAccessibility over <desc>", () => {
  const svg = XMP(`<Iptc4xmpCore:AltTextAccessibility><rdf:Alt><rdf:li xml:lang="x-default">Accessible text</rdf:li></rdf:Alt></Iptc4xmpCore:AltTextAccessibility>`);
  assert.equal(readSvgMeta(svg).alt, "Accessible text");
  assert.equal(readSvgMeta(XMP("")).alt, "From desc");
});

test("caption is plain text and capped", () => {
  const long = Array.from({ length: 80 }, (_, i) => `w${i}`).join(" ");
  const svg = XMP(`<dc:description><rdf:Alt><rdf:li xml:lang="x-default">A <b>bold</b> &amp; ${long}</rdf:li></rdf:Alt></dc:description>`);
  const cap = readSvgMeta(svg).caption;
  assert.ok(cap.startsWith("A bold & w0"));
  assert.ok(cap.length <= SVG_CAPTION_MAX && cap.endsWith("…"));
});

test("dc:source outside <metadata> is not used", () => {
  const svg = '<svg><desc>A</desc><dc:source>Nope</dc:source></svg>';
  assert.equal(readSvgMeta(svg).credit, "");
});

test("markup is stripped and entities decoded, but encoded tags stay text", () => {
  assert.equal(svgPlainText("Sales <tspan font-weight='bold'>rose</tspan> &amp; fell", 300), "Sales rose & fell");
  assert.equal(svgPlainText("A &lt;b&gt; tag &#x2014; &#8212; &quot;q&quot;", 300), 'A <b> tag — — "q"');
  assert.equal(svgPlainText("<![CDATA[Profit <up> & loss]]>", 300), "Profit <up> & loss");
  assert.equal(svgPlainText("before<!-- hidden -->after", 300), "before after");
  assert.equal(svgPlainText("tab\there\u0000x", 300), "tab here x");
});

test("a commented-out <desc> is ignored", () => {
  assert.equal(readSvgMeta("<svg><!-- <desc>Old</desc> --><desc>New</desc></svg>").alt, "New");
});

test("long text is capped at a word boundary with an ellipsis", () => {
  const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
  const alt = readSvgMeta(`<svg><desc>${long}</desc></svg>`).alt;
  assert.ok(alt.length <= SVG_ALT_MAX, `length ${alt.length}`);
  assert.ok(alt.endsWith("…"));
  assert.match(alt, /word\d+…$/);
});

test("isSvgUrl", () => {
  assert.equal(isSvgUrl("/media/abc.svg"), true);
  assert.equal(isSvgUrl("https://example.com/a.SVG?v=1"), true);
  assert.equal(isSvgUrl("/media/abc.webp"), false);
  assert.equal(isSvgUrl("/media/svg.png"), false);
});

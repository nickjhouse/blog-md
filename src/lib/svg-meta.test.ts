import { test } from "node:test";
import assert from "node:assert/strict";
import { readSvgMeta, svgPlainText, isSvgUrl, SVG_ALT_MAX } from "@/lib/svg-meta";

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

test("nothing to read gives empty strings", () => {
  assert.deepEqual(readSvgMeta('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'), { alt: "", credit: "" });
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

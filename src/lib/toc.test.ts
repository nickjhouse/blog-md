import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildToc } from "@/lib/toc";

describe("buildToc", () => {
  it("decodes &amp; LAST (no double-decode of author-written entities)", () => {
    const { toc } = buildToc("<h2>Using &amp;lt; safely</h2>");
    assert.equal(toc[0].text, "Using &lt; safely");
  });

  it("still decodes a plain &amp;", () => {
    const { toc } = buildToc("<h2>Cats &amp; Dogs</h2>");
    assert.equal(toc[0].text, "Cats & Dogs");
  });

  it("decodes hex and decimal numeric entities (rehype-stringify emits &#x26;)", () => {
    const { toc } = buildToc("<h2>Gas &#x26; Snacks &#38; Maps &#39;n&#39; More</h2>");
    assert.equal(toc[0].text, "Gas & Snacks & Maps 'n' More");
    assert.equal(toc[0].id, buildToc("<h2>Gas &amp; Snacks &amp; Maps 'n' More</h2>").toc[0].id);
  });

  it("does not double-decode numeric-encoded ampersands", () => {
    const { toc } = buildToc("<h2>Using &#x26;lt; and &#x26;amp; safely</h2>");
    assert.equal(toc[0].text, "Using &lt; and &amp; safely");
  });

  it("leaves unknown or invalid entities untouched", () => {
    const { toc } = buildToc("<h2>A &bogus; B &#xD800; C &#99999999;</h2>");
    assert.equal(toc[0].text, "A &bogus; B &#xD800; C &#99999999;");
  });

  it("de-duplicates explicit duplicate ids", () => {
    const { toc, html } = buildToc('<h2 id="setup">One</h2><h2 id="setup">Two</h2>');
    assert.equal(toc[0].id, "setup");
    assert.equal(toc[1].id, "setup-2");
    assert.ok(html.includes('id="setup-2"'));
  });

  it("keeps generated and explicit ids unique against each other", () => {
    const { toc } = buildToc('<h2>Setup</h2><h2 id="setup">Explicit</h2>');
    assert.equal(new Set(toc.map((i) => i.id)).size, 2);
  });

  it("assigns slugified ids to h2/h3 and returns levels", () => {
    const { toc } = buildToc("<h2>First Part</h2><h3>Sub Part</h3>");
    assert.deepEqual(
      toc.map((i) => [i.id, i.level]),
      [["first-part", 2], ["sub-part", 3]],
    );
  });
});

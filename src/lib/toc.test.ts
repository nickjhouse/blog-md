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

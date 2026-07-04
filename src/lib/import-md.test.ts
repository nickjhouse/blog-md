import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseImportMarkdown } from "@/lib/import-md";

// Mirror of the export's y() quoting (src/app/api/admin/export/route.ts) so
// the round-trip is tested against the real serialization.
const y = (v: string) =>
  `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;

describe("parseImportMarkdown", () => {
  it("round-trips backslashes, quotes, and newlines (single-pass unescape)", () => {
    for (const val of [
      "dir\\name",
      'say "hi"\nline2',
      "trailing\\",
      "a\\nb keeps its literal backslash-n",
      "plain",
    ]) {
      const md = `---\ntitle: ${y(val)}\nslug: "s"\n---\nbody`;
      const { frontmatter } = parseImportMarkdown(md);
      assert.equal(frontmatter.title, val);
    }
  });

  it("returns the body after the front-matter fence", () => {
    const { body, frontmatter } = parseImportMarkdown(
      '---\ntitle: "T"\nslug: "s"\n---\nHello world',
    );
    assert.equal(body, "Hello world");
    assert.equal(frontmatter.slug, "s");
  });

  it("treats fenceless input as all body", () => {
    const { body, frontmatter } = parseImportMarkdown("just text");
    assert.equal(body, "just text");
    assert.deepEqual(frontmatter, {});
  });
});

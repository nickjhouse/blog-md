import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { deriveExcerpt } = await import("@/lib/content");

describe("deriveExcerpt and tables", () => {
  it("is empty for a post that is only a table", () => {
    assert.equal(
      deriveExcerpt("| Column 1 | Column 2 |\n| --- | --- |\n| Cell | Cell |\n| Cell | Cell |\n"),
      "",
    );
  });

  it("skips a table between paragraphs, with or without outer pipes", () => {
    assert.equal(
      deriveExcerpt("Intro.\n\n| a | b |\n| :-: | --: |\n| 1 | 2 |\n\nOutro."),
      "Intro. Outro.",
    );
    assert.equal(deriveExcerpt("Intro.\n\na | b\n--- | ---\n1 | 2\n\nOutro."), "Intro. Outro.");
  });

  it("leaves ordinary text with pipes and horizontal rules alone", () => {
    assert.equal(deriveExcerpt("Pick A | B today.\n\n---\n\nMore."), "Pick A | B today. --- More.");
  });
});

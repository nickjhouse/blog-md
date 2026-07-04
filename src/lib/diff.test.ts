import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { diffLines, diffStat } from "@/lib/diff";

describe("diffLines", () => {
  it("classifies added, removed, and context lines", () => {
    const d = diffLines("a\nb\nc", "a\nx\nc");
    assert.deepEqual(d, [
      { type: "ctx", text: "a" },
      { type: "del", text: "b" },
      { type: "add", text: "x" },
      { type: "ctx", text: "c" },
    ]);
  });

  it("diffStat counts adds and removals", () => {
    const d = diffLines("a\nb", "a\nb\nc\nd");
    assert.deepEqual(diffStat(d), { added: 2, removed: 0 });
  });

  it("identical inputs are all context", () => {
    assert.ok(diffLines("a\nb", "a\nb").every((l) => l.type === "ctx"));
  });
});

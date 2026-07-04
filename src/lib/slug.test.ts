import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { slugify } from "@/lib/slug";

describe("slugify", () => {
  it("lowercases, hyphenates, strips punctuation", () => {
    assert.equal(slugify("Hello, World!"), "hello-world");
  });

  it("collapses whitespace runs", () => {
    assert.equal(slugify("  a   b  "), "a-b");
  });

  it("returns empty string for symbol-only input", () => {
    assert.equal(slugify("!!!"), "");
  });
});

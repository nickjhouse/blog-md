import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { filterProfanity } from "@/lib/profanity";

// Locks in the span-based allow-list semantics (P2 fix): a match is suppressed
// only when it falls ENTIRELY inside an occurrence of an allow term.
describe("filterProfanity", () => {
  it("passes clean text through", () => {
    assert.deepEqual(filterProfanity("hello world"), {
      hasMatch: false,
      censored: "hello world",
    });
  });

  it("censors dataset profanity", () => {
    const r = filterProfanity("well fuck that");
    assert.equal(r.hasMatch, true);
    assert.ok(!r.censored.includes("fuck"));
  });

  it("an allow term elsewhere does NOT disable unrelated block terms", () => {
    const r = filterProfanity("You idiot, greetings from Scunthorpe", {
      block: ["idiot"],
      allow: ["greetings"],
    });
    assert.equal(r.hasMatch, true);
    assert.ok(!r.censored.includes("idiot"));
  });

  it("suppresses a block term only when contained in an allow term", () => {
    const contained = filterProfanity("the assassin waited", {
      block: ["ass"],
      allow: ["assassin"],
    });
    assert.equal(contained.hasMatch, false);

    const mixed = filterProfanity("assassin vs ass", {
      block: ["ass"],
      allow: ["assassin"],
    });
    assert.equal(mixed.hasMatch, true);
    assert.ok(mixed.censored.startsWith("assassin vs")); // allowed span intact
  });

  it("handles surrogate pairs before a block term", () => {
    const r = filterProfanity("😀😀 idiot", { block: ["idiot"], allow: [] });
    assert.equal(r.censored, "😀😀 *****");
  });

  it("ignores empty custom terms", () => {
    assert.equal(
      filterProfanity("fine text", { block: [""], allow: [""] }).hasMatch,
      false,
    );
  });
});

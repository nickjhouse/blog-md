import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatDate } from "@/lib/format";

describe("formatDate", () => {
  it("formats en-US by default (deterministic, UTC)", () => {
    assert.equal(formatDate("2026-07-04T00:00:00Z"), "Jul 4, 2026");
  });

  it("honors a passed locale", () => {
    const de = formatDate("2026-07-04T00:00:00Z", "de-DE");
    assert.ok(de.length > 0);
    assert.notEqual(de, "Jul 4, 2026");
  });

  it("falls back to en-US on a malformed locale instead of throwing", () => {
    assert.equal(formatDate("2026-07-04T00:00:00Z", "!!"), "Jul 4, 2026");
  });

  it("returns empty string for null", () => {
    assert.equal(formatDate(null), "");
  });
});

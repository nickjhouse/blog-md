import { describe, it } from "node:test";
import assert from "node:assert/strict";

process.env.SITE_URL = " https://example.com/ ";
const { normalizeSiteUrl, SITE_URL } = await import("@/lib/site.config");

describe("site URL", () => {
  it("drops trailing slashes and whitespace so paths never get //", () => {
    assert.equal(normalizeSiteUrl("https://example.com/"), "https://example.com");
    assert.equal(normalizeSiteUrl("https://example.com//"), "https://example.com");
    assert.equal(normalizeSiteUrl("https://example.com/blog/"), "https://example.com/blog");
    assert.equal(normalizeSiteUrl("https://example.com"), "https://example.com");
  });

  it("applies to the configured SITE_URL", () => {
    assert.equal(SITE_URL, "https://example.com");
    assert.equal(`${SITE_URL}/post/x`, "https://example.com/post/x");
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";

// The module derives its URL prefix from env at import time — set it first,
// then import dynamically so PREFIX is deterministic in tests.
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
const { bucketPathsIn, mediaUrl, pathFromUrl } = await import("@/lib/media-url");

const P = "https://example.supabase.co/storage/v1/object/public/post-images/";

describe("bucketPathsIn", () => {
  it("collects decoded bucket paths from mixed text", () => {
    const text = `![a](${P}dir/img%20one.png) and <img src="${P}b.webp">`;
    assert.deepEqual(bucketPathsIn(text), ["dir/img one.png", "b.webp"]);
  });

  it("does not throw on a malformed %-sequence (falls back to raw path)", () => {
    const text = `![x](${P}a%2.png)`;
    assert.deepEqual(bucketPathsIn(text), ["a%2.png"]);
  });
});

describe("mediaUrl / pathFromUrl", () => {
  it("maps bucket URLs to the on-domain proxy and leaves external URLs alone", () => {
    assert.equal(mediaUrl(`${P}a.png`), "/media/a.png");
    assert.equal(mediaUrl("https://other.example/x.png"), "https://other.example/x.png");
    assert.equal(pathFromUrl(`${P}a.png`), "a.png");
    assert.equal(pathFromUrl("https://other.example/x.png"), null);
  });
});

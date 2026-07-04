import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parsePostInput, normalizeImageUrl } from "@/lib/post-input";

const base = { title: "T", slug: "s", body_md: "", status: "draft" };

describe("parsePostInput", () => {
  it("requires title / slug / valid status", () => {
    assert.equal(parsePostInput({ ...base, title: " " }).ok, false);
    assert.equal(parsePostInput({ ...base, slug: "" }).ok, false);
    assert.equal(parsePostInput({ ...base, status: "nope" }).ok, false);
  });

  it("accepts a parseable published_at and passes it through unchanged", () => {
    const r = parsePostInput({ ...base, published_at: "2026-07-04T12:00:00Z" });
    assert.ok(r.ok);
    assert.equal(r.value.published_at, "2026-07-04T12:00:00Z");
  });

  it("rejects a garbage published_at instead of forwarding it to the DB", () => {
    const r = parsePostInput({ ...base, published_at: "next tuesday-ish" });
    assert.ok(!r.ok && r.error === "Invalid publish date");
  });

  it("defaults published_at to null when absent", () => {
    const r = parsePostInput(base);
    assert.ok(r.ok);
    assert.equal(r.value.published_at, null);
  });

  it("whitelists fields (mass-assignment resistance)", () => {
    const r = parsePostInput({
      ...base,
      newsletter_sent_at: "2020-01-01",
      reading_minutes: 999,
      role: "admin",
    });
    assert.ok(r.ok);
    assert.ok(!("newsletter_sent_at" in r.value));
    assert.ok(!("reading_minutes" in r.value));
    assert.ok(!("role" in r.value));
  });
});

describe("normalizeImageUrl", () => {
  it("allows http(s) and relative paths, empty becomes null", () => {
    assert.deepEqual(normalizeImageUrl("https://x.com/a.png"), {
      ok: true,
      value: "https://x.com/a.png",
    });
    assert.deepEqual(normalizeImageUrl("/media/a.png"), {
      ok: true,
      value: "/media/a.png",
    });
    assert.deepEqual(normalizeImageUrl("  "), { ok: true, value: null });
  });

  it("rejects non-http(s) schemes", () => {
    assert.equal(normalizeImageUrl("javascript:alert(1)").ok, false);
    assert.equal(normalizeImageUrl("data:image/png;base64,AAAA").ok, false);
  });

  it("rejects protocol-relative and backslash-prefixed URLs", () => {
    assert.equal(normalizeImageUrl("//evil.com/x.png").ok, false);
    assert.equal(normalizeImageUrl("/\\evil.com/x.png").ok, false);
    assert.equal(normalizeImageUrl("\\\\evil.com/x.png").ok, false);
    assert.equal(normalizeImageUrl("\\evil.com/x.png").ok, false);
  });

  it("rejects control characters that would evade the scheme check", () => {
    assert.equal(normalizeImageUrl("java\tscript:alert(1)").ok, false);
    assert.equal(normalizeImageUrl("java\nscript:alert(1)").ok, false);
    assert.equal(normalizeImageUrl("https://ok.example/a\u0000.png").ok, false);
  });
});

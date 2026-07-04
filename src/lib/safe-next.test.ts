import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { safeNext } from "@/lib/safe-next";

describe("safeNext (open-redirect guard)", () => {
  it("allows same-origin relative paths", () => {
    assert.equal(safeNext("/post/hello"), "/post/hello");
  });

  it("rejects absolute, protocol-relative, and empty values", () => {
    assert.equal(safeNext("https://evil.com"), "/");
    assert.equal(safeNext("//evil.com"), "/");
    assert.equal(safeNext(""), "/");
    assert.equal(safeNext(null), "/");
    assert.equal(safeNext(undefined), "/");
  });
});

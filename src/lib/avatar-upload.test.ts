import { test } from "node:test";
import assert from "node:assert/strict";
import { sniffAvatarType, isMissingBucket } from "@/lib/avatar-upload";

const bytes = (...b: number[]) => new Uint8Array(b);

test("sniffAvatarType recognises WebP, PNG and JPEG", () => {
  const webp = bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, 0);
  assert.deepEqual(sniffAvatarType(webp), { contentType: "image/webp", ext: "webp" });
  const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0);
  assert.equal(sniffAvatarType(png)?.contentType, "image/png");
  assert.equal(sniffAvatarType(bytes(0xff, 0xd8, 0xff, 0xe0))?.ext, "jpg");
});

test("sniffAvatarType rejects SVG, other RIFF files and short input", () => {
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
  assert.equal(sniffAvatarType(svg), null);
  const wav = bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45);
  assert.equal(sniffAvatarType(wav), null);
  assert.equal(sniffAvatarType(bytes(0x89, 0x50)), null);
});

test("isMissingBucket matches the storage error", () => {
  assert.equal(isMissingBucket("Bucket not found"), true);
  assert.equal(isMissingBucket("new row violates row-level security policy"), false);
  assert.equal(isMissingBucket(undefined), false);
});

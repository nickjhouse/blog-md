import { test } from "node:test";
import assert from "node:assert/strict";
import { svgDimensions, withIntrinsicSize } from "@/lib/svg-size";

test("withIntrinsicSize adds a pixel size from the viewBox", () => {
  const out = withIntrinsicSize('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect/></svg>');
  assert.match(out, /^<svg width="64" height="32" xmlns=/);
  assert.match(out, /viewBox="0 0 64 32"/);
  assert.match(out, /<rect\/><\/svg>$/);
});

test("withIntrinsicSize replaces percentage sizes", () => {
  const out = withIntrinsicSize('<svg width="100%" height=\'100%\' viewBox="0 0 10 20"></svg>');
  assert.deepEqual(svgDimensions(out), { width: 10, height: 20 });
  assert.doesNotMatch(out, /100%/);
});

test("withIntrinsicSize keeps a real size and falls back to a square", () => {
  assert.deepEqual(svgDimensions(withIntrinsicSize('<svg width="40" height="30"></svg>')), { width: 40, height: 30 });
  assert.deepEqual(svgDimensions(withIntrinsicSize("<svg><g/></svg>")), { width: 512, height: 512 });
  assert.equal(withIntrinsicSize("not an svg"), "not an svg");
});

test("withIntrinsicSize handles a prolog and $ in the tag", () => {
  const out = withIntrinsicSize('<?xml version="1.0"?>\n<svg data-x="$&" viewBox="0 0 8 8"/>');
  assert.match(out, /^<\?xml version="1.0"\?>\n<svg width="8" height="8" data-x="\$&"/);
});

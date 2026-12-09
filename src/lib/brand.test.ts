import test from "node:test";
import assert from "node:assert/strict";
import { brandIconMimeType, brandLogoUrl, hasDarkBrandIcon } from "@/lib/brand";
import type { SiteSettings } from "@/lib/settings";

const base = {
  brand_icon_path: null,
  brand_icon_version: 4,
  brand_icon_dark_path: null,
} as unknown as SiteSettings;

test("no dark mark: light-only, dark URL still safe to emit", () => {
  assert.equal(hasDarkBrandIcon(base), false);
  assert.match(brandLogoUrl(base), /\/brand-logo\?v=4$/);
  assert.match(brandLogoUrl(base, "dark"), /\/brand-logo\?variant=dark&v=4$/);
  assert.equal(brandIconMimeType(base, "dark"), "image/svg+xml");
});

test("dark mark: MIME type follows each variant's own file", () => {
  const s = { ...base, brand_icon_path: "icon.svg", brand_icon_dark_path: "icon-dark.png" };
  assert.equal(hasDarkBrandIcon(s), true);
  assert.equal(brandIconMimeType(s), "image/svg+xml");
  assert.equal(brandIconMimeType(s, "dark"), "image/png");
});

test("dark mark with the default light mark", () => {
  const s = { ...base, brand_icon_dark_path: "icon-dark.svg" };
  assert.equal(brandIconMimeType(s), "image/svg+xml");
  assert.equal(brandIconMimeType(s, "dark"), "image/svg+xml");
});

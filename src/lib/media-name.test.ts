import { test } from "node:test";
import assert from "node:assert/strict";
import { storageName, displayName, findPartner } from "@/lib/media-name";

test("storageName cleans the original name and adds the tag", () => {
  assert.equal(storageName("Harbour at Dawn (light).PNG", "3f9a2c1b"), "harbour-at-dawn-light-3f9a2c1b.png");
  assert.equal(storageName("Café Menü.jpeg", "00000000"), "cafe-menu-00000000.jpeg");
  assert.equal(storageName("chart_v2.final.svg", "abcdef01"), "chart-v2-final-abcdef01.svg");
});

test("storageName falls back for empty or odd names", () => {
  assert.equal(storageName("....png", "11111111"), "image-11111111.png");
  assert.equal(storageName("写真.webp", "22222222"), "image-22222222.webp");
  assert.equal(storageName("noext", "33333333"), "noext-33333333.bin");
  assert.equal(storageName("x.weird-ext!", "44444444"), "x-44444444.bin");
});

test("storageName uses a fresh random tag by default", () => {
  const a = storageName("photo.jpg");
  const b = storageName("photo.jpg");
  assert.match(a, /^photo-[0-9a-f]{8}\.jpg$/);
  assert.notEqual(a, b);
});

test("storageName caps long names but keeps -light / -dark", () => {
  const long = `${"very-long-descriptive-name-".repeat(5)}dark.svg`;
  const out = storageName(long, "55555555");
  assert.ok(out.length <= 60 + 1 + 8 + 4, out);
  assert.match(out, /-dark-55555555\.svg$/);
});

test("storageName doesn't stack tags on a re-uploaded file", () => {
  assert.equal(storageName("map-light-3f9a2c1b.svg", "66666666"), "map-light-66666666.svg");
});

test("displayName strips the tag; old UUID names have none", () => {
  assert.equal(displayName("map-light-3f9a2c1b.svg"), "map-light.svg");
  assert.equal(displayName("0b2ba5e6-8ce6-4942-a481-3b37e05b6d66.svg"), null);
  assert.equal(displayName("plain.svg"), null);
});

test("findPartner matches light/dark files by their readable names", () => {
  const paths = ["map-light-11111111.svg", "other-22222222.png", "map-dark-33333333.svg"];
  assert.deepEqual(findPartner("map-dark-33333333.svg", paths), {
    light: "map-light-11111111.svg",
    dark: "map-dark-33333333.svg",
  });
  assert.equal(findPartner("other-22222222.png", paths), null);
  assert.equal(findPartner("0b2ba5e6-8ce6-4942-a481-3b37e05b6d66.svg", paths), null);
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
const { splitThemedSrc, themedImageMarkdown, pairByName } = await import(
  "@/lib/themed-image"
);
const { markdownToSafeHtml } = await import("@/lib/markdown");
const { bucketPathsIn } = await import("@/lib/media-url");

const P = "https://example.supabase.co/storage/v1/object/public/post-images/";

describe("splitThemedSrc", () => {
  it("resolves a bare dark filename against the light image's folder", () => {
    assert.deepEqual(splitThemedSrc(`${P}aaa.svg#dark=bbb.svg`), {
      light: `${P}aaa.svg`,
      dark: `${P}bbb.svg`,
    });
  });

  it("accepts a full http(s) URL for the dark half", () => {
    assert.deepEqual(splitThemedSrc(`${P}aaa.svg#dark=${P}bbb.svg`), {
      light: `${P}aaa.svg`,
      dark: `${P}bbb.svg`,
    });
  });

  it("rejects unsafe or empty dark values and plain images", () => {
    assert.equal(splitThemedSrc(`${P}a.svg#dark=javascript:alert(1)`), null);
    assert.equal(splitThemedSrc(`${P}a.svg#dark=//evil.example/x.svg`), null);
    assert.equal(splitThemedSrc(`${P}a.svg#dark=`), null);
    assert.equal(splitThemedSrc(`${P}a.svg`), null);
    assert.equal(splitThemedSrc(`${P}a.svg#section`), null);
  });
});

describe("themedImageMarkdown", () => {
  it("writes just the dark filename when both share a folder", () => {
    assert.equal(
      themedImageMarkdown("Map", `${P}a.svg`, `${P}b.svg`),
      `![Map](${P}a.svg#dark=b.svg)`,
    );
  });
  it("keeps the full dark URL when folders differ", () => {
    assert.equal(
      themedImageMarkdown("", `${P}a.svg`, "https://cdn.example/b.svg"),
      `![](${P}a.svg#dark=https://cdn.example/b.svg)`,
    );
  });
});

describe("pairByName", () => {
  it("pairs -light / -dark files regardless of order", () => {
    const l = "f1lab-compare-map-2026-monza-qualifying-GAS-RUS-light.svg";
    const d = "f1lab-compare-map-2026-monza-qualifying-GAS-RUS-dark.svg";
    assert.deepEqual(pairByName(l, d), { light: 0, dark: 1 });
    assert.deepEqual(pairByName(d, l), { light: 1, dark: 0 });
    assert.deepEqual(pairByName("Map_Dark.PNG", "map_light.png"), {
      light: 1,
      dark: 0,
    });
  });
  it("refuses mismatched names", () => {
    assert.equal(pairByName("a-light.svg", "b-dark.svg"), null);
    assert.equal(pairByName("a-light.svg", "a-light.png"), null);
    assert.equal(pairByName("a.svg", "b.svg"), null);
  });
});

describe("markdown rendering of a pair", () => {
  it("emits two classed, lazy images with the shared alt text", async () => {
    const html = await markdownToSafeHtml(`![Monza](${P}aaa.svg#dark=bbb.svg)`);
    assert.match(html, new RegExp(`<img src="${P}aaa.svg" alt="Monza" class="themed-light" loading="lazy"`));
    assert.match(html, new RegExp(`<img src="${P}bbb.svg" alt="Monza" class="themed-dark" loading="lazy"`));
    assert.doesNotMatch(html, /#dark=/);
  });

  it("stamps each half with its own stored dimensions", async () => {
    const dims = new Map([
      ["aaa.svg", { width: 1000, height: 776 }],
      ["bbb.svg", { width: 1000, height: 777 }],
    ]);
    const html = await markdownToSafeHtml(`![m](${P}aaa.svg#dark=bbb.svg)`, dims);
    assert.match(html, /aaa\.svg"[^>]*height="776"/);
    assert.match(html, /bbb\.svg"[^>]*height="777"/);
  });

  it("leaves ordinary images alone and never lets authors set classes", async () => {
    const html = await markdownToSafeHtml(`![x](${P}a.png)\n\n<img class="themed-dark" src="${P}z.png">`);
    assert.equal((html.match(/<img/g) ?? []).length, 1);
    // The only classes are the figure/link ones the pipeline adds itself.
    assert.doesNotMatch(html, /themed-|<img[^>]*class=/);
  });
});

describe("bucketPathsIn with pairs", () => {
  it("returns both halves of a pair", () => {
    assert.deepEqual(bucketPathsIn(`![m](${P}aaa.svg#dark=bbb.svg)`), [
      "aaa.svg",
      "bbb.svg",
    ]);
  });
});

const { svgDimensions } = await import("@/lib/svg-size");

describe("svgDimensions", () => {
  it("reads numeric width/height", () => {
    assert.deepEqual(
      svgDimensions('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="1000" height="776" viewBox="0 0 10 10">'),
      { width: 1000, height: 776 },
    );
  });
  it("falls back to the viewBox for relative sizes", () => {
    assert.deepEqual(
      svgDimensions('<svg width="100%" viewBox="0 0 640.4 480">'),
      { width: 640, height: 480 },
    );
  });
  it("returns null with nothing usable", () => {
    assert.equal(svgDimensions('<svg width="100%">'), null);
    assert.equal(svgDimensions("not an svg"), null);
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  footerSocialLinks,
  parseSiteSocials,
  SITE_SOCIALS,
  validateSiteSocials,
} from "@/lib/site-socials";
import { SOCIAL_ICON_PATHS } from "@/lib/social-icons";

test("every site social has an icon", () => {
  for (const { key } of SITE_SOCIALS) {
    assert.ok(SOCIAL_ICON_PATHS[key], `missing icon for ${key}`);
  }
});

test("empty fields are dropped, filled ones kept", () => {
  const r = validateSiteSocials({
    x: "https://x.com/example",
    youtube: "   ",
    threads: "",
  });
  assert.deepEqual(r, { ok: true, links: { x: "https://x.com/example" } });
});

test("a bare domain gets https:// added", () => {
  const r = validateSiteSocials({ instagram: "instagram.com/example" });
  assert.deepEqual(r, {
    ok: true,
    links: { instagram: "https://instagram.com/example" },
  });
});

test("non-http and malformed links are rejected with the field name", () => {
  for (const bad of ["javascript:alert(1)", "ftp://example.com", "https://localhost"]) {
    const r = validateSiteSocials({ reddit: bad });
    assert.equal(r.ok, false, bad);
    if (!r.ok) assert.match(r.error, /Reddit/);
  }
});

test("unknown keys are ignored", () => {
  const r = validateSiteSocials({ myspace: "https://example.com" });
  assert.deepEqual(r, { ok: true, links: {} });
});

test("parse tolerates junk from the database", () => {
  assert.deepEqual(parseSiteSocials(null), {});
  assert.deepEqual(parseSiteSocials([]), {});
  assert.deepEqual(
    parseSiteSocials({ x: "https://x.com/example", tiktok: 5, other: "https://example.com" }),
    { x: "https://x.com/example" },
  );
});

test("footer links follow the configured order and skip unsafe values", () => {
  const links = footerSocialLinks({
    youtube: "https://www.youtube.com/@example",
    threads: "https://www.threads.net/@example",
    x: "javascript:alert(1)",
  });
  assert.deepEqual(
    links.map((l) => l.key),
    ["threads", "youtube"],
  );
  assert.equal(links[0].label, "Threads");
  assert.equal(links[0].path, SOCIAL_ICON_PATHS.threads);
});

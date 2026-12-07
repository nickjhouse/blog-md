import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  CALLBACK_PATH,
  buildConnectUrl,
  connectBaseUrl,
  pkceChallenge,
  randomToken,
  sameString,
  seal,
  unseal,
} from "@/lib/setup/oauth";

test("pkceChallenge is the base64url SHA-256 of the verifier", async () => {
  const verifier = "some-verifier-0123456789-abcdefghijklmnopqrstuv";
  const expected = createHash("sha256").update(verifier).digest("base64url");
  assert.equal(await pkceChallenge(verifier), expected);
});

test("randomToken is URL-safe and the right length", () => {
  const t = randomToken(32);
  assert.match(t, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(t, randomToken(32));
  assert.equal(randomToken(48).length, 64);
});

test("connectBaseUrl defaults to blog-md.com and only allows https (or local http)", () => {
  assert.equal(connectBaseUrl(undefined), "https://blog-md.com");
  assert.equal(connectBaseUrl("  "), "https://blog-md.com");
  assert.equal(connectBaseUrl("https://example.com/"), "https://example.com");
  assert.equal(connectBaseUrl("https://example.com/helper/"), "https://example.com/helper");
  assert.equal(connectBaseUrl("http://localhost:8787"), "http://localhost:8787");
  assert.equal(connectBaseUrl("http://example.com"), null);
  assert.equal(connectBaseUrl("https://user:pw@example.com"), null);
  assert.equal(connectBaseUrl("not a url"), null);
});

test("buildConnectUrl carries return, state and challenge", () => {
  const u = new URL(
    buildConnectUrl("https://blog-md.com", {
      returnTo: `https://my.blog${CALLBACK_PATH}`,
      state: "s1",
      challenge: "c1",
    }),
  );
  assert.equal(u.origin + u.pathname, "https://blog-md.com/connect/supabase");
  assert.equal(u.searchParams.get("return"), "https://my.blog/api/setup/supabase/callback");
  assert.equal(u.searchParams.get("state"), "s1");
  assert.equal(u.searchParams.get("code_challenge"), "c1");
});

test("seal/unseal round-trips and rejects tampering, expiry and the wrong password", async () => {
  const now = Date.now();
  const sealed = await seal("pw-123456789012", { token: "sbp_x" }, now + 60_000);
  assert.ok(!sealed.includes("sbp_x"));
  assert.deepEqual(await unseal("pw-123456789012", sealed, now), {
    token: "sbp_x",
  });
  assert.equal(await unseal("other-password-1", sealed, now), null);
  assert.equal(await unseal("pw-123456789012", sealed, now + 61_000), null);
  const [iv, ct] = sealed.split(".");
  const flipped = ct.slice(0, -2) + (ct.at(-2) === "A" ? "B" : "A") + ct.at(-1);
  assert.equal(await unseal("pw-123456789012", `${iv}.${flipped}`, now), null);
  assert.equal(await unseal("pw-123456789012", "garbage", now), null);
  assert.equal(await unseal("pw-123456789012", undefined, now), null);
  assert.equal(await unseal("", sealed, now), null);
});

test("sameString", () => {
  assert.ok(sameString("abc", "abc"));
  assert.ok(!sameString("abc", "abd"));
  assert.ok(!sameString("abc", "ab"));
});

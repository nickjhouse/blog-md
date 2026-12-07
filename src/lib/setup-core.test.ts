import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isMigrationVersionClash,
  mergeAllowList,
  passwordMatches,
  pendingMigrations,
  projectRefFromUrl,
  signUnlockToken,
  validateFinishInput,
  verifyUnlockToken,
} from "@/lib/setup/core";
import { MIGRATIONS } from "@/lib/setup/migrations.generated";
import { renderMigrationsModule } from "../../scripts/gen-setup-migrations.mjs";
import { readFileSync } from "node:fs";

test("projectRefFromUrl accepts only https://<20-char ref>.supabase.co", () => {
  assert.equal(projectRefFromUrl("https://abcdefghijklmnopqrst.supabase.co"), "abcdefghijklmnopqrst");
  assert.equal(projectRefFromUrl("https://abcdefghijklmnopqrst.supabase.co/"), "abcdefghijklmnopqrst");
  assert.equal(projectRefFromUrl("http://abcdefghijklmnopqrst.supabase.co"), null);
  assert.equal(projectRefFromUrl("https://db.example.com"), null);
  assert.equal(projectRefFromUrl("https://evil.com/abcdefghijklmnopqrst.supabase.co"), null);
  assert.equal(projectRefFromUrl("not a url"), null);
});

test("pendingMigrations keeps order and skips applied names", () => {
  const all = [{ name: "0001_a" }, { name: "0002_b" }, { name: "0003_c" }];
  assert.deepEqual(pendingMigrations(all, ["0002_b"]).map((m) => m.name), ["0001_a", "0003_c"]);
  assert.deepEqual(pendingMigrations(all, []).length, 3);
});

test("bundled migrations are sorted, unique, and include the setup lock", () => {
  const names = MIGRATIONS.map((m) => m.name);
  assert.deepEqual([...names].sort(), names);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.includes("0001_init"));
  assert.ok(names.some((n) => n.endsWith("_setup_completed_at")));
});

test("migrations.generated.ts is in sync with supabase/migrations (run `npm run gen:migrations`)", () => {
  const onDisk = readFileSync(new URL("./setup/migrations.generated.ts", import.meta.url), "utf8");
  assert.equal(onDisk, renderMigrationsModule());
});

test("mergeAllowList appends once and keeps existing entries", () => {
  assert.equal(mergeAllowList(null, "https://a.dev/**"), "https://a.dev/**");
  assert.equal(mergeAllowList("http://localhost:3000/**", "https://a.dev/**"), "http://localhost:3000/**,https://a.dev/**");
  assert.equal(mergeAllowList("https://a.dev/**, x", "https://a.dev/**"), "https://a.dev/**,x");
});

test("passwordMatches is exact and rejects an empty expected password", async () => {
  assert.equal(await passwordMatches("hunter2-long", "hunter2-long"), true);
  assert.equal(await passwordMatches("hunter2-long ", "hunter2-long"), false);
  assert.equal(await passwordMatches("", ""), false);
});

test("unlock tokens verify, expire, and are bound to the password", async () => {
  const now = 1_000_000;
  const token = await signUnlockToken("pw-one", now + 60_000);
  assert.equal(await verifyUnlockToken("pw-one", token, now), true);
  assert.equal(await verifyUnlockToken("pw-two", token, now), false);
  assert.equal(await verifyUnlockToken("pw-one", token, now + 60_001), false);
  // Tampered expiry invalidates the MAC.
  const forged = token.replace(/^\d+/, String(now + 999_999));
  assert.equal(await verifyUnlockToken("pw-one", forged, now), false);
  assert.equal(await verifyUnlockToken("pw-one", "garbage", now), false);
  assert.equal(await verifyUnlockToken("", token, now), false);
});

test("validateFinishInput normalizes and rejects bad input", () => {
  const good = {
    email: " Me@Example.com ",
    password: "correct horse battery",
    username: "nick",
    siteName: " My Blog ",
    siteDescription: "",
    contactEmail: "",
  };
  const r = validateFinishInput(good);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.email, "me@example.com");
    assert.equal(r.value.siteName, "My Blog");
  }
  assert.equal(validateFinishInput({ ...good, email: "nope" }).ok, false);
  assert.equal(validateFinishInput({ ...good, password: "short" }).ok, false);
  assert.equal(validateFinishInput({ ...good, username: "a_b" }).ok, false);
  assert.equal(validateFinishInput({ ...good, siteName: "" }).ok, false);
  assert.equal(validateFinishInput({ ...good, contactEmail: "x@" }).ok, false);
  assert.equal(validateFinishInput(null).ok, false);
});

test("isMigrationVersionClash spots a same-second history clash only", () => {
  assert.equal(
    isMigrationVersionClash(
      'duplicate key value violates unique constraint "schema_migrations_pkey"',
    ),
    true,
  );
  assert.equal(isMigrationVersionClash('relation "profiles" already exists'), false);
  assert.equal(isMigrationVersionClash("syntax error at or near \"x\""), false);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MIN_SETUP_PASSWORD,
  isMigrationVersionClash,
  isPlaceholderSetting,
  latestSchemaVersion,
  migrationNumber,
  migrationsAfter,
  mergeAllowList,
  passwordMatches,
  pendingMigrations,
  projectRefFromUrl,
  setupPasswordProblem,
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

test("every migration from 0012 on raises schema_version to its own number", () => {
  for (const m of MIGRATIONS) {
    const n = migrationNumber(m.name);
    if (n < 12) continue;
    assert.match(
      m.sql,
      new RegExp(`set\\s+schema_version\\s*=\\s*greatest\\(\\s*schema_version\\s*,\\s*${n}\\s*\\)`, "i"),
      `${m.name} must end with: update public.site_settings set schema_version = greatest(schema_version, ${n});`,
    );
  }
});

test("migrationsAfter skips what the version or the history already covers", () => {
  const all = [{ name: "0009_a" }, { name: "0010_b" }, { name: "0011_c" }, { name: "0012_d" }];
  assert.deepEqual(migrationsAfter(all, 10, []).map((m) => m.name), ["0011_c", "0012_d"]);
  assert.deepEqual(migrationsAfter(all, 9, ["0010_b"]).map((m) => m.name), ["0011_c", "0012_d"]);
  assert.deepEqual(migrationsAfter(all, 12, []), []);
  assert.equal(latestSchemaVersion(all), 12);
  assert.equal(migrationNumber("0012_schema_version"), 12);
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

test("setupPasswordProblem rejects the shipped placeholders and short passwords", () => {
  // Every placeholder .dev.vars.example has shipped, and the current one.
  const shipped = readFileSync(".dev.vars.example", "utf8").match(/^SETUP_PASSWORD=(.*)$/m)?.[1] ?? "";
  assert.ok(shipped, ".dev.vars.example should carry a SETUP_PASSWORD placeholder");
  assert.notEqual(setupPasswordProblem(shipped), null);
  assert.notEqual(setupPasswordProblem("choose-a-long-random-password"), null);
  assert.notEqual(setupPasswordProblem("  Choose-A-Long-Random-Password "), null);
  assert.notEqual(setupPasswordProblem("x".repeat(MIN_SETUP_PASSWORD - 1)), null);
  assert.equal(setupPasswordProblem("x".repeat(MIN_SETUP_PASSWORD)), null);
  assert.equal(setupPasswordProblem("correct horse battery staple"), null);
  // Empty is reported as missing, not as a problem.
  assert.equal(setupPasswordProblem(""), null);
});

test("isPlaceholderSetting spots the .dev.vars.example Supabase placeholders", () => {
  const example = readFileSync(".dev.vars.example", "utf8");
  for (const key of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"]) {
    const v = example.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1] ?? "";
    assert.equal(isPlaceholderSetting(v), true, key);
  }
  assert.equal(isPlaceholderSetting("https://abcdefghijklmnopqrst.supabase.co"), false);
  assert.equal(isPlaceholderSetting("sb_publishable_Ab3dEf9hIjKlMnOp"), false);
  assert.equal(isPlaceholderSetting("sb_secret_Ab3dEf9hIjKlMnOp"), false);
});

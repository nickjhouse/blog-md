import { test } from "node:test";
import assert from "node:assert/strict";
import { decideGoogleSignIn } from "@/lib/google-signin-core";

test("admin toggle off always hides the Google button", () => {
  assert.equal(decideGoogleSignIn(false, "enabled"), false);
  assert.equal(decideGoogleSignIn(false, "unknown"), false);
  assert.equal(decideGoogleSignIn(false, "disabled"), false);
});

test("Google not enabled in Supabase hides the button even when toggled on", () => {
  assert.equal(decideGoogleSignIn(true, "disabled"), false);
  assert.equal(decideGoogleSignIn(null, "disabled"), false);
});

test("toggle on (or not migrated yet) shows it when Google works or can't be checked", () => {
  assert.equal(decideGoogleSignIn(true, "enabled"), true);
  assert.equal(decideGoogleSignIn(true, "unknown"), true);
  assert.equal(decideGoogleSignIn(null, "enabled"), true);
  assert.equal(decideGoogleSignIn(null, "unknown"), true);
});

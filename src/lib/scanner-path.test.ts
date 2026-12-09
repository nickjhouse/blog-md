import { test } from "node:test";
import assert from "node:assert/strict";
import { isScannerPath } from "@/lib/scanner-path";

test("flags common vulnerability-scanner probes", () => {
  for (const p of [
    "/.env",
    "/api/staging/.env",
    "/.git/config",
    "/.aws/credentials",
    "/wp-login.php",
    "/wp-admin/",
    "/xmlrpc.php",
    "/phpmyadmin/index.php",
    "/cgi-bin/test",
    "/config.yml",
    "/backup.sql",
  ]) {
    assert.equal(isScannerPath(p), true, p);
  }
});

test("leaves real site paths alone", () => {
  for (const p of [
    "/",
    "/post/my-first-post",
    "/feed.xml",
    "/category/news/feed.xml",
    "/sitemap.xml",
    "/robots.txt",
    "/runtime-config.js",
    "/brand-logo",
    "/.well-known/security.txt",
    "/.well-known",
    "/admin/settings/identity",
    "/api/me",
    "/author/nick",
  ]) {
    assert.equal(isScannerPath(p), false, p);
  }
});

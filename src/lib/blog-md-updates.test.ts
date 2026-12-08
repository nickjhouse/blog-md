import { test } from "node:test";
import assert from "node:assert/strict";
import { STUCK_AFTER_MS, decideUpdateStatus, parseCommitFeed } from "@/lib/blog-md-updates";

const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);

const feedXml = `<?xml version="1.0"?><feed>
  <entry><id>tag:github.com,2008:Grit::Commit/${C}</id><title>
        Merge pull request #3 &amp; more
    </title><updated>2026-12-08T19:44:14Z</updated></entry>
  <entry><id>tag:github.com,2008:Grit::Commit/${B}</id><title>Two</title><updated>2026-12-07T00:00:00Z</updated></entry>
  <entry><id>tag:github.com,2008:Grit::Commit/${A}</id><title>One</title><updated>2026-12-06T00:00:00Z</updated></entry>
</feed>`;

test("parseCommitFeed reads sha, date and title, newest first", () => {
  const feed = parseCommitFeed(feedXml);
  assert.equal(feed.length, 3);
  assert.deepEqual(feed[0], { sha: C, date: "2026-12-08T19:44:14Z", title: "Merge pull request #3 & more" });
  assert.equal(feed[2].sha, A);
  assert.deepEqual(parseCommitFeed("not xml"), []);
});

test("decideUpdateStatus", () => {
  const feed = parseCommitFeed(feedXml);
  const latest = Date.parse(feed[0].date);
  assert.equal(decideUpdateStatus("", feed, latest).kind, "not-set-up");
  assert.equal(decideUpdateStatus(A, null, latest).kind, "unknown");
  assert.equal(decideUpdateStatus(C, feed, latest).kind, "current");
  const behind = decideUpdateStatus(A, feed, latest + 1000);
  assert.equal(behind.kind, "behind");
  assert.equal(behind.kind === "behind" && behind.newer, 2);
  assert.equal(decideUpdateStatus(A, feed, latest + STUCK_AFTER_MS + 1).kind, "stuck");
  const old = decideUpdateStatus("d".repeat(40), feed, latest);
  assert.equal(old.kind === "behind" && old.newer, null);
});

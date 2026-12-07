import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existingInternalCronToken, internalCronToken, jobsFor } from "@/lib/cron-internal";

describe("jobsFor", () => {
  it("runs only the newsletter sweep on ordinary ticks", () => {
    assert.deepEqual(jobsFor(new Date("2026-12-07T15:15:00Z")), ["newsletter"]);
    assert.deepEqual(jobsFor(new Date("2026-12-07T03:15:00Z")), ["newsletter"]);
    assert.deepEqual(jobsFor(new Date("2026-12-07T02:45:00Z")), ["newsletter"]);
  });

  it("adds the backup on the 03:00 UTC tick (even if it fires a little late)", () => {
    assert.deepEqual(jobsFor(new Date("2026-12-07T03:00:00Z")), ["newsletter", "backup"]);
    assert.deepEqual(jobsFor(new Date("2026-12-07T03:00:42Z")), ["newsletter", "backup"]);
  });
});

describe("internal cron token", () => {
  it("is absent until minted, then stable and 256-bit hex", () => {
    assert.equal(existingInternalCronToken(), null);
    const t = internalCronToken();
    assert.match(t, /^[0-9a-f]{64}$/);
    assert.equal(internalCronToken(), t);
    assert.equal(existingInternalCronToken(), t);
  });
});

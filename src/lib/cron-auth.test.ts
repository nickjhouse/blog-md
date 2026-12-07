import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextRequest } from "next/server";
import { authorizedCron } from "@/lib/cron-auth";
import { INTERNAL_CRON_HEADER, internalCronToken } from "@/lib/cron-internal";

const req = (headers: Record<string, string>) =>
  ({ headers: new Headers(headers) }) as unknown as NextRequest;

describe("authorizedCron", () => {
  it("rejects an internal header before any token was minted in this isolate", async () => {
    delete process.env.CRON_SECRET;
    assert.equal(await authorizedCron(req({ [INTERNAL_CRON_HEADER]: "" })), false);
    assert.equal(await authorizedCron(req({ [INTERNAL_CRON_HEADER]: "guess" })), false);
  });

  it("accepts this isolate's internal token and rejects any other value", async () => {
    const token = internalCronToken();
    assert.equal(await authorizedCron(req({ [INTERNAL_CRON_HEADER]: token })), true);
    assert.equal(await authorizedCron(req({ [INTERNAL_CRON_HEADER]: token + "x" })), false);
    assert.equal(await authorizedCron(req({})), false);
  });

  it("still accepts the CRON_SECRET bearer (pg_cron + deploy script)", async () => {
    process.env.CRON_SECRET = "s3cret-value";
    assert.equal(await authorizedCron(req({ authorization: "Bearer s3cret-value" })), true);
    assert.equal(await authorizedCron(req({ authorization: "Bearer nope" })), false);
    delete process.env.CRON_SECRET;
    assert.equal(await authorizedCron(req({ authorization: "Bearer " })), false);
  });
});

import { test } from "node:test";
import assert from "node:assert/strict";

import { bangkokDayStart, DAILY_LIMIT, publishNextQueued } from "../lib/publishQueue";

function fakePrisma(doneToday: number, drafts: number) {
  const calls: any = { updated: null, take: null };
  const article = {
    count: async () => doneToday,
    findMany: async ({ take }: { take: number }) => {
      calls.take = take;
      return Array.from({ length: Math.min(take, drafts) }, (_, i) => ({ id: `id${i}`, slug: `s${i}` }));
    },
    updateMany: async (args: unknown) => { calls.updated = args; return { count: 0 }; },
  };
  return { prisma: { article } as any, calls };
}

test("Bangkok day starts at 17:00 UTC", () => {
  assert.equal(bangkokDayStart(new Date("2027-01-02T00:00:00Z")).toISOString(), "2027-01-01T17:00:00.000Z");
  assert.equal(bangkokDayStart(new Date("2027-01-01T16:59:59Z")).toISOString(), "2026-12-31T17:00:00.000Z");
});

test("publishes up to the daily limit, drafts only", async () => {
  const { prisma, calls } = fakePrisma(0, 50);
  const slugs = await publishNextQueued(prisma);
  assert.equal(slugs.length, DAILY_LIMIT);
  assert.equal(calls.updated.where.status, "draft");
  assert.equal(calls.updated.data.status, "published");
});

test("a second run on the same day publishes nothing more", async () => {
  const { prisma, calls } = fakePrisma(DAILY_LIMIT, 50);
  assert.deepEqual(await publishNextQueued(prisma), []);
  assert.equal(calls.updated, null);
});

test("empty queue does not write", async () => {
  const { prisma, calls } = fakePrisma(0, 0);
  assert.deepEqual(await publishNextQueued(prisma), []);
  assert.equal(calls.updated, null);
});

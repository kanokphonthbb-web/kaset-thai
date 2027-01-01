import type { PrismaClient } from "@prisma/client";

/** Drafts carrying this phase are released by /api/cron/publish-queue. */
export const QUEUE_PHASE = "Queue2701";
export const DAILY_LIMIT = 20;

/** Midnight in Bangkok (UTC+7) of the day that contains `now`. */
export function bangkokDayStart(now: Date): Date {
  const offset = 7 * 60 * 60 * 1000;
  const day = 24 * 60 * 60 * 1000;
  return new Date(Math.floor((now.getTime() + offset) / day) * day - offset);
}

/**
 * Publish the next queued drafts: lowest priority value first, then oldest.
 * Safe to call twice in one day, the daily limit counts what already went out.
 */
export async function publishNextQueued(
  prisma: Pick<PrismaClient, "article">,
  now: Date = new Date(),
): Promise<string[]> {
  const doneToday = await prisma.article.count({
    where: { status: "published", phase: QUEUE_PHASE, publishedAt: { gte: bangkokDayStart(now) } },
  });
  const take = DAILY_LIMIT - doneToday;
  if (take <= 0) return [];

  const next = await prisma.article.findMany({
    where: { status: "draft", phase: QUEUE_PHASE, content: { not: "" } },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    take,
    select: { id: true, slug: true },
  });
  if (next.length === 0) return [];

  await prisma.article.updateMany({
    where: { id: { in: next.map((a) => a.id) }, status: "draft" },
    data: { status: "published", publishedAt: now, contentUpdatedAt: now },
  });
  return next.map((a) => a.slug);
}

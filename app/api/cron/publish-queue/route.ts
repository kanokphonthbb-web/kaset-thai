import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { ARTICLES_CACHE_TAG } from "@/lib/articleListCache";
import { publishNextQueued } from "@/lib/publishQueue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Vercel Cron → GET /api/cron/publish-queue (schedule in vercel.json)
// Publishes content, so it refuses to run at all without CRON_SECRET.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const slugs = await publishNextQueued(prisma);
  if (slugs.length > 0) {
    revalidateTag(ARTICLES_CACHE_TAG);
    for (const path of ["/", "/blog", "/feed.xml", "/sitemap.xml"]) revalidatePath(path);
    revalidatePath("/blog/category/[slug]", "page");
    for (const slug of slugs) revalidatePath(`/articles/${slug}`);
  }
  return NextResponse.json({ published: slugs.length, slugs });
}

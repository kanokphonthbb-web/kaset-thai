import { NextResponse } from "next/server";
import { searchContent, type SearchResult } from "@/lib/data";
import { getArticleSearchIndex, searchArticleIndex } from "@/lib/articleListCache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (!q) return NextResponse.json({ results: [] });

  // 1) เนื้อหา static (หมวด/บทความ/เครื่องมือ/โรค/พืช)
  const staticResults = searchContent(q);

  // 2) บทความจากระบบหลังบ้าน (CMS) ที่เผยแพร่แล้ว
  // อ่านจาก index ในหน่วยความจำ (รีเฟรชชั่วโมงละครั้ง) แทนการ scan ตาราง Article ทุกครั้งที่ค้นหา
  let cmsResults: SearchResult[] = [];
  try {
    const posts = searchArticleIndex(await getArticleSearchIndex(), q, 20);
    cmsResults = posts.map((p) => ({
      type: "บทความ" as const,
      title: p.title,
      description: p.excerpt,
      href: `/articles/${p.slug}`,
      icon: "📝",
    }));
  } catch {
    cmsResults = [];
  }

  // รวม + ตัดซ้ำตาม href (บทความ CMS มาก่อน static ที่ href เดียวกัน)
  const seen = new Set<string>();
  const results: SearchResult[] = [];
  for (const r of [...cmsResults, ...staticResults]) {
    if (seen.has(r.href + r.title)) continue;
    seen.add(r.href + r.title);
    results.push(r);
  }

  return NextResponse.json(
    { results },
    { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}

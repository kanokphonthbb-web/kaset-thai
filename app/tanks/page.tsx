import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { prisma } from "@/lib/prisma";
import { pageMeta } from "@/lib/seo";

export const revalidate = 3600;

export const metadata = pageMeta({
  title: "ถังพลาสติกและถังเพื่อการเกษตร",
  description:
    "รวมบทความเรื่องถังพลาสติก ถังเก็บน้ำ ถังหมัก ถัง IBC ถัง 200 ลิตรมือสอง และถังขยะ เลือกวัสดุ ขนาด และใช้งานให้ปลอดภัยในงานเกษตร",
  path: "/tanks",
});

export default async function TanksPage() {
  let posts: { slug: string; title: string; excerpt: string; coverImage: string }[] = [];
  try {
    posts = await prisma.article.findMany({
      where: { status: "published", phase: "Tank2611" },
      orderBy: { slug: "asc" },
      select: { slug: true, title: true, excerpt: true, coverImage: true },
    });
  } catch {
    posts = [];
  }

  return (
    <>
      <Header />
      <main>
        <section className="bg-mist">
          <div className="container-x py-16">
            <span className="eyebrow">ถังพลาสติก</span>
            <h1 className="mt-4 font-display text-4xl font-bold text-ink">
              ถังพลาสติกและถังเพื่อการเกษตร
            </h1>
            <p className="mt-3 max-w-2xl text-stone">
              เลือกถังให้เหมาะกับงาน ตั้งแต่เก็บน้ำ หมักปุ๋ย เลี้ยงปลา เก็บอาหารสัตว์ ไปจนถึงถังขยะในฟาร์ม
              พร้อมข้อควรระวังเรื่องวัสดุและถังมือสอง
            </p>
          </div>
        </section>
        <section className="bg-paper py-20">
          <div className="container-x">
            {posts.length === 0 ? (
              <div className="rounded-2xl bg-mist p-12 text-center text-stone">
                ยังไม่มีบทความที่เผยแพร่
              </div>
            ) : (
              <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
                {posts.map((p) => (
                  <li key={p.slug}>
                    <Link href={`/articles/${p.slug}`} className="group flex h-full flex-col">
                      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-linen">
                        {p.coverImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.coverImage}
                            alt={p.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <span className="grid h-full w-full place-items-center text-4xl" aria-hidden>
                            🛢️
                          </span>
                        )}
                      </div>
                      <h2 className="mt-4 font-display text-lg font-bold text-ink">{p.title}</h2>
                      <p className="mt-2 text-sm text-stone">{p.excerpt}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { prisma } from "@/lib/prisma";
import { pageMeta } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";
import { baht } from "@/lib/format";
import { computePriceChange } from "@/lib/calc/priceChange";
import { PRODUCT_SLUGS, nameForSlug, slugForName } from "@/lib/agri-data/slugs";

// ISR: ข้อมูล NABC อัปเดตรายวัน — สร้างตามคำขอครั้งแรก แล้ว revalidate ทุก 5 นาที
export const revalidate = 300;
export const dynamicParams = true;

const MIN_POINTS_FOR_INDEX = 5;
const PRICE_TYPE_LABEL: Record<string, string> = {
  market: "ราคาตลาด",
  "farm-gate": "ราคาหน้าฟาร์ม/เกษตรกรขายได้",
  wholesale: "ราคาขายส่ง",
  retail: "ราคาขายปลีก",
};
const dateTh = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });

export function generateStaticParams() {
  return [] as { product: string }[]; // on-demand ISR (ไม่ query DB ตอน build)
}

async function load(slug: string) {
  const nameTh = nameForSlug(slug);
  if (!nameTh) return null;
  try {
    const product = await prisma.agriProduct.findFirst({ where: { nameTh } });
    if (!product) return null;
    const snaps = await prisma.agriPriceSnapshot.findMany({
      where: { productId: product.id },
      orderBy: { sourceDate: "asc" },
    });
    const byType = new Map<string, typeof snaps>();
    for (const s of snaps) byType.set(s.priceType, [...(byType.get(s.priceType) ?? []), s]);
    const type = [...byType.entries()].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? "market";
    // 1 จุดต่อวัน (ค่าเฉลี่ยของแถวในวันนั้น) ใช้เฉพาะ priceType หลัก
    const perDay = new Map<string, number[]>();
    for (const s of byType.get(type) ?? []) {
      if (s.priceAvg == null) continue;
      const k = s.sourceDate.toISOString().slice(0, 10);
      perDay.set(k, [...(perDay.get(k) ?? []), s.priceAvg]);
    }
    const series = [...perDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, v]) => ({ date: d, value: v.reduce((x, y) => x + y, 0) / v.length }));
    const siblings = await prisma.agriProduct.findMany({
      where: { category: product.category, NOT: { id: product.id } },
      select: { nameTh: true },
    });
    return { product, type, series, siblings: siblings.map((s) => s.nameTh) };
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: { product: string } }): Promise<Metadata> {
  const data = await load(params.product);
  if (!data) return pageMeta({ title: "ไม่พบสินค้า", description: "ไม่พบหน้าราคาสินค้าที่ต้องการ", noindex: true });
  const last = data.series.at(-1);
  const name = data.product.nameTh;
  const title = `ราคา${name} วันนี้ + กราฟย้อนหลัง`.slice(0, 60);
  const description = last
    ? `ราคา${name} ล่าสุด ${baht(last.value)} ${data.product.unit ?? ""} (ข้อมูล ${dateTh.format(new Date(last.date))}) พร้อมกราฟย้อนหลัง ${data.series.length} วัน จากสำนักงานเศรษฐกิจการเกษตร (สศก.) อัปเดตรายวัน`.slice(0, 160)
    : `ราคา${name} จากสำนักงานเศรษฐกิจการเกษตร (สศก.) พร้อมกราฟย้อนหลัง อัปเดตรายวัน ข้อมูลอ้างอิง ไม่ใช่ราคารับซื้อจริงหน้าโรงงานหรือตลาด`;
  return pageMeta({
    title,
    description,
    path: `/prices/${params.product}`,
    noindex: data.series.length < MIN_POINTS_FOR_INDEX,
  });
}

function Chart({ series }: { series: { date: string; value: number }[] }) {
  const W = 640, H = 220, P = 36;
  const vals = series.map((s) => s.value);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || 1;
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(series.length - 1, 1);
  const y = (v: number) => H - P - ((v - lo) / span) * (H - 2 * P);
  const d = series.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s.value).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="กราฟราคาย้อนหลัง" className="w-full">
      <line x1={P} x2={W - P} y1={H - P} y2={H - P} stroke="currentColor" opacity="0.2" />
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" className="text-leaf" />
      <text x={P} y={14} fontSize="11" fill="currentColor" opacity="0.7">สูงสุด {baht(hi)}</text>
      <text x={P} y={H - 10} fontSize="11" fill="currentColor" opacity="0.7">{dateTh.format(new Date(series[0].date))}</text>
      <text x={W - P} y={H - 10} fontSize="11" textAnchor="end" fill="currentColor" opacity="0.7">{dateTh.format(new Date(series.at(-1)!.date))}</text>
      <text x={W - P} y={14} fontSize="11" textAnchor="end" fill="currentColor" opacity="0.7">ต่ำสุด {baht(lo)}</text>
    </svg>
  );
}

export default async function PriceProductPage({ params }: { params: { product: string } }) {
  const data = await load(params.product);
  if (!data) notFound();
  const { product, series, type, siblings } = data;
  const last = series.at(-1);
  const prev = series.length > 1 ? series[series.length - 2] : null;
  const change = last ? computePriceChange(last.value, prev?.value) : { absolute: null, percent: null };
  const lo = series.length ? Math.min(...series.map((s) => s.value)) : null;
  const hi = series.length ? Math.max(...series.map((s) => s.value)) : null;
  const url = `${SITE_URL}/prices/${params.product}`;
  const name = product.nameTh;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": url, url, name: `ราคา${name}`, inLanguage: "th-TH", isPartOf: { "@id": SITE_URL } },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "หน้าแรก", item: SITE_URL },
          { "@type": "ListItem", position: 2, name: "ราคาสินค้าเกษตร", item: `${SITE_URL}/prices` },
          { "@type": "ListItem", position: 3, name, item: url },
        ],
      },
    ],
  };

  return (
    <>
      <Header />
      <main>
        <section className="bg-mist py-12">
          <div className="container-x">
            <nav className="text-sm text-stone"><Link href="/prices" className="underline">ราคาสินค้าเกษตร</Link> / {name}</nav>
            <h1 className="mt-3 font-display text-3xl font-bold text-ink md:text-4xl">ราคา{name}</h1>
            <p className="mt-2 text-stone">{PRICE_TYPE_LABEL[type] ?? type} · หมวด {product.category} · แหล่งข้อมูล สำนักงานเศรษฐกิจการเกษตร (สศก./NABC)</p>
          </div>
        </section>

        <section className="bg-paper py-10">
          <div className="container-x grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl bg-mist p-6">
              <p className="text-sm text-stone">ราคาล่าสุด{last ? ` (${dateTh.format(new Date(last.date))})` : ""}</p>
              <p className="mt-2 font-display text-3xl font-bold text-ink">
                {last ? baht(last.value) : "ยังไม่มีข้อมูล"}
                {last && product.unit ? <span className="text-base font-normal text-stone"> {product.unit}</span> : null}
              </p>
              {change.absolute != null && change.percent != null ? (
                <p className="mt-2 text-sm text-stone">
                  เทียบข้อมูลวันก่อนหน้าในระบบ: {change.absolute >= 0 ? "+" : ""}{baht(change.absolute)} ({change.percent >= 0 ? "+" : ""}{change.percent.toFixed(1)}%)
                </p>
              ) : (
                <p className="mt-2 text-sm text-stone">ยังไม่มีข้อมูลก่อนหน้าพอจะเทียบการเปลี่ยนแปลง</p>
              )}
              {lo != null && hi != null ? (
                <p className="mt-2 text-sm text-stone">ช่วงที่บันทึกไว้ {baht(lo)} – {baht(hi)} ({series.length} วัน)</p>
              ) : null}
            </div>
            <div className="rounded-2xl bg-linen p-6 lg:col-span-2">
              <h2 className="font-display text-lg font-bold text-ink">กราฟราคาย้อนหลัง</h2>
              {series.length >= 2 ? (
                <Chart series={series} />
              ) : (
                <p className="mt-3 text-stone">ข้อมูลยังไม่พอจะวาดกราฟ (มี {series.length} วัน) จะแสดงเมื่อระบบสะสมข้อมูลได้มากขึ้น</p>
              )}
              <p className="mt-2 text-xs text-stone">กราฟแสดงเฉพาะวันที่ระบบมีข้อมูลจริงจาก สศก. ไม่เติมค่าที่ขาดหาย</p>
            </div>
          </div>
        </section>

        {siblings.length > 0 ? (
          <section className="bg-mist py-10">
            <div className="container-x">
              <h2 className="font-display text-xl font-bold text-ink">สินค้าในหมวดเดียวกัน</h2>
              <ul className="mt-3 flex flex-wrap gap-3">
                {siblings.map((n) => {
                  const s = slugForName(n);
                  return s ? (
                    <li key={n}><Link className="btn-secondary" href={`/prices/${s}`}>{n}</Link></li>
                  ) : null;
                })}
              </ul>
            </div>
          </section>
        ) : null}

        <section className="bg-paper py-10">
          <div className="container-x">
            <h2 className="font-display text-xl font-bold text-ink">เครื่องมือที่เกี่ยวข้อง</h2>
            <div className="mt-3 flex flex-wrap gap-3">
              <Link className="btn-secondary" href="/tools/farm-income-calculator">คำนวณรายได้ฟาร์ม</Link>
              <Link className="btn-secondary" href="/tools/farm-break-even-calculator">คำนวณจุดคุ้มทุน</Link>
              <Link className="btn-secondary" href="/cost-profit">ต้นทุนและกำไร</Link>
              <Link className="btn-secondary" href="/market">ตลาดและการขาย</Link>
            </div>
            <p className="mt-6 text-xs text-stone">
              ข้อมูลจากสำนักงานเศรษฐกิจการเกษตร (สศก.) เป็นข้อมูลรายวัน ไม่ใช่เรียลไทม์ และเป็นราคาอ้างอิงเท่านั้น
              ราคารับซื้อจริงขึ้นกับคุณภาพ พื้นที่ และผู้รับซื้อ ดู <Link href="/data-sources" className="underline">แหล่งข้อมูล</Link>
            </p>
          </div>
        </section>
      </main>
      <Footer />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </>
  );
}

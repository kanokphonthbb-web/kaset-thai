import Link from "next/link";
import Image from "next/image";
import SearchBox from "./SearchBox";
import { statsFor } from "@/lib/data";

export default function Hero({ articleCount }: { articleCount: number }) {
  const stats = statsFor(articleCount);

  return (
    // Phones: an inset rounded "app card". md and up: the full-bleed hero.
    <section className="px-4 pt-3 md:p-0">
      <div className="relative overflow-hidden rounded-[28px] md:rounded-none">
      {/* Real photograph — Thai farmer in a rice paddy */}
      <Image
        src="/images/hero-rice-farmer.webp"
        alt="ชาวนาไทยกำลังดำนาในแปลงข้าว"
        fill
        priority
        quality={65}
        sizes="100vw"
        className="object-cover"
      />
      {/* Dark overlay for text legibility */}
      <div aria-hidden className="absolute inset-0 bg-black/45" />
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/20 to-black/30"
      />

      <div className="container-x relative py-7 md:py-28">
        <div className="mx-auto max-w-3xl text-left md:text-center">
          <Image
            src="/logo.png"
            alt="โลโก้ เกษตรกรไทย"
            width={72}
            height={72}
            sizes="72px"
            className="mx-auto hidden drop-shadow-lg md:block"
          />

          <span className="eyebrow block text-lime-canopy md:mt-4">
            คลังความรู้เกษตรครบวงจร
          </span>

          <h1 className="mt-2 font-display text-4xl font-bold leading-snug text-paper drop-shadow md:mt-5 md:text-6xl">
            เกษตรกรไทย
          </h1>

          <p className="mx-auto mt-2 max-w-2xl text-base font-medium text-paper drop-shadow md:mt-5 md:text-xl">
            คลังความรู้เกษตรครบวงจร สำหรับคนไทยที่อยากปลูกพืช เลี้ยงสัตว์
            และสร้างรายได้จากฟาร์ม
          </p>

          <p className="mx-auto mt-4 hidden max-w-2xl text-base text-paper/90 drop-shadow md:block">
            รวมวิธีปลูกพืช เลี้ยงสัตว์ ดูแลโรคพืชโรคสัตว์ ทำปุ๋ย จัดการดินน้ำ
            โรงเรือน ต้นทุน กำไร และแนวทางขายสินค้าเกษตร อ่านง่าย ทำตามได้จริง
            เหมาะสำหรับมือใหม่และเกษตรกรรายย่อย
          </p>

          {/* Phones get the quick-action grid under the card instead of these two buttons */}
          <div className="mt-8 hidden items-center justify-center gap-3 md:flex">
            <Link href="/plants" className="btn-primary w-full sm:w-auto">
              🌱 เริ่มจากการปลูกพืช
            </Link>
            <Link
              href="/animals"
              className="btn w-full border border-paper bg-transparent font-medium text-paper hover:bg-paper/10 sm:w-auto"
            >
              🐔 เริ่มจากการเลี้ยงสัตว์
            </Link>
          </div>

          {/* White pill search over the photo */}
          <div id="search" className="mx-auto mt-5 max-w-2xl scroll-mt-24 md:mt-10">
            <SearchBox onDark />
          </div>

          {/* Floating dark translucent stats card — the one shadow-driven element */}
          <div className="mx-auto mt-6 max-w-2xl md:mt-12">
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-black/40 p-3 shadow-xl backdrop-blur md:gap-4 md:p-6">
              {stats.map((stat) => (
                <div key={stat.label} className="text-center">
                  <p className="font-display text-lg font-bold text-paper md:text-3xl">
                    {stat.value}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-lime-canopy md:text-sm">
                    {stat.label}
                  </p>
                  <p className="mt-0.5 hidden text-xs text-paper/70 md:block">{stat.hint}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      </div>
    </section>
  );
}

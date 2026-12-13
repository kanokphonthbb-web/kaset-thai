// Read-side ของ EnvSnapshot สำหรับหน้า /weather/[province] — อ่านจาก DB เท่านั้น ไม่เรียก ThaiWater ตอน render
// ล้มเหลว (เช่น ตารางยังไม่ถูก migrate) → คืน null เพื่อให้หน้าแสดง empty state และ build ไม่พัง
import "server-only";
import { prisma } from "@/lib/prisma";
import { findProvinceBySlug } from "@/lib/weather/locations";
import type { DamSummary, RainProvinceSummary, WaterProvinceSummary } from "./thaiwater";

export interface EnvBlock<T> {
  data: T;
  sourceDate: string;
}

export interface DamView extends DamSummary {
  sameProvince: boolean;
  /** storage_percent ย้อนหลังไม่เกิน 30 วัน เรียงเก่า → ใหม่ */
  history: Array<{ date: string; percent: number }>;
}

export interface ProvinceEnv {
  rain: EnvBlock<RainProvinceSummary> | null;
  water: EnvBlock<WaterProvinceSummary> | null;
  dams: DamView[];
}

function parse<T>(json: string): T | null {
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function bangkokDateMinus(days: number): string {
  return new Date(Date.now() + 7 * 3600_000 - days * 86_400_000).toISOString().slice(0, 10);
}

async function latestBlock<T>(kind: string, key: string): Promise<EnvBlock<T> | null> {
  const row = await prisma.envSnapshot.findFirst({
    where: { source: "thaiwater", kind, key },
    orderBy: { sourceDate: "desc" },
    select: { dataJson: true, sourceDate: true },
  });
  if (!row) return null;
  const data = parse<T>(row.dataJson);
  return data ? { data, sourceDate: row.sourceDate } : null;
}

export async function getProvinceEnv(slug: string): Promise<ProvinceEnv | null> {
  try {
    const province = findProvinceBySlug(slug);
    if (!province) return null;

    const [rain, water, damRows] = await Promise.all([
      latestBlock<RainProvinceSummary>("rain-province", slug),
      latestBlock<WaterProvinceSummary>("waterlevel-province", slug),
      prisma.envSnapshot.findMany({
        where: { source: "thaiwater", kind: "dam", sourceDate: { gte: bangkokDateMinus(30) } },
        orderBy: { sourceDate: "desc" },
        select: { key: true, dataJson: true, sourceDate: true },
      }),
    ]);

    // แถวเรียงใหม่→เก่า: แถวแรกของแต่ละเขื่อน = ล่าสุด
    const latest = new Map<string, DamSummary>();
    const hist = new Map<string, Array<{ date: string; percent: number }>>();
    for (const row of damRows) {
      const d = parse<DamSummary>(row.dataJson);
      if (!d) continue;
      if (!latest.has(row.key)) latest.set(row.key, d);
      if (d.storagePercent != null) {
        const h = hist.get(row.key) ?? [];
        h.push({ date: row.sourceDate, percent: d.storagePercent });
        hist.set(row.key, h);
      }
    }

    const dams: DamView[] = [];
    for (const [key, d] of latest) {
      if (d.region !== province.region) continue;
      dams.push({
        ...d,
        sameProvince: d.provinceSlug === slug,
        history: (hist.get(key) ?? []).slice().reverse(),
      });
    }
    dams.sort((a, b) => Number(b.sameProvince) - Number(a.sameProvince) || a.name.localeCompare(b.name, "th"));

    return { rain, water, dams };
  } catch {
    return null;
  }
}

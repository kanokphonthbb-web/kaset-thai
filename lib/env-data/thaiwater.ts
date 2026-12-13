// ThaiWater (สสน. / คลังข้อมูลน้ำแห่งชาติ) — สรุปข้อมูลแบบ pure (ไม่มี server-only) เพื่อเทสต์ได้
// ต้นทางคือ thailand_main ~11MB (เกินเพดาน Next fetch cache 2MB) จึงดึงใน cron วันละครั้ง (thaiwaterFetch.ts)
// แล้วเก็บเฉพาะสรุปรายจังหวัด/รายเขื่อนลง DB — หน้าเว็บอ่านจาก DB เท่านั้น
import { PROVINCES, type ThaiRegion } from "../weather/locations";
import { matchProvinceSlug } from "./locationMatch";

/** ฝน 24 ชม. เกินค่านี้ถือว่าผิดปกติ/เซนเซอร์เพี้ยน */
export const MAX_VALID_RAIN_24H_MM = 1000;
/** สถานีที่ข้อมูลเก่ากว่านี้ (วัน) เทียบกับวันที่ข้อมูลล่าสุดจะถูกทิ้ง */
const MAX_STALE_DAYS = 1;

const REGION_BY_SLUG = new Map<string, ThaiRegion>(PROVINCES.map((p) => [p.slug, p.region]));

export interface DamSummary {
  id: number;
  name: string;
  provinceSlug: string | null;
  provinceTh: string | null;
  region: ThaiRegion | null;
  basin: string | null;
  agency: string | null;
  /** วันที่ข้อมูล YYYY-MM-DD */
  date: string;
  /** ปริมาณน้ำ (ล้าน ลบ.ม.) */
  storageMcm: number | null;
  storagePercent: number | null;
  maxStorageMcm: number | null;
  inflowMcm: number | null;
  releasedMcm: number | null;
  usesWaterPercent: number | null;
}

export interface RainStationTop {
  name: string;
  amphoe: string | null;
  tumbon: string | null;
  mm: number;
  agency: string | null;
}

export interface RainProvinceSummary {
  stationCount: number;
  rainingCount: number;
  maxMm: number;
  avgMm: number;
  top: RainStationTop[];
  /** เวลาข้อมูลล่าสุดของสถานีในจังหวัด ("YYYY-MM-DD HH:mm") */
  datetime: string | null;
}

export interface WaterAlertStation {
  name: string;
  amphoe: string | null;
  basin: string | null;
  storagePercent: number | null;
  /** 1 น้อยวิกฤต, 2 น้อย, 3 ปกติ, 4 มาก, 5 ล้นตลิ่ง (สรุปจากช่วง storage_percent ของข้อมูลจริง) */
  situationLevel: number;
  datetime: string | null;
}

export interface WaterProvinceSummary {
  stationCount: number;
  /** สถานีระดับ 4–5 (น้ำมาก/ล้นตลิ่ง) */
  highCount: number;
  alerts: WaterAlertStation[];
  datetime: string | null;
}

export interface ThaiwaterSummary {
  sourceDate: string;
  dams: DamSummary[];
  rainByProvince: Record<string, RainProvinceSummary>;
  waterByProvince: Record<string, WaterProvinceSummary>;
}

type Obj = Record<string, any>;

/** รองรับทั้ง x.data.data และ x.data */
export function extractRows(section: unknown): Obj[] {
  const s = section as Obj | null | undefined;
  if (!s) return [];
  if (Array.isArray(s.data)) return s.data as Obj[];
  if (s.data && Array.isArray(s.data.data)) return s.data.data as Obj[];
  return [];
}

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
}

function nonNeg(v: unknown): number | null {
  const n = num(v);
  return n != null && n >= 0 ? n : null;
}

function th(o: unknown): string | null {
  const t = (o as Obj | null | undefined)?.th ?? (o as Obj | null | undefined)?.en;
  return typeof t === "string" && t.trim() ? t.trim() : null;
}

function dateOf(dt: unknown): string | null {
  return typeof dt === "string" && /^\d{4}-\d{2}-\d{2}/.test(dt) ? dt.slice(0, 10) : null;
}

function minusDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function bangkokToday(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function maxStr(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

export function summarizeDams(rows: Obj[]): DamSummary[] {
  const out: DamSummary[] = [];
  for (const r of rows) {
    const id = num(r?.dam?.id);
    const name = th(r?.dam?.dam_name);
    const date = dateOf(r?.dam_date);
    if (id == null || !name || !date) continue;
    const provinceTh = th(r?.geocode?.province_name);
    const provinceSlug = provinceTh ? matchProvinceSlug(provinceTh) : null;
    out.push({
      id,
      name,
      provinceSlug,
      provinceTh,
      region: provinceSlug ? REGION_BY_SLUG.get(provinceSlug) ?? null : null,
      basin: th(r?.basin?.basin_name),
      agency: th(r?.agency?.agency_name),
      date,
      storageMcm: nonNeg(r.dam_storage),
      storagePercent: nonNeg(r.dam_storage_percent),
      maxStorageMcm: nonNeg(r?.dam?.max_storage),
      inflowMcm: nonNeg(r.dam_inflow),
      releasedMcm: nonNeg(r.dam_released),
      usesWaterPercent: nonNeg(r.dam_uses_water_percent),
    });
  }
  return out;
}

export function summarizeRain(rows: Obj[], sourceDate: string): Record<string, RainProvinceSummary> {
  const minDate = minusDays(sourceDate, MAX_STALE_DAYS);
  const groups: Record<string, Array<RainStationTop & { dt: string | null }>> = {};
  for (const r of rows) {
    const mm = nonNeg(r?.rain_24h);
    if (mm == null || mm > MAX_VALID_RAIN_24H_MM) continue;
    const dt = typeof r?.rainfall_datetime === "string" ? r.rainfall_datetime : null;
    const d = dateOf(dt);
    if (d && d < minDate) continue;
    const provTh = th(r?.geocode?.province_name);
    const slug = provTh ? matchProvinceSlug(provTh) : null;
    if (!slug) continue;
    (groups[slug] ??= []).push({
      name: th(r?.station?.tele_station_name) ?? "ไม่ระบุชื่อสถานี",
      amphoe: th(r?.geocode?.amphoe_name),
      tumbon: th(r?.geocode?.tumbon_name),
      mm: round1(mm),
      agency: th(r?.agency?.agency_shortname) ?? th(r?.agency?.agency_name),
      dt,
    });
  }
  const out: Record<string, RainProvinceSummary> = {};
  for (const [slug, list] of Object.entries(groups)) {
    const sum = list.reduce((a, b) => a + b.mm, 0);
    const sorted = [...list].sort((a, b) => b.mm - a.mm);
    let latest: string | null = null;
    for (const s of list) latest = maxStr(latest, s.dt);
    out[slug] = {
      stationCount: list.length,
      rainingCount: list.filter((s) => s.mm > 0).length,
      maxMm: sorted[0].mm,
      avgMm: round1(sum / list.length),
      top: sorted
        .filter((s) => s.mm > 0)
        .slice(0, 5)
        .map(({ dt: _dt, ...rest }) => rest),
      datetime: latest,
    };
  }
  return out;
}

export function summarizeWater(rows: Obj[], sourceDate: string): Record<string, WaterProvinceSummary> {
  const minDate = minusDays(sourceDate, MAX_STALE_DAYS);
  type W = WaterAlertStation;
  const groups: Record<string, W[]> = {};
  for (const r of rows) {
    const level = num(r?.situation_level);
    if (level == null || level < 1 || level > 5) continue;
    const dt = typeof r?.waterlevel_datetime === "string" ? r.waterlevel_datetime : null;
    const d = dateOf(dt);
    if (d && d < minDate) continue;
    const provTh = th(r?.geocode?.province_name);
    const slug = provTh ? matchProvinceSlug(provTh) : null;
    if (!slug) continue;
    const pct = num(r?.storage_percent);
    (groups[slug] ??= []).push({
      name: th(r?.station?.tele_station_name) ?? "ไม่ระบุชื่อสถานี",
      amphoe: th(r?.geocode?.amphoe_name),
      basin: th(r?.basin?.basin_name),
      storagePercent: pct != null ? round1(pct) : null,
      situationLevel: level,
      datetime: dt,
    });
  }
  const out: Record<string, WaterProvinceSummary> = {};
  for (const [slug, list] of Object.entries(groups)) {
    const high = list.filter((s) => s.situationLevel >= 4);
    const sorted = [...high].sort(
      (a, b) => b.situationLevel - a.situationLevel || (b.storagePercent ?? -1) - (a.storagePercent ?? -1),
    );
    let latest: string | null = null;
    for (const s of list) latest = maxStr(latest, s.datetime);
    out[slug] = { stationCount: list.length, highCount: high.length, alerts: sorted.slice(0, 5), datetime: latest };
  }
  return out;
}

/** สรุป JSON thailand_main ทั้งก้อนเป็นข้อมูลกะทัดรัดสำหรับเก็บ DB */
export function summarizeThaiwater(json: unknown): ThaiwaterSummary {
  const root = (json ?? {}) as Obj;
  const dams = summarizeDams(extractRows(root.dam));
  const rainRows = extractRows(root.rain);
  const waterRows = extractRows(root.waterlevel);

  // วันที่ข้อมูลล่าสุดของสถานีฝน/ระดับน้ำ (fallback: วันที่เขื่อน แล้ว วันนี้ตามเวลาไทย)
  let sourceDate: string | null = null;
  for (const r of rainRows) sourceDate = maxStr(sourceDate, dateOf(r?.rainfall_datetime));
  for (const r of waterRows) sourceDate = maxStr(sourceDate, dateOf(r?.waterlevel_datetime));
  if (!sourceDate) for (const d of dams) sourceDate = maxStr(sourceDate, d.date);
  const resolved = sourceDate ?? bangkokToday();

  return {
    sourceDate: resolved,
    dams,
    rainByProvince: summarizeRain(rainRows, resolved),
    waterByProvince: summarizeWater(waterRows, resolved),
  };
}

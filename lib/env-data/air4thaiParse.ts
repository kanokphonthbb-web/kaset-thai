// Air4Thai (กรมควบคุมมลพิษ) — ส่วน parse แบบ pure (ไม่มี server-only) เพื่อเทสต์ได้
// ค่าทั้งหมดจากต้นทางเป็น string; "-1" / ว่าง / ติดลบ = ไม่มีข้อมูล
import { matchAirArea, haversineKm } from "./locationMatch";
import { PROVINCES } from "../weather/locations";

export interface AirPollutant {
  /** ค่าความเข้มข้น (PM: µg/m³) */
  value: number | null;
  aqi: number | null;
  /** color_id ของ Air4Thai: 0 ไม่มีข้อมูล, 1 ดีมาก, 2 ดี, 3 ปานกลาง, 4 เริ่มมีผลต่อสุขภาพ, 5 มีผลต่อสุขภาพ */
  colorId: number | null;
}

export interface AirStation {
  id: string;
  nameTh: string;
  areaTh: string;
  lat: number;
  lon: number;
  provinceSlug: string | null;
  /** "YYYY-MM-DD HH:mm" เวลาไทย ตามที่ต้นทางรายงาน */
  time: string | null;
  pm25: AirPollutant;
  pm10: AirPollutant;
  aqi: { aqi: number | null; colorId: number | null; param: string | null };
}

export function numOrNull(v: unknown): number | null {
  if (v == null) return null;
  const s = String(v).trim();
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function colorOrNull(v: unknown, hasValue: boolean): number | null {
  if (!hasValue) return null;
  const n = numOrNull(v);
  if (n == null || n < 1 || n > 5) return null;
  return Math.round(n);
}

function parsePollutant(p: unknown): AirPollutant {
  const o = (p ?? {}) as Record<string, unknown>;
  const value = numOrNull(o.value);
  const aqi = numOrNull(o.aqi);
  return { value, aqi, colorId: colorOrNull(o.color_id, value != null || aqi != null) };
}

export function parseAirStations(json: unknown): AirStation[] {
  const list = (json as { stations?: unknown })?.stations;
  if (!Array.isArray(list)) return [];
  const out: AirStation[] = [];
  for (const raw of list) {
    const s = (raw ?? {}) as Record<string, unknown>;
    const lat = Number(s.lat);
    const lon = Number(s.long);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const last = (s.AQILast ?? {}) as Record<string, unknown>;
    const date = typeof last.date === "string" ? last.date : "";
    const time = typeof last.time === "string" ? last.time : "";
    const aqiRaw = (last.AQI ?? {}) as Record<string, unknown>;
    const aqiVal = numOrNull(aqiRaw.aqi);
    const areaTh = String(s.areaTH ?? "");
    out.push({
      id: String(s.stationID ?? ""),
      nameTh: String(s.nameTH ?? "").trim(),
      areaTh,
      lat,
      lon,
      provinceSlug: matchAirArea(areaTh, lat, lon),
      time: date ? `${date} ${time}`.trim() : null,
      pm25: parsePollutant(last.PM25),
      pm10: parsePollutant(last.PM10),
      aqi: {
        aqi: aqiVal,
        colorId: colorOrNull(aqiRaw.color_id, aqiVal != null),
        param: typeof aqiRaw.param === "string" && aqiRaw.param ? aqiRaw.param : null,
      },
    });
  }
  return out;
}

export interface ProvinceAirView {
  stations: AirStation[];
  /** true = จังหวัดนี้ไม่มีสถานีที่มีค่า PM2.5 จึงแสดงสถานีใกล้สุดจากจังหวัดอื่น */
  nearest: boolean;
  distanceKm: number | null;
  /** เวลาข้อมูลล่าสุดในชุดที่แสดง ("YYYY-MM-DD HH:mm") */
  dataTime: string | null;
  source: string;
}

export const AIR_SOURCE_LABEL = "กรมควบคุมมลพิษ (Air4Thai)";

function latestTime(stations: AirStation[]): string | null {
  let best: string | null = null;
  for (const s of stations) if (s.time && (!best || s.time > best)) best = s.time;
  return best;
}

/** เลือกสถานีสำหรับจังหวัด: สถานีในจังหวัดที่มี PM2.5 (เรียง PM2.5 มาก→น้อย) หรือสถานีใกล้สุด */
export function pickProvinceAir(stations: AirStation[], slug: string): ProvinceAirView | null {
  const withPm = stations.filter((s) => s.pm25.value != null);
  const inProv = withPm
    .filter((s) => s.provinceSlug === slug)
    .sort((a, b) => (b.pm25.value ?? 0) - (a.pm25.value ?? 0));
  if (inProv.length > 0) {
    return { stations: inProv, nearest: false, distanceKm: null, dataTime: latestTime(inProv), source: AIR_SOURCE_LABEL };
  }
  const prov = PROVINCES.find((p) => p.slug === slug);
  if (!prov || withPm.length === 0) return null;
  let best: AirStation | null = null;
  let bestD = Infinity;
  for (const s of withPm) {
    const d = haversineKm(prov.lat, prov.lon, s.lat, s.lon);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  if (!best) return null;
  return {
    stations: [best],
    nearest: true,
    distanceKm: Math.round(bestD),
    dataTime: best.time,
    source: AIR_SOURCE_LABEL,
  };
}

export interface ProvinceAirAggregate {
  maxPm25: number;
  avgPm25: number;
  stationCount: number;
}

/** สรุป PM2.5 รายจังหวัด (เฉพาะสถานีในจังหวัดที่มีค่า) สำหรับเก็บประวัติ */
export function aggregateAirByProvince(stations: AirStation[]): Record<string, ProvinceAirAggregate> {
  const acc: Record<string, number[]> = {};
  for (const s of stations) {
    if (!s.provinceSlug || s.pm25.value == null) continue;
    (acc[s.provinceSlug] ??= []).push(s.pm25.value);
  }
  const out: Record<string, ProvinceAirAggregate> = {};
  for (const [slug, vals] of Object.entries(acc)) {
    const sum = vals.reduce((a, b) => a + b, 0);
    out[slug] = {
      maxPm25: Math.max(...vals),
      avgPm25: Math.round((sum / vals.length) * 10) / 10,
      stationCount: vals.length,
    };
  }
  return out;
}

/** วันที่ (YYYY-MM-DD) ล่าสุดที่สถานีรายงาน */
export function latestAirDate(stations: AirStation[]): string | null {
  const t = latestTime(stations);
  return t ? t.slice(0, 10) : null;
}

/** แถบสี PM2.5 ตาม color_id ของ Air4Thai (เกณฑ์ AQI ไทย) */
export const PM25_BANDS: Record<number, { label: string; tip: string }> = {
  1: { label: "ดีมาก", tip: "อากาศดี ทำงานกลางแจ้งได้ตามปกติ" },
  2: { label: "ดี", tip: "อากาศดี ทำงานกลางแจ้งได้ตามปกติ" },
  3: { label: "ปานกลาง", tip: "ควรงดเผาเศษวัสดุเกษตร เพื่อไม่ให้ฝุ่นสะสมเพิ่ม" },
  4: {
    label: "เริ่มมีผลต่อสุขภาพ",
    tip: "งดเผาเศษวัสดุเกษตร และสวมหน้ากากป้องกันฝุ่นเมื่อทำงานกลางแจ้งนาน ๆ",
  },
  5: {
    label: "มีผลต่อสุขภาพ",
    tip: "งดเผาเศษวัสดุเกษตร สวมหน้ากากป้องกันฝุ่นเมื่อทำงานกลางแจ้ง และลดงานกลางแจ้งที่ไม่จำเป็น",
  },
};

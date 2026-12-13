// จับคู่ชื่อจังหวัดไทยดิบจากแหล่งข้อมูลภายนอก (Air4Thai/ThaiWater) → slug ของ PROVINCES
// pure module (ไม่มี server-only) เพื่อให้เทสต์ได้โดยตรง
import { PROVINCES, type ProvinceLocation } from "../weather/locations";

/** ตัดช่องว่าง/วรรณยุกต์ซ้ำ + แปลง ํา (นิคหิต+สระอา) → ำ */
function normalizeThai(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/ํา/g, "ำ")
    .replace(/[\s​]+/g, "");
}

/** ชื่อที่เขียนผิด/ย่อ ที่พบจริงใน Air4Thai (key = ชื่อหลัง normalize) */
const ALIASES: Record<string, string> = {
  "กรุงเทพฯ": "bangkok",
  "กรุงเทพ": "bangkok",
  "กรุงเทพมหานคร": "bangkok",
  "กทม": "bangkok",
  "กทม.": "bangkok",
  "กาฬสินธ์ุ": "kalasin",
  "ประจวบคิรีขันธ์": "prachuap-khiri-khan",
  "อยุธยา": "ayutthaya",
};

const BY_NAME = new Map<string, string>(PROVINCES.map((p) => [normalizeThai(p.nameTh), p.slug]));

/**
 * แปลงชื่อจังหวัดดิบ → slug; คืน null ถ้าไม่รู้จัก
 * รองรับ "จ.ชุมพร", "จังหวัดชุมพร", "กรุงเทพฯ", ชื่อที่ลงท้ายด้วย "เขต..." (= กทม.), typo ที่ทราบ
 */
export function matchProvinceSlug(rawThaiName: string): string | null {
  if (!rawThaiName) return null;
  let s = normalizeThai(rawThaiName);
  s = s.replace(/^(จังหวัด|จ\.)/, "");
  if (!s) return null;
  if (ALIASES[s]) return ALIASES[s];
  const direct = BY_NAME.get(s);
  if (direct) return direct;
  // ชื่อสถานี/พื้นที่ใน กทม. ที่ลงท้ายด้วยเขต เช่น "สวนลุมพินี เขตปทุมวัน"
  if (s.includes("เขต") || s.includes("แขวง")) return "bangkok";
  return null;
}

/** ระยะทางวงกลมใหญ่ (กม.) */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** จังหวัดที่ศูนย์กลางใกล้พิกัดที่สุด (fallback เมื่อชื่อจับคู่ไม่ได้) */
export function nearestProvince(lat: number, lon: number): { province: ProvinceLocation; distanceKm: number } | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  let best: { province: ProvinceLocation; distanceKm: number } | null = null;
  for (const p of PROVINCES) {
    const d = haversineKm(lat, lon, p.lat, p.lon);
    if (!best || d < best.distanceKm) best = { province: p, distanceKm: d };
  }
  return best;
}

/**
 * Air4Thai: areaTH เช่น "ต.ปากน้ำ อ.เมือง, กระบี่" → ใช้ segment หลังสุดหลัง comma;
 * ถ้าจับคู่ไม่ได้ ลองทั้งสตริง (กรณีสถานี กทม. ที่มี "เขต") แล้ว fallback จังหวัดที่ใกล้ที่สุด
 */
export function matchAirArea(areaTH: string, lat: number, lon: number): string | null {
  const parts = (areaTH ?? "").split(",");
  const last = parts[parts.length - 1] ?? "";
  const byLast = matchProvinceSlug(last);
  if (byLast) return byLast;
  const byWhole = matchProvinceSlug(areaTH ?? "");
  if (byWhole) return byWhole;
  return nearestProvince(lat, lon)?.province.slug ?? null;
}

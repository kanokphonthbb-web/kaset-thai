// Air4Thai (กรมควบคุมมลพิษ) server adapter — SERVER-SIDE ONLY
// ไม่ต้องใช้ API key; JSON ~140KB ทุกจังหวัดแชร์ผลลัพธ์เดียวกันผ่าน unstable_cache (3 ชม.)
import "server-only";
import { unstable_cache } from "next/cache";
import { loadStations } from "./air4thaiFetch";
import { pickProvinceAir, type AirStation, type ProvinceAirView } from "./air4thaiParse";

export * from "./air4thaiParse";

export const AIR_REVALIDATE_SECONDS = 10_800;

const loadStationsCached = unstable_cache(loadStations, ["air4thai-stations-v1"], {
  revalidate: AIR_REVALIDATE_SECONDS,
});

/** ดึงสถานีทั้งหมด; คืน null ถ้าล้มเหลว (ไม่ throw) */
export async function fetchAirStations(opts: { noStore?: boolean } = {}): Promise<AirStation[] | null> {
  try {
    return opts.noStore ? await loadStations() : await loadStationsCached();
  } catch {
    return null;
  }
}

export async function getProvinceAir(slug: string): Promise<ProvinceAirView | null> {
  const stations = await fetchAirStations();
  if (!stations) return null;
  return pickProvinceAir(stations, slug);
}

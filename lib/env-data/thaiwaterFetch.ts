// ThaiWater fetch — SERVER-SIDE ONLY. ใช้เฉพาะใน cron/script (ไม่เรียกตอน render หน้า)


const THAIWATER_MAIN_URL = "https://api-v3.thaiwater.net/api/v1/thaiwater30/public/thailand_main";
const TIMEOUT_MS = 45_000;

export class ThaiwaterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ThaiwaterError";
  }
}

/** ไฟล์ ~11MB เกินเพดาน Next fetch cache (2MB) จึงต้อง no-store */
export async function fetchThaiwaterMain(): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(THAIWATER_MAIN_URL, {
      headers: { "User-Agent": "Mozilla/5.0 (kasettakonthai.com)", Accept: "application/json" },
      cache: "no-store",
      signal: ctrl.signal,
    });
    if (!res.ok) throw new ThaiwaterError(`ThaiWater HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    if (err instanceof ThaiwaterError) throw err;
    throw new ThaiwaterError(`ThaiWater fetch failed: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timer);
  }
}

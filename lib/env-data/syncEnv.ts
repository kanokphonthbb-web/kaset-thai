// Sync ข้อมูลสิ่งแวดล้อมรายวัน (ThaiWater + Air4Thai) → ตาราง EnvSnapshot
// ใช้จาก app/api/cron/sync-prices (Vercel Cron 08:30 เวลาไทย) — idempotent ด้วย unique key (upsert)
// ไม่ throw: error ของแต่ละแหล่งถูกเก็บใน result เพื่อไม่ให้บล็อกงานอื่นใน cron เดียวกัน

import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { summarizeThaiwater } from "./thaiwater";
import { fetchThaiwaterMain } from "./thaiwaterFetch";
import { aggregateAirByProvince, latestAirDate } from "./air4thaiParse";
import { loadStations } from "./air4thaiFetch";

export interface SyncEnvSourceResult {
  ok: boolean;
  rows: number;
  sourceDate?: string;
  error?: string;
}

export interface SyncEnvResult {
  status: "success" | "partial" | "error";
  thaiwater: SyncEnvSourceResult & { dams: number; rainProvinces: number; waterProvinces: number };
  air4thai: SyncEnvSourceResult & { provinces: number };
  error?: string;
}

interface Row {
  source: string;
  kind: string;
  key: string;
  sourceDate: string;
  payload: unknown;
}

const CHUNK = 50;

// Prisma เก็บ DateTime บน libsql เป็น text รูปแบบนี้ — ใช้รูปแบบเดียวกันเพื่อให้อ่านกลับได้
function prismaDateText(d: Date): string {
  return d.toISOString().replace("Z", "+00:00");
}

/**
 * Upsert แบบหลายแถวต่อคำสั่ง (INSERT ... ON CONFLICT DO UPDATE) — เร็วกว่า prisma.upsert ทีละแถวมาก
 * (~260 แถว: จาก ~30 วินาที เหลือไม่กี่ round-trip) เพื่อให้อยู่ใน maxDuration ของ cron
 */
async function upsertRows(prisma: PrismaClient, rows: Row[]): Promise<number> {
  let done = 0;
  const fetchedAt = prismaDateText(new Date());
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    const values = slice.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(", ");
    const params = slice.flatMap((r) => [
      randomUUID(),
      r.source,
      r.kind,
      r.key,
      r.sourceDate,
      JSON.stringify(r.payload),
      fetchedAt,
    ]);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "EnvSnapshot" ("id", "source", "kind", "key", "sourceDate", "dataJson", "fetchedAt") VALUES ${values} ` +
        `ON CONFLICT ("source", "kind", "key", "sourceDate") DO UPDATE SET "dataJson" = excluded."dataJson", "fetchedAt" = excluded."fetchedAt"`,
      ...params,
    );
    done += slice.length;
  }
  return done;
}

async function audit(prisma: PrismaClient, source: string, startedAt: Date, r: SyncEnvSourceResult) {
  try {
    await prisma.dataSyncRun.create({
      data: {
        source,
        endpoint: source === "thaiwater" ? "thailand_main" : "getNewAQI_JSON",
        startedAt,
        completedAt: new Date(),
        status: r.ok ? "success" : "error",
        rowsReceived: r.rows,
        rowsInserted: r.rows,
        rowsUpdated: 0,
        error: r.error ?? null,
      },
    });
  } catch {
    // audit ล้มเหลวต้องไม่ทำให้ sync ล้ม
  }
}

async function syncThaiwater(prisma: PrismaClient): Promise<SyncEnvResult["thaiwater"]> {
  const base = { ok: false, rows: 0, dams: 0, rainProvinces: 0, waterProvinces: 0 };
  const startedAt = new Date();
  let result: SyncEnvResult["thaiwater"];
  try {
    const json = await fetchThaiwaterMain();
    const s = summarizeThaiwater(json);
    const rows: Row[] = [];
    for (const d of s.dams) {
      rows.push({ source: "thaiwater", kind: "dam", key: String(d.id), sourceDate: d.date, payload: d });
    }
    for (const [slug, v] of Object.entries(s.rainByProvince)) {
      rows.push({ source: "thaiwater", kind: "rain-province", key: slug, sourceDate: s.sourceDate, payload: v });
    }
    for (const [slug, v] of Object.entries(s.waterByProvince)) {
      rows.push({ source: "thaiwater", kind: "waterlevel-province", key: slug, sourceDate: s.sourceDate, payload: v });
    }
    if (rows.length === 0) throw new Error("ThaiWater: ไม่พบข้อมูลที่ใช้ได้ในไฟล์ต้นทาง");
    const n = await upsertRows(prisma, rows);
    result = {
      ok: true,
      rows: n,
      sourceDate: s.sourceDate,
      dams: s.dams.length,
      rainProvinces: Object.keys(s.rainByProvince).length,
      waterProvinces: Object.keys(s.waterByProvince).length,
    };
  } catch (err) {
    result = { ...base, error: err instanceof Error ? err.message : String(err) };
  }
  await audit(prisma, "thaiwater", startedAt, result);
  return result;
}

async function syncAir(prisma: PrismaClient): Promise<SyncEnvResult["air4thai"]> {
  const startedAt = new Date();
  let result: SyncEnvResult["air4thai"];
  try {
    const stations = await loadStations().catch(() => null);
    if (!stations) throw new Error("Air4Thai: ดึงข้อมูลไม่สำเร็จ");
    const date = latestAirDate(stations);
    if (!date) throw new Error("Air4Thai: ไม่พบวันที่ข้อมูล");
    const agg = aggregateAirByProvince(stations);
    const rows: Row[] = Object.entries(agg).map(([slug, v]) => ({
      source: "air4thai",
      kind: "aqi-province",
      key: slug,
      sourceDate: date,
      payload: v,
    }));
    const n = await upsertRows(prisma, rows);
    result = { ok: true, rows: n, sourceDate: date, provinces: rows.length };
  } catch (err) {
    result = { ok: false, rows: 0, provinces: 0, error: err instanceof Error ? err.message : String(err) };
  }
  await audit(prisma, "air4thai", startedAt, result);
  return result;
}

export async function syncEnvData(prisma: PrismaClient): Promise<SyncEnvResult> {
  try {
    const [thaiwater, air4thai] = await Promise.all([syncThaiwater(prisma), syncAir(prisma)]);
    const status = thaiwater.ok && air4thai.ok ? "success" : thaiwater.ok || air4thai.ok ? "partial" : "error";
    const error = [thaiwater.error, air4thai.error].filter(Boolean).join(" | ") || undefined;
    return { status, thaiwater, air4thai, error };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    return {
      status: "error",
      thaiwater: { ok: false, rows: 0, dams: 0, rainProvinces: 0, waterProvinces: 0 },
      air4thai: { ok: false, rows: 0, provinces: 0 },
      error,
    };
  }
}

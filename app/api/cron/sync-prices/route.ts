import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncDailyPrices } from "@/lib/agri-data/syncDailyPrices";
import { syncEnvData } from "@/lib/env-data/syncEnv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Vercel Cron → GET /api/cron/sync-prices (ตาราง cron ใน vercel.json)
// ป้องกันการเรียกจากภายนอก: ถ้าตั้ง CRON_SECRET ไว้ ต้องส่ง Authorization: Bearer <secret>
// (Vercel ใส่ header นี้ให้อัตโนมัติเมื่อโปรเจกต์มี env CRON_SECRET)
// งานในรอบเดียว: ราคา NABC + ข้อมูลสิ่งแวดล้อม (ThaiWater/Air4Thai) — รันขนานกัน ล้มข้างใดข้างหนึ่งไม่บล็อกอีกข้าง
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const [pricesSettled, envSettled] = await Promise.allSettled([syncDailyPrices(prisma), syncEnvData(prisma)]);

  const prices =
    pricesSettled.status === "fulfilled"
      ? pricesSettled.value
      : { status: "error" as const, error: String(pricesSettled.reason) };
  const env =
    envSettled.status === "fulfilled"
      ? envSettled.value
      : { status: "error" as const, error: String(envSettled.reason) };

  const bothFailed = prices.status === "error" && env.status === "error";
  return NextResponse.json({ prices, env }, { status: bothFailed ? 500 : 200 });
}

// ─────────────────────────────────────────────────────────────
// sync-env.mts — ดึง ThaiWater (เขื่อน/ฝน/ระดับน้ำ) + Air4Thai (PM2.5) ลงตาราง EnvSnapshot
//
// วิธีใช้ (โหลด Turso env ก่อนถ้าจะ sync production):
//   set -a; source .env.vercel; set +a
//   node --conditions=react-server --import tsx scripts/env-data/sync-env.mts
// (--conditions=react-server ทำให้ import "server-only" ผ่านนอก Next)
//
// Logic จริงอยู่ที่ lib/env-data/syncEnv.ts (ใช้ร่วมกับ Vercel Cron /api/cron/sync-prices)
// ─────────────────────────────────────────────────────────────

import { PrismaClient } from "@prisma/client";
import { syncEnvData } from "../../lib/env-data/syncEnv";

async function makePrisma() {
  if (process.env.TURSO_DATABASE_URL) {
    const { PrismaLibSQL } = await import("@prisma/adapter-libsql");
    const { createClient } = await import("@libsql/client");
    const libsql = createClient({
      url: process.env.TURSO_DATABASE_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
    return new PrismaClient({ adapter: new PrismaLibSQL(libsql) });
  }
  return new PrismaClient();
}

async function main() {
  const prisma = await makePrisma();
  const t0 = Date.now();
  try {
    const result = await syncEnvData(prisma);
    console.log(JSON.stringify(result, null, 2));
    console.log(`elapsed ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    if (result.status === "error") process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main();

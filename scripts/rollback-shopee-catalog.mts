// Undoes one run of scripts/import-shopee-catalog.mts using the rollback file it wrote.
//
// Usage:
//   set -a; source .env.vercel; set +a
//   npx tsx scripts/rollback-shopee-catalog.mts --file data/shopee-catalog/rollback-<stamp>.json [--dry]
//
// - Created rows are deleted only when slug, shopeeId and affiliateLink still match what
//   the import created (a row edited afterwards in admin is reported, not deleted, unless
//   --force is given).
// - Updated rows get back exactly the field values recorded before the import.
// - Nothing else in the database is touched.
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import path from "node:path";

const DRY = process.argv.includes("--dry");
const FORCE = process.argv.includes("--force");
const fileArg = process.argv.indexOf("--file");
if (fileArg < 0) {
  console.error("Missing --file <rollback json>");
  process.exit(1);
}
const rollback = JSON.parse(readFileSync(path.resolve(process.argv[fileArg + 1]), "utf8")) as {
  created: Array<{ id: string; slug: string; shopeeId: string; affiliateLink: string }>;
  updated: Array<{ id: string; slug: string; before: Record<string, unknown> }>;
};

async function makePrisma(): Promise<PrismaClient> {
  if (process.env.TURSO_DATABASE_URL) {
    const { PrismaLibSQL } = await import("@prisma/adapter-libsql");
    const { createClient } = await import("@libsql/client");
    const libsql = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
    return new PrismaClient({ adapter: new PrismaLibSQL(libsql) });
  }
  return new PrismaClient();
}

const prisma = await makePrisma();
let deleted = 0;
let restored = 0;
const kept: string[] = [];

for (const c of rollback.created) {
  const row = await prisma.product.findUnique({ where: { id: c.id } });
  if (!row) continue;
  const untouched = row.slug === c.slug && row.shopeeId === c.shopeeId && row.affiliateLink === c.affiliateLink;
  if (!untouched && !FORCE) {
    kept.push(c.slug);
    continue;
  }
  if (!DRY) await prisma.product.delete({ where: { id: c.id } });
  deleted++;
}

for (const u of rollback.updated) {
  const row = await prisma.product.findUnique({ where: { id: u.id } });
  if (!row) continue;
  if (!DRY) await prisma.product.update({ where: { id: u.id }, data: u.before });
  restored++;
}

console.log(`${DRY ? "DRY RUN " : ""}deleted: ${deleted}, restored: ${restored}`);
if (kept.length > 0) console.log(`kept (edited after import, use --force to delete): ${kept.join(", ")}`);
await prisma.$disconnect();

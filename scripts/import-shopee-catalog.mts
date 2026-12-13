// Imports the Shopee affiliate catalog JSON (kasettakonthai-shopee-affiliate-catalog.json)
// into the Product table. Idempotent and dry-run capable.
//
// Usage:
//   set -a; source .env.vercel; set +a
//   npx tsx scripts/import-shopee-catalog.mts [--dry] [--file data/shopee-catalog/catalog-2026-10-19.json]
//
// Rules (owner spec 2026-10-19):
//  - product_id is the key (Product.shopeeId). Re-running creates nothing new and changes nothing.
//  - Buy links use the file's affiliate_url exactly; only https://s.shopee.co.th/ URLs are accepted.
//  - New rows keep the original title as `name`; short display titles live in
//    data/productDisplayTitles.json and are applied at render time.
//  - keywords stay "[]" on new rows so article bodies never gain inline product links
//    (injectProductLinks uses keywords). Usage tags go into useCasesJson instead.
//  - Existing rows: affiliateLink is replaced by the file value (old value kept for rollback);
//    every other field is only backfilled when empty. Name, slug, editorial copy and status
//    are never overwritten.
//  - commission_rate_percent is never written to the database.
//  - Every live run that changes data writes a rollback file with only what this run
//    created or changed. Undo with scripts/rollback-shopee-catalog.mts.
import { PrismaClient } from "@prisma/client";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { classifyProduct } from "../lib/productRelevance";
import { getProductSafetyStatus } from "../lib/productSafety";
import { canonicalProductSlug } from "../lib/productCanonical.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const DRY = process.argv.includes("--dry");
const fileArg = process.argv.indexOf("--file");
const CATALOG_PATH = path.resolve(
  ROOT,
  fileArg > 0 ? process.argv[fileArg + 1] : "data/shopee-catalog/catalog-2026-10-19.json",
);
const OUT_DIR = path.join(ROOT, "data/shopee-catalog");

const SHOPEE_URL_RE = /^https:\/\/s\.shopee\.co\.th\/[A-Za-z0-9]+$/;
const IMAGE_URL_RE = /^https:\/\/[a-z0-9-]+\.img\.susercontent\.com\/\S+$/;
const PRODUCT_ID_RE = /^\d{1,20}$/;

// Product type → existing site product category (app/products/category/[slug]).
const TYPE_CATEGORY: Record<string, string> = {
  pump: "soil-water-fertilizer",
  "submersible-pump": "soil-water-fertilizer",
  "hand-pump": "soil-water-fertilizer",
  solar: "agri-tech-tools",
  drip: "soil-water-fertilizer",
  sprinkler: "soil-water-fertilizer",
  "water-timer": "agri-tech-tools",
  "water-hose": "soil-water-fertilizer",
  "pipe-fitting": "soil-water-fertilizer",
  fertilizer: "soil-water-fertilizer",
  "growing-media": "soil-water-fertilizer",
  "soil-meter": "soil-water-fertilizer",
  "water-test": "soil-water-fertilizer",
  hydroponic: "plants",
  seed: "plants",
  "seedling-supply": "plants",
  "greenhouse-cover": "plants",
  "pruning-tool": "plants",
  "hand-tool": "mixed-farming",
  "grass-cutter": "agri-tech-tools",
  sprayer: "agri-tech-tools",
  "flood-barrier": "mixed-farming",
  "flood-bag": "mixed-farming",
  feeder: "animals",
  drinker: "animals",
  "animal-housing": "animals",
  aeration: "fishery",
  "water-tank": "soil-water-fertilizer",
  "seed-drill": "plants",
  shredder: "agri-tech-tools",
  "farm-camera": "agri-tech-tools",
  "food-dryer": "market",
  beekeeping: "animals",
};

// Fallback when a title matches no product type.
const CATALOG_CATEGORY: Record<string, string> = {
  "ปั๊มน้ำและอะไหล่": "soil-water-fertilizer",
  "เครื่องพ่นและอุปกรณ์หว่าน": "agri-tech-tools",
  "ปุ๋ยและธาตุอาหารพืช": "soil-water-fertilizer",
  "เครื่องมือและอุปกรณ์เกษตร": "mixed-farming",
  "ระบบน้ำหยดและสปริงเกลอร์": "soil-water-fertilizer",
  "กรรไกรและเครื่องมือตัดแต่งกิ่ง": "plants",
  "เครื่องมือวัดดินและน้ำ": "soil-water-fertilizer",
  "สายและท่อส่งน้ำ": "soil-water-fertilizer",
  "ปั๊มโซลาร์เซลล์": "agri-tech-tools",
  "รับมือน้ำท่วม": "mixed-farming",
  "สแลนและอุปกรณ์โรงเรือน": "plants",
  "เมล็ดพันธุ์": "plants",
  "ถาดเพาะและอุปกรณ์เพาะกล้า": "plants",
  "ดินและวัสดุปลูก": "soil-water-fertilizer",
  "เครื่องตัดหญ้าและอะไหล่": "agri-tech-tools",
  "อุปกรณ์เลี้ยงไก่": "animals",
  "ระบบรดน้ำอัตโนมัติ": "agri-tech-tools",
  "อุปกรณ์เติมอากาศบ่อปลา": "fishery",
};

// Usage tags, added only when the title itself says so. Shown as "เหมาะกับงานแบบไหน".
const TAG_RULES: ReadonlyArray<[RegExp, string]> = [
  [/น้ำท่วม|ระบายน้ำ|น้ำขัง|หนีน้ำ/u, "งานรับมือน้ำท่วมและระบายน้ำขัง"],
  [/ไม่ต้องใส่ทราย|ไม่จ[ำํ]เป็นต้องใส่ทราย|ปราศจากทราย/u, "กั้นน้ำแบบไม่ต้องกรอกทราย"],
  [/มอไซ|มอเตอ/u, "ห่อรถจักรยานยนต์ระหว่างน้ำท่วม"],
  [/เตียง|ที่นอน|โซฟา/u, "ห่อเตียงหรือที่นอนระหว่างย้ายของ"],
  [/ตู้เย็น|ตู้ซักผ้า/u, "ห่อเครื่องใช้ไฟฟ้าขนาดใหญ่"],
  [/ปั๊มจุ่ม|ไดโว่|ปั๊มแช่|ซับเมิร์ส|ซับเมอร์ส|submersible/iu, "ปั๊มจุ่มสูบน้ำจากบ่อหรือแอ่งน้ำ"],
  [/หอยโข่ง/u, "ปั๊มหอยโข่งสูบน้ำเข้าแปลง"],
  [/บาดาล/u, "บ่อบาดาล"],
  [/ปั๊มชัก|ปั๊มมือ|ปั๊มบ่อด้วยตนเอง/u, "บ่อน้ำตื้นที่ใช้ปั๊มมือหรือปั๊มชัก"],
  [/โซล่า|โซลาร์|แสงอาทิตย์|solar/iu, "ใช้กับไฟจากโซลาร์เซลล์"],
  [/น้ำหยด|หัวหยด/u, "ระบบน้ำหยด"],
  [/สปริงเกลอร์|สปริงเกอร์|มินิสปริง/u, "ระบบสปริงเกลอร์"],
  [/พ่นหมอก/u, "ระบบพ่นหมอก"],
  [/ตั้งเวลา|timer/iu, "ตั้งเวลารดน้ำอัตโนมัติ"],
  [/สายส่งน้ำ|สายผ้าใบ|สายผ้าร่ม/u, "ส่งน้ำจากปั๊มไปแปลง"],
  [/สายดูด/u, "ต่อท่อดูดของปั๊ม"],
  [/บ่อปลา|ตู้ปลา|บ่อกุ้ง|เลี้ยงปลา|เลี้ยงกุ้ง/u, "บ่อหรือตู้เลี้ยงสัตว์น้ำ"],
  [/ไก่/u, "เลี้ยงไก่"],
  [/ph|พีเอช|กรดด่าง/iu, "ตรวจค่า pH เบื้องต้น"],
  [/ความชื้น/u, "ตรวจความชื้นดิน"],
  [/\bec\b|tds/iu, "ตรวจค่า EC/TDS"],
  [/สะพายหลัง/u, "แบบสะพายหลัง"],
  [/แบต/u, "ใช้แบตเตอรี่"],
  [/เบนซิน|2\s*จังหวะ|4\s*จังหวะ/u, "เครื่องยนต์เบนซิน"],
  [/หว่าน/u, "หว่านปุ๋ยหรือเมล็ด"],
  [/โรงเรือน/u, "โรงเรือนปลูกพืช"],
  [/กันแมลง/u, "กันแมลงเข้าแปลง"],
  [/สแลน|ซาแรน|พรางแสง/u, "พรางแสงแปลงผักหรือเรือนเพาะชำ"],
  [/แคคตัส|กระบองเพชร|ไม้อวบน้ำ/u, "ปลูกแคคตัสและไม้อวบน้ำ"],
  [/ปลูกผัก|ผักสวนครัว|ผักสลัด/u, "ปลูกผักสวนครัว"],
  [/กล้าข้าว/u, "เพาะกล้าข้าว"],
  [/เพาะต้นอ่อน|ไมโครกรีน/u, "เพาะต้นอ่อน"],
  [/ไม้ผล|ผลไม้/u, "สวนไม้ผล"],
  [/กิ่งสูง|ด้ามยาว|ที่สูง/u, "ตัดกิ่งบนที่สูง"],
  [/ใบตัดหญ้า|ใบมีด.*หญ้า|เอ็นตัดหญ้า|ลวดตัดหญ้า|กระปุกตัดหญ้า/u, "อะไหล่สำหรับเครื่องตัดหญ้าที่มีอยู่"],
  [/ไฮโดร|hydroponic/iu, "ปลูกผักไฮโดรโปนิกส์"],
];

type CatalogItem = {
  product_id?: unknown;
  title?: unknown;
  affiliate_url?: unknown;
  image_url?: unknown;
  category?: unknown;
};

function usageTags(title: string, typeLabel: string | null): string[] {
  const tags: string[] = [];
  if (typeLabel) tags.push(typeLabel);
  for (const [re, tag] of TAG_RULES) if (re.test(title) && !tags.includes(tag)) tags.push(tag);
  return tags.slice(0, 5);
}

async function makePrisma(): Promise<PrismaClient> {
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

const catalog = JSON.parse(readFileSync(CATALOG_PATH, "utf8")) as { products: CatalogItem[] };
const prisma = await makePrisma();
console.log(`Catalog: ${catalog.products.length} products from ${path.relative(ROOT, CATALOG_PATH)} (${DRY ? "DRY RUN" : "LIVE"})`);

const rows = await prisma.product.findMany();
const byShopeeId = new Map(rows.filter((r) => r.shopeeId).map((r) => [r.shopeeId as string, r]));
const byLink = new Map(rows.map((r) => [r.affiliateLink, r]));
const bySlug = new Map(rows.map((r) => [r.slug, r]));

const counts = { created: 0, updated: 0, unchanged: 0, duplicateInFile: 0, skippedInvalid: 0 };
const problems: Array<{ product_id: string; title: string; problem: string; detail?: string }> = [];
const created: Array<{ id: string; slug: string; shopeeId: string; affiliateLink: string }> = [];
const updated: Array<{ id: string; slug: string; shopeeId: string; before: Record<string, unknown>; after: Record<string, unknown> }> = [];
const seenIds = new Set<string>();

for (const item of catalog.products) {
  const productId = String(item.product_id ?? "").trim();
  const title = typeof item.title === "string" ? item.title.replace(/\s+/g, " ").trim() : "";
  const link = typeof item.affiliate_url === "string" ? item.affiliate_url.trim() : "";
  const image = typeof item.image_url === "string" ? item.image_url.trim() : "";
  const catalogCategory = typeof item.category === "string" ? item.category : "";

  const invalid: string[] = [];
  if (!PRODUCT_ID_RE.test(productId)) invalid.push("invalid_product_id");
  if (!title) invalid.push("missing_title");
  if (!SHOPEE_URL_RE.test(link)) invalid.push("invalid_affiliate_url");
  if (!IMAGE_URL_RE.test(image)) invalid.push("invalid_image_url");
  if (invalid.length > 0) {
    counts.skippedInvalid++;
    problems.push({ product_id: productId, title, problem: "skipped_invalid", detail: invalid.join(",") });
    continue;
  }
  if (seenIds.has(productId)) {
    counts.duplicateInFile++;
    problems.push({ product_id: productId, title, problem: "duplicate_in_file" });
    continue;
  }
  seenIds.add(productId);

  const classified = classifyProduct({ name: title });
  const category = (classified && TYPE_CATEGORY[classified.type]) || CATALOG_CATEGORY[catalogCategory] || "";
  const tags = usageTags(title, classified?.rule.label ?? null);
  const whyNeeded = classified?.rule.reason ?? "";

  if (!classified) {
    problems.push({ product_id: productId, title, problem: "unclassified", detail: "imported, but never auto-recommended in articles" });
  }
  if (!category) {
    problems.push({ product_id: productId, title, problem: "unknown_catalog_category", detail: catalogCategory });
  }

  const linkOwner = byLink.get(link);
  if (linkOwner && linkOwner.shopeeId && linkOwner.shopeeId !== productId) {
    counts.skippedInvalid++;
    problems.push({ product_id: productId, title, problem: "skipped_link_belongs_to_other_product", detail: linkOwner.slug });
    continue;
  }
  const existing = byShopeeId.get(productId) ?? linkOwner;

  if (!existing) {
    const slug = `product-${productId}`;
    if (bySlug.has(slug)) {
      counts.skippedInvalid++;
      problems.push({ product_id: productId, title, problem: "skipped_slug_taken", detail: slug });
      continue;
    }
    const safety = getProductSafetyStatus({ slug, name: title });
    if (safety !== "verified") {
      problems.push({ product_id: productId, title, problem: `safety_${safety}`, detail: "imported active; existing safety policy decides whether it is listed/indexed" });
    }
    const status = canonicalProductSlug(slug) !== slug ? "merged" : "active";
    if (!DRY) {
      const row = await prisma.product.create({
        data: {
          slug,
          name: title,
          imageUrl: image,
          affiliateLink: link,
          category,
          keywords: "[]",
          whyNeeded,
          benefits: "[]",
          usage: "",
          shopeeId: productId,
          status,
          howToChoose: "",
          useCasesJson: JSON.stringify(tags),
          safetyNote: "",
          priceLabel: "",
          relatedArticlesJson: "[]",
        },
      });
      created.push({ id: row.id, slug, shopeeId: productId, affiliateLink: link });
      bySlug.set(slug, row);
      byShopeeId.set(productId, row);
      byLink.set(link, row);
    }
    counts.created++;
    continue;
  }

  // Existing row: refresh the buy link from the file, backfill only empty fields.
  const data: Record<string, string> = {};
  if (existing.affiliateLink !== link) data.affiliateLink = link;
  if (!existing.shopeeId) data.shopeeId = productId;
  if (!existing.imageUrl) data.imageUrl = image;
  if (!existing.category && category) data.category = category;
  if (!existing.whyNeeded && whyNeeded) data.whyNeeded = whyNeeded;
  if ((!existing.useCasesJson || existing.useCasesJson === "[]") && tags.length > 0) data.useCasesJson = JSON.stringify(tags);
  if (existing.status !== "active") {
    problems.push({ product_id: productId, title, problem: `existing_status_${existing.status}`, detail: `${existing.slug} kept as ${existing.status} (owner decision, not overwritten)` });
  }

  if (Object.keys(data).length === 0) {
    counts.unchanged++;
    continue;
  }
  const before: Record<string, unknown> = {};
  for (const key of Object.keys(data)) before[key] = (existing as Record<string, unknown>)[key];
  if (!DRY) {
    await prisma.product.update({ where: { id: existing.id }, data });
    updated.push({ id: existing.id, slug: existing.slug, shopeeId: productId, before, after: data });
  }
  counts.updated++;
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
mkdirSync(OUT_DIR, { recursive: true });
const report = {
  catalog: path.relative(ROOT, CATALOG_PATH),
  mode: DRY ? "dry" : "live",
  ranAt: new Date().toISOString(),
  totalInFile: catalog.products.length,
  counts,
  problems,
};
const reportPath = path.join(OUT_DIR, `import-report-${DRY ? "dry-" : ""}${stamp}.json`);
writeFileSync(reportPath, JSON.stringify(report, null, 2));
if (!DRY && (created.length > 0 || updated.length > 0)) {
  const rollbackPath = path.join(OUT_DIR, `rollback-${stamp}.json`);
  writeFileSync(rollbackPath, JSON.stringify({ catalog: report.catalog, ranAt: report.ranAt, created, updated }, null, 2));
  console.log(`rollback file: ${path.relative(ROOT, rollbackPath)}`);
}

console.log(counts);
const byProblem: Record<string, number> = {};
for (const p of problems) byProblem[p.problem] = (byProblem[p.problem] ?? 0) + 1;
console.log("problems:", byProblem);
console.log(`report: ${path.relative(ROOT, reportPath)}`);
if (!DRY) console.log("Product rows now:", await prisma.product.count());
await prisma.$disconnect();

// Swap an existing product row to a different Shopee listing of the same kind
// (higher commission), keeping its id, slug and URL so pages and links stay stable.
//
// Usage:
//   npx tsx scripts/swap-shopee-products.mts --file data/shopee-catalog/swaps.json --dry
//   npx tsx scripts/swap-shopee-products.mts --file data/shopee-catalog/swaps.json
//
// Input: { "swaps": [{ "id", "oldItem", "newItem", "name", "image", "link", "verified": true, "displayTitle"? }] }
//   - displayTitle: short card/page title built only from words of the new listing name;
//     written to data/productDisplayTitles.json under newItem (old key kept, harmless).
//   - Curated picks in Article.productsJson that point at oldItem (or "-oldItem") are
//     rewritten to newItem so articles keep showing (or excluding) the same slot.
//
// Undo articles: npx tsx scripts/swap-shopee-products.mts --restore-articles <rollback-swap-articles-*.json>
//   - link must be an s.shopee.co.th short link whose redirect was checked to carry our
//     affiliate id ("verified": true); unverified entries are skipped.
// Safety:
//   - Only rows whose current shopeeId still equals oldItem are changed.
//   - A newItem already used by another product row is skipped (no duplicate listings).
//   - Live runs write a rollback file compatible with scripts/rollback-shopee-catalog.mts.
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

const ROOT = path.resolve(new URL(".", import.meta.url).pathname, "..");
const OUT_DIR = path.join(ROOT, "data/shopee-catalog");
const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const fileArg = args[args.indexOf("--file") + 1];
const restoreArg = args.includes("--restore-articles") ? args[args.indexOf("--restore-articles") + 1] : null;
if (!restoreArg && (!args.includes("--file") || !fileArg)) {
  console.error("--file <swaps.json> is required");
  process.exit(1);
}

const SHOPEE_URL_RE = /^https:\/\/s\.shopee\.co\.th\/[A-Za-z0-9]+$/;
const IMAGE_URL_RE = /^https:\/\/[a-z0-9-]+\.img\.susercontent\.com\/\S+$/;
const ITEM_RE = /^\d{5,20}$/;

type Swap = { id: string; oldItem: string; newItem: string; name: string; image: string; link: string; verified?: boolean; displayTitle?: string };
const TITLES_PATH = path.join(ROOT, "data/productDisplayTitles.json");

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
if (restoreArg) {
  const saved = JSON.parse(readFileSync(path.resolve(restoreArg), "utf8")) as { articles: Array<{ id: string; before: string; after: string }> };
  let restored = 0, changedSince = 0;
  for (const a of saved.articles) {
    const cur = await prisma.article.findUnique({ where: { id: a.id }, select: { productsJson: true } });
    if (!cur) continue;
    if (cur.productsJson !== a.after) { changedSince++; continue; }
    if (!DRY) await prisma.article.update({ where: { id: a.id }, data: { productsJson: a.before } });
    restored++;
  }
  console.log({ restored, skippedChangedSince: changedSince, mode: DRY ? "dry" : "live" });
  await prisma.$disconnect();
  process.exit(0);
}
const input = JSON.parse(readFileSync(path.resolve(fileArg), "utf8")) as { swaps: Swap[] };
console.log(`Swaps: ${input.swaps.length} (${DRY ? "DRY RUN" : "LIVE"})`);

const rows = await prisma.product.findMany({ select: { id: true, slug: true, shopeeId: true, affiliateLink: true, name: true, imageUrl: true, priceLabel: true, priceCheckedAt: true } });
const byId = new Map(rows.map((r) => [r.id, r]));
const usedItems = new Map(rows.filter((r) => r.shopeeId).map((r) => [r.shopeeId as string, r.id]));
const usedLinks = new Map(rows.map((r) => [r.affiliateLink, r.id]));

const counts: Record<string, number> = { swapped: 0, skipped: 0 };
const itemMap = new Map<string, string>();
const newTitles: Record<string, string> = {};
const problems: Array<{ id: string; problem: string }> = [];
const updated: Array<{ id: string; slug: string; shopeeId: string; before: Record<string, unknown>; after: Record<string, unknown> }> = [];
const seenNew = new Set<string>();

for (const s of input.swaps) {
  const skip = (problem: string) => { counts.skipped++; problems.push({ id: s.id, problem }); };
  const row = byId.get(s.id);
  const name = typeof s.name === "string" ? s.name.replace(/\s+/g, " ").trim() : "";
  if (!row) { skip("row_not_found"); continue; }
  if (s.verified !== true) { skip("link_not_verified"); continue; }
  if (!SHOPEE_URL_RE.test(s.link)) { skip("invalid_link"); continue; }
  if (!IMAGE_URL_RE.test(s.image)) { skip("invalid_image"); continue; }
  if (!ITEM_RE.test(s.newItem) || !name) { skip("invalid_item_or_name"); continue; }
  if (row.shopeeId !== s.oldItem) { skip(`shopeeId_changed:${row.shopeeId}`); continue; }
  const owner = usedItems.get(s.newItem);
  if ((owner && owner !== s.id) || seenNew.has(s.newItem)) { skip("new_item_already_listed"); continue; }
  const linkOwner = usedLinks.get(s.link);
  if (linkOwner && linkOwner !== s.id) { skip("link_belongs_to_other_product"); continue; }
  seenNew.add(s.newItem);

  const after = { affiliateLink: s.link, shopeeId: s.newItem, name, imageUrl: s.image, priceLabel: "", priceCheckedAt: null };
  const before = { affiliateLink: row.affiliateLink, shopeeId: row.shopeeId, name: row.name, imageUrl: row.imageUrl, priceLabel: row.priceLabel, priceCheckedAt: row.priceCheckedAt };
  if (!DRY) await prisma.product.update({ where: { id: s.id }, data: after });
  updated.push({ id: s.id, slug: row.slug, shopeeId: s.newItem, before, after });
  itemMap.set(s.oldItem, s.newItem);
  const title = typeof s.displayTitle === "string" ? s.displayTitle.replace(/\s+/g, " ").trim() : "";
  if (title) newTitles[s.newItem] = title;
  counts.swapped++;
}

// Curated article picks reference Product.shopeeId; move them to the new listing.
const articleChanges: Array<{ id: string; slug: string; before: string; after: string }> = [];
if (itemMap.size) {
  const arts = await prisma.article.findMany({ where: { NOT: { productsJson: "[]" } }, select: { id: true, slug: true, productsJson: true } });
  for (const a of arts) {
    let list: unknown;
    try { list = JSON.parse(a.productsJson); } catch { continue; }
    if (!Array.isArray(list)) continue;
    let hit = false;
    const next = list.map((v) => {
      if (typeof v !== "string") return v;
      const neg = v.startsWith("-");
      const mapped = itemMap.get(neg ? v.slice(1) : v);
      if (!mapped) return v;
      hit = true;
      return neg ? `-${mapped}` : mapped;
    });
    if (!hit) continue;
    const after = JSON.stringify(next);
    if (!DRY) await prisma.article.update({ where: { id: a.id }, data: { productsJson: after } });
    articleChanges.push({ id: a.id, slug: a.slug, before: a.productsJson, after });
  }
}
counts.articlesRepointed = articleChanges.length;

// Display titles (file in repo; previous content backed up next to the reports).
const titleCount = Object.keys(newTitles).length;
counts.titlesAdded = titleCount;

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
mkdirSync(OUT_DIR, { recursive: true });
const reportPath = path.join(OUT_DIR, `swap-report-${DRY ? "dry-" : ""}${stamp}.json`);
writeFileSync(reportPath, JSON.stringify({ file: fileArg, mode: DRY ? "dry" : "live", counts, problems, updated, articleChanges, newTitles }, null, 2));
if (!DRY && updated.length > 0) {
  const rollbackPath = path.join(OUT_DIR, `rollback-swap-${stamp}.json`);
  writeFileSync(rollbackPath, JSON.stringify({ catalog: fileArg, ranAt: new Date().toISOString(), created: [], updated }, null, 2));
  console.log(`rollback file: ${path.relative(ROOT, rollbackPath)} (undo: npx tsx scripts/rollback-shopee-catalog.mts --file <it>)`);
  const artPath = path.join(OUT_DIR, `rollback-swap-articles-${stamp}.json`);
  writeFileSync(artPath, JSON.stringify({ ranAt: new Date().toISOString(), articles: articleChanges }, null, 2));
  console.log(`article rollback: ${path.relative(ROOT, artPath)} (undo: --restore-articles <it>)`);
  if (titleCount) {
    const raw = readFileSync(TITLES_PATH, "utf8");
    writeFileSync(path.join(OUT_DIR, `productDisplayTitles.backup-${stamp}.json`), raw);
    const titles = JSON.parse(raw) as Record<string, string>;
    Object.assign(titles, newTitles);
    // Numeric-string keys would be reordered by a JS object, so write the file by hand
    // in the existing format: 1-space indent, keys in plain string order.
    const body = Object.keys(titles).sort().map((k) => ` ${JSON.stringify(k)}: ${JSON.stringify(titles[k])}`).join(",\n");
    writeFileSync(TITLES_PATH, `{\n${body}\n}`);
  }
}
console.log(counts);
const byProblem: Record<string, number> = {};
for (const p of problems) byProblem[p.problem.split(":")[0]] = (byProblem[p.problem.split(":")[0]] ?? 0) + 1;
console.log("problems:", byProblem);
console.log(`report: ${path.relative(ROOT, reportPath)}`);
await prisma.$disconnect();

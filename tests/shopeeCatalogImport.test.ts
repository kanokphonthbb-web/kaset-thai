import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import type { Product } from "../lib/products";
import { productDisplayName, productBuyerChecklist } from "../lib/products";
import {
  articleContext,
  articleRecommendations,
  classifyProduct,
  parseArticleProductPicks,
  productCardName,
} from "../lib/productRelevance";
import displayTitles from "../data/productDisplayTitles.json";

type CatalogItem = { product_id: string; title: string; affiliate_url: string; image_url: string };
const catalog = JSON.parse(
  readFileSync(new URL("../data/shopee-catalog/catalog-2026-10-19.json", import.meta.url), "utf8"),
) as { products: CatalogItem[] };

function toProduct(item: CatalogItem): Product {
  return {
    id: `id-${item.product_id}`,
    slug: `product-${item.product_id}`,
    name: item.title,
    imageUrl: item.image_url,
    affiliateLink: item.affiliate_url,
    category: "soil-water-fertilizer",
    keywords: [],
    whyNeeded: "",
    benefits: [],
    usage: "",
    shopeeId: item.product_id,
    status: "active",
    howToChoose: "",
    useCases: [],
    safetyNote: "",
    priceLabel: "",
    priceCheckedAt: null,
    relatedArticles: [],
  };
}

const pool = catalog.products.map(toProduct);
const titles = displayTitles as Record<string, string>;

function recsFor(articleTitle: string) {
  return articleRecommendations(pool, articleContext(articleTitle));
}

test("catalog file: 412 unique product_ids, Shopee short links, Shopee images", () => {
  assert.equal(catalog.products.length, 412);
  assert.equal(new Set(catalog.products.map((p) => p.product_id)).size, 412);
  for (const p of catalog.products) {
    assert.match(p.product_id, /^\d+$/);
    assert.match(p.affiliate_url, /^https:\/\/s\.shopee\.co\.th\/[A-Za-z0-9]+$/);
    assert.match(p.image_url, /^https:\/\/[a-z0-9-]+\.img\.susercontent\.com\//);
  }
});

test("display titles: 12-50 chars and only words from the original title", () => {
  const byId = new Map(catalog.products.map((p) => [p.product_id, p.title]));
  const norm = (s: string) => s.replaceAll("ํา", "ำ").toLowerCase();
  for (const [id, title] of Object.entries(titles)) {
    const original = byId.get(id);
    assert.ok(original, `display title for unknown product ${id}`);
    assert.ok(title.length >= 12 && title.length <= 50, `${id} length ${title.length}`);
    for (const chunk of title.split(" ")) {
      assert.ok(norm(original).includes(norm(chunk)), `${id}: "${chunk}" not in original title`);
    }
  }
});

test("display title overrides apply to listing name and card name only for imported products", () => {
  const [id, title] = Object.entries(titles)[0];
  const item = catalog.products.find((p) => p.product_id === id)!;
  const imported = toProduct(item);
  assert.equal(productDisplayName(imported), title);
  assert.equal(productCardName(imported), title);
  const older = { ...imported, shopeeId: "1" };
  assert.notEqual(productDisplayName(older), title);
});

test("imported products get product-type checks; older products keep the general checklist", () => {
  const pumpId = Object.keys(titles).find((id) => {
    const item = catalog.products.find((p) => p.product_id === id)!;
    return classifyProduct({ name: item.title })?.type === "submersible-pump";
  })!;
  const pump = toProduct(catalog.products.find((p) => p.product_id === pumpId)!);
  assert.ok(productBuyerChecklist(pump).some((line) => line.includes("ขนาดท่อออก")));
  assert.ok(!productBuyerChecklist({ ...pump, shopeeId: "1" }).some((line) => line.includes("ขนาดท่อออก")));
});

test("flood article gets flood gear, not every pump", () => {
  const recs = recsFor("วิธีรับมือน้ำท่วมบ้านและสวน ระบายน้ำขังให้เร็ว");
  assert.ok(recs.length >= 2 && recs.length <= 4);
  const types = recs.map((r) => r.type);
  assert.ok(types.every((t) => ["submersible-pump", "water-hose", "flood-barrier", "flood-bag"].includes(t)), types.join());
  assert.ok(!types.includes("pump") && !types.includes("hand-pump") && !types.includes("solar"));
  assert.ok(types.filter((t) => t === "submersible-pump").length <= 1);
});

test("fish pond article never gets an air purifier", () => {
  const recs = recsFor("เลี้ยงปลานิลในบ่อดิน ให้ออกซิเจนพอ");
  assert.ok(recs.length >= 2);
  for (const r of recs) assert.doesNotMatch(r.product.name, /ฟอกอากาศ|air purifier/iu);
});

test("drip article never gets fish sauce, cosmetic droppers or seeds", () => {
  const recs = recsFor("ระบบน้ำหยดสำหรับสวนผัก ติดตั้งเองได้");
  assert.ok(recs.length >= 2);
  for (const r of recs) {
    assert.doesNotMatch(r.product.name, /น้ำปลา|เครื่องสำอาง|ดรอปเปอร์/u);
    assert.notEqual(r.type, "seed");
  }
});

test("fertilizer article is not padded with seeds for another crop", () => {
  const recs = recsFor("ใส่ปุ๋ยมะม่วงช่วงออกดอก");
  for (const r of recs) assert.notEqual(r.type, "seed");
});

test("hidden when fewer than two products fit; never more than four", () => {
  assert.deepEqual(articleRecommendations(pool, articleContext("ประวัติศาสตร์ไทยสมัยสุโขทัย")), []);
  assert.deepEqual(articleRecommendations(pool.slice(0, 1), articleContext("ระบบน้ำหยด")), []);
  for (const t of ["ปั๊มน้ำสำหรับสวน", "ตัดแต่งกิ่งมะม่วง", "เลี้ยงไก่ไข่หลังบ้าน", "เพาะกล้าผักในถาดหลุม"]) {
    assert.ok(recsFor(t).length <= 4, t);
  }
});

test("near-duplicate listings are not shown together", () => {
  for (const t of ["รับมือน้ำท่วม", "ปั๊มน้ำโซลาร์เซลล์", "เลี้ยงไก่ไข่", "ตัดหญ้าในสวน"]) {
    const names = recsFor(t).map((r) => productCardName(r.product).slice(0, 24));
    assert.equal(new Set(names).size, names.length, t);
  }
});

test("admin picks: ids include, -ids exclude, junk dropped", () => {
  const picks = parseArticleProductPicks(["123", "-456", "abc", "123", 789]);
  assert.deepEqual(picks.include, ["123", "789"]);
  assert.deepEqual([...picks.exclude], ["456"]);
  const first = recsFor("รับมือน้ำท่วม")[0];
  const without = articleRecommendations(pool, articleContext("รับมือน้ำท่วม"), {
    exclude: new Set([first.product.shopeeId!]),
  });
  assert.ok(!without.some((r) => r.product.id === first.product.id));
});

test("agrochemical catalog items the name regex misses are held for registration check", async () => {
  const { getProductSafetyStatus } = await import("../lib/productSafety");
  for (const slug of ["product-25479140673", "product-4042776890", "product-7516946625"]) {
    assert.equal(getProductSafetyStatus({ slug, name: "x" }), "needs-registration-check");
  }
  assert.equal(getProductSafetyStatus({ slug: "product-541", name: "x" }), "verified");
});

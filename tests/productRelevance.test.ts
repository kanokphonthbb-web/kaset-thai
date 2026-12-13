import { test } from "node:test";
import assert from "node:assert/strict";

import type { Product } from "../lib/products";
import {
  TOOL_CONTEXTS,
  HOME_CONTEXT,
  articleContext,
  classifyProduct,
  isNonFarmProduct,
  productCardName,
  recommendProducts,
} from "../lib/productRelevance";

let seq = 0;
function product(name: string, extra: Partial<Product> = {}): Product {
  seq += 1;
  return {
    id: `p${seq}`,
    slug: `product-${seq}`,
    name,
    imageUrl: "https://example.com/x.jpg",
    affiliateLink: "https://s.shopee.co.th/x",
    // Import-time topic keywords are deliberately noisy; matching must ignore them.
    category: "cost-profit",
    keywords: ["บัญชีฟาร์ม", "เครื่องชั่ง", "ป้าย"],
    whyNeeded: "",
    benefits: [],
    usage: "",
    shopeeId: null,
    status: "active",
    howToChoose: "",
    useCases: [],
    safetyNote: "",
    priceLabel: "",
    priceCheckedAt: null,
    relatedArticles: [],
    ...extra,
  };
}

const goldScale = product("เครื่องชั่งทอง ดิจิตอล 0.01g ชั่งเพชร พลอย");
const cablePrinter = product("NIIMBOT เครื่องพิมพ์ฉลากสายเคเบิลเครือข่าย ป้ายสายไฟ");
const dogFood = product("อาหารสุนัข สูตรเนื้อแกะ 10 กก.");
const fertileEggs = product("ไข่เชื้อ ไก่ไข่โรดไอส์แลนด์แดง ฟองละ 25 บาท");
const accountBook = product("สมุดบัญชีรายรับรายจ่าย A4 100 แผ่น");
const plantTag = product("ป้ายชื่อพืชสวนรูปตัวที พลาสติกกันน้ำ 100 ชิ้น");
const produceScale = product("เครื่องชั่งดิจิตอล 30 กก. ตาชั่งคิดราคา");
const eggTray = product("ถาดไข่พลาสติก 30 ช่อง สำหรับไข่ไก่");
const chickenFeeder = product("รางอาหารไก่ไข่ รางอาหารลูกไก่");
const pigFeeder = product("รางอาหารหมู แม่พันธุ์ หนา ทนทาน");
const durianSeed = product("เมล็ดพันธุ์ทุเรียนบ้าน");
const riceSeed = product("เมล็ดพันธุ์ข้าวหอมมะลิ 105");
const dripKit = product("หัวน้ำหยด ปรับได้ ชุดน้ำหยด 20 หัว");
const inactiveBook = product("สมุดบัญชีฟาร์ม รายรับรายจ่าย", { status: "inactive" });

const catalog = [
  goldScale, cablePrinter, dogFood, accountBook, plantTag, produceScale,
  eggTray, chickenFeeder, pigFeeder, durianSeed, riceSeed, dripKit, inactiveBook,
];
const ids = (recs: { product: Product }[]) => recs.map((r) => r.product.id);

test("non-farm listings are never classified", () => {
  for (const p of [goldScale, cablePrinter, dogFood, fertileEggs]) {
    assert.equal(classifyProduct(p), null, p.name);
    assert.equal(isNonFarmProduct(p), true, p.name);
  }
  assert.equal(isNonFarmProduct(accountBook), false);
});

test("classification uses the product name, not import keywords", () => {
  assert.equal(classifyProduct(accountBook)?.type, "account-book");
  assert.equal(classifyProduct(produceScale)?.type, "produce-scale");
  assert.equal(classifyProduct(eggTray)?.type, "egg-handling");
  assert.equal(classifyProduct(dripKit)?.type, "drip");
});

test("farm-record recommends record-keeping items and never gold scales or cable printers", () => {
  const recs = recommendProducts(catalog, TOOL_CONTEXTS["farm-record"]);
  const got = ids(recs);
  assert.ok(got.includes(accountBook.id));
  assert.ok(got.includes(plantTag.id));
  for (const bad of [goldScale, cablePrinter, dogFood, inactiveBook, dripKit]) {
    assert.ok(!got.includes(bad.id), bad.name);
  }
  assert.ok(recs.every((r) => r.reason.length > 0));
});

test("layer-chicken context returns poultry equipment only", () => {
  const recs = recommendProducts(catalog, TOOL_CONTEXTS["egg-farm-profit-calculator"]);
  const got = ids(recs);
  assert.ok(got.includes(eggTray.id));
  assert.ok(got.includes(chickenFeeder.id));
  assert.ok(!got.includes(pigFeeder.id), "pig trough on a chicken page");
});

test("seeds must match the crop in the article", () => {
  const ctx = articleContext("วิธีปลูกข้าวหอมมะลิ ให้ได้ผลผลิตดี");
  assert.ok(ctx);
  const got = ids(recommendProducts(catalog, ctx!));
  assert.ok(got.includes(riceSeed.id));
  assert.ok(!got.includes(durianSeed.id));
});

test("seeds are not shown when the page names no crop", () => {
  const got = ids(recommendProducts(catalog, TOOL_CONTEXTS["plant-cost"]));
  assert.ok(!got.includes(riceSeed.id));
  assert.ok(!got.includes(durianSeed.id));
});

test("empty result when nothing fits, and unknown topics give no context", () => {
  assert.deepEqual(recommendProducts([goldScale, dogFood], TOOL_CONTEXTS["farm-record"]), []);
  assert.equal(articleContext("ประวัติศาสตร์ไทยสมัยสุโขทัย บ่อยครั้ง"), null);
});

test("machines named after seeds, feed or bees get their own type", () => {
  const cases: Array<[string, string | null]> = [
    ["เครื่องหยอดเมล็ดพันธุ์ ปลูกข้าวโพด ถั่ว", "seed-drill"],
    ["เป้หยอดปุ๋ย 30L เครื่องหว่านปุ๋ย", "sprayer"],
    ["เครื่องอบผลไม้แห้ง 5 ชั้น Food Dehydrator อบอาหารสัตว์", "food-dryer"],
    ["เครื่องย่อยกิ่งไม้ เครื่องยนต์ 7 แรง", "shredder"],
    ["กล้องวงจรปิดใส่ซิม 4G กันน้ำ", "farm-camera"],
    ["หัวหนีบมือถือ สำหรับขาตั้งกล้อง", null],
    ["ถุงมือการเลี้ยงผึ้ง หนังตาข่าย", "beekeeping"],
    ["ถังเก็บน้ำ PE 1000 ลิตร", "water-tank"],
  ];
  for (const [name, type] of cases) {
    assert.equal(classifyProduct(product(name))?.type ?? null, type, name);
  }
});

test("new topic rules and the crop-care fallback produce a context", () => {
  assert.ok(articleContext("แปรรูปกล้วยตาก ขายออนไลน์")?.types.includes("food-dryer"));
  assert.ok(articleContext("ติดกล้องวงจรปิดในฟาร์ม")?.types.includes("farm-camera"));
  assert.ok(articleContext("เพลี้ยไฟในมะม่วง")?.types.includes("biocontrol"));
  // "ไร่" must not trigger the mite rule.
  assert.equal(articleContext("ราคาที่ดินต่อไร่ ปี 2569")?.types.includes("biocontrol") ?? false, false);
  // A crop-only title falls back to crop-care gear; an animal-only one does not.
  assert.ok(articleContext("ทุเรียนหมอนทอง นอกฤดู")?.types.includes("pruning-tool"));
  assert.equal(articleContext("กระต่ายสายพันธุ์ยอดนิยม"), null);
  assert.equal(articleContext("ขายส้มโอส่งออกยุโรป ราคาต่างกันแค่ไหน"), null);
});

test("respects max and perType, and is deterministic", () => {
  const a = recommendProducts(catalog, HOME_CONTEXT, { max: 3, perType: 1 });
  const b = recommendProducts(catalog, HOME_CONTEXT, { max: 3, perType: 1 });
  assert.ok(a.length <= 3);
  assert.deepEqual(ids(a), ids(b));
  assert.equal(new Set(a.map((r) => r.type)).size, a.length);
});

test("productCardName shortens long names at a word boundary", () => {
  const long = product(
    "🔥พร้อมส่ง🔥 เครื่องชั่งดิจิตอล 30 กก. ตาชั่งคิดราคา หน้าจอใหญ่ ใช้ได้ทั้งถ่านและไฟบ้าน เหมาะสำหรับร้านค้าและตลาดสด ส่งฟรี",
  );
  const name = productCardName(long);
  assert.ok(name.length <= 60, name);
  assert.ok(!name.includes("🔥"));
  assert.ok(!name.includes("พร้อมส่ง"));
  assert.equal(productCardName(accountBook), accountBook.name);
});

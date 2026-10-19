# Shopee catalog import + article product matching (2026-10-19)

Branch: `feat/shopee-catalog-import` (on top of `feat/contextual-affiliate-recs` de42228).
Source: `kasettakonthai-shopee-affiliate-catalog.json` (412 products), copied to
`data/shopee-catalog/catalog-2026-10-19.json`.

## Import result

`scripts/import-shopee-catalog.mts` (idempotent, keyed on Shopee product_id):

| | count |
|---|---|
| created | 402 |
| updated (existing rows, affiliate link refreshed, empty fields backfilled) | 10 |
| unchanged / duplicate / skipped | 0 / 0 / 0 |
| **total** | **412** |

- A second run gives 0 created, 0 updated and 412 unchanged.
- After import, a DB check found 412 rows, 412 unique IDs and 412 `affiliateLink` values exactly equal to the file's `affiliate_url`. All 412 rows are `active`.
- Nothing is overwritten with an empty value. The original title stays in `name`, and the short display title lives in `data/productDisplayTitles.json` (402 entries; the 10 existing products keep their names).
- Reports are in `data/shopee-catalog/import-report-*.json`, and the rollback file is `data/shopee-catalog/rollback-2026-10-19T09-36-50-563Z.json`.

Problem items (all imported, none skipped):
- **13 unclassified:** pump seals, pump shafts, pump controllers, a fertiliser basket, a fuel siphon, a chemical PE tube, a bushing, and chemical sets without a clear type. They appear on the listing and category pages but are never auto-recommended in articles.
- **33 held for registration check** (fertiliser, microbes, hormones and agrochemicals): 30 caught by the existing name regex, plus 3 added to `data/productSafetyAllowlist.json` (`product-25479140673`, `product-4042776890`, `product-7516946625`). Under the existing policy these pages are `noindex` and not listed. 2 of the 10 pre-existing rows also match the regex by title, which is unchanged behaviour.
- **47 display titles are shared** because the source titles are near-identical (the same item listed by several shops).
- Some catalog `category` values are wrong for the item. The type map uses the product title, not the catalog category.

Indexing: under the 2026-10-13 rule (a safety-verified active product is indexed), 372 new product pages enter `/products`, the category pages and the sitemap. The local sitemap diff against live showed **0 URLs removed and 375 `/products/product-<id>` added** before the 3 extra holds.

## Article matching

All matching is rule-based in `lib/productRelevance.ts` and keys on the product **title**: a task or topic signal maps to an ordered list of product types, and the page's crop/animal must match for subject-specific types. There is no GSC data in this repo, so selection is based on content intent, not traffic.

Rules for the block:
- It shows 2–4 products, at most 1 per type (2 when fewer than 2 would show otherwise).
- It is hidden when fewer than 2 products fit, and near-duplicates are dropped.
- It sits after the article body, never before the main content.

Fixes made during sampling:
- "ปลูกบลูเบอร์รี่" no longer matches the frog subject.
- "บ่อไส้เดือน" no longer triggers aquaculture.
- Solar, pump, timer and sprinkler topics now lead with their own product type.
- Sprayers and pump spare parts are no longer typed as pumps.
- Fertiliser baskets and planter tools are no longer typed as fertiliser.
- Field-fertiliser topics no longer pull potting media.

Admin control: the article editor has a "สินค้าในบทความ" field. It accepts Shopee product IDs to include, and `-<id>` to exclude. Static articles read `data/articleProductPicks.json`.

Sample of real articles (from the production DB; * = newly imported product):

| Article | Products (type) |
|---|---|
| /articles/agri-tech-tools-solar-water-pump-941 | ปั๊มโซล่าเซลล์ AS01B2 (solar), *ปั๊มบาดาลจุ่ม 220V (pump), *ปั๊มโคลนสแตนเลส (submersible), *สายส่งน้ำผ้าร่ม (hose) |
| /articles/mixed-farming-farm-risk-management-527 | *ปั๊มแช่ DC 12V, *สายส่งน้ำผ้าร่ม, *ถุงกันน้ำท่วมไม่ต้องใส่ทราย, *ถุงกันน้ำท่วมใบใหญ่ |
| /articles/diseases-pineapple-heart-rot-drainage-mistakes | *ปั๊มโคลน, *สายส่งน้ำ, *แผงกันน้ำ, *ถุงกันน้ำ |
| /articles/soil-water-fertilizer-waterlogging-drainage-investment-decision | same flood/drainage set |
| /articles/plants-flood-2569-vegetable-plot-recovery | same flood/drainage set |
| /articles/soil-water-fertilizer-drip-irrigation-589 | หัวหยดปรับได้ (drip), สปริงเกอร์ 360 (sprinkler), บอลวาล์ว PVC (fitting), *สายส่งน้ำ |
| /articles/soil-water-fertilizer-cost-mini-sprinkler-mango | สปริงเกอร์ (sprinkler), บอลวาล์ว (fitting), เครื่องตั้งเวลารดน้ำ (timer), *ปั๊มบาดาลจุ่ม |
| /articles/cost-profit-checklist-808 | เมล็ดผักสลัด (seed, crop matched), ที่คีบเมล็ด, *ดินปลูกผัก 10 กก., ป้ายชื่อพืช |
| /articles/plants-care-rice-jasmine | เซ็นเซอร์ความชื้นดิน, *พลั่วพลาสติกเสริมเหล็ก (+ curated rice seed) |
| /articles/agri-tech-tools-battery-vs-gasoline-brush-cutter | *จานตัดหญ้า, หมุดปักดิน, ช้อนพรวนดิน, รองเท้าบูท |
| /articles/fishery-water-quality-pond-80 | *ปั๊มลม SONIC (aeration), แถบวัด pH, บ่อผ้าใบ, สวิงช้อนปลา |
| /articles/mixed-farming-catfish-vegetable-raft-pond-edge-combo | *ปั๊มลม, แถบวัด pH, กระชังบก 2x3, สวิงช้อนปลา |
| /articles/animals-cost-raise-layer-duck | *ถังอาหารไก่/เป็ด, ถ้วยให้น้ำ, ถาดไข่, โรงเรือนสัตว์ปีก |

Known caveat: on `/articles/animals-how-to-raise-layer-duck`, the earlier curated list still includes a poultry medicine powder and a food item. That curation was left as it was and should be reviewed in admin.

## Card, CTA and disclosure

- **Card:** a lazy image with a fallback (`/images/product-fallback.svg`), a short name, a type label, the reason, up to 2 "เช็กก่อนซื้อ" points and the CTA "ดูสินค้าและราคาที่ Shopee".
- **Link:** `affiliate_url` exactly as given, with `rel="sponsored nofollow noopener noreferrer"`.
- **No made-up data:** no price, stock, rating, review or countdown is shown, and `commission_rate_percent` is never rendered.
- **Disclosure:** shown under every block.

## Tracking

The existing GA4 setup is reused:
- `affiliate_product_impression` fires once per card when it becomes visible.
- `recommended_product_click` fires on a card click.
- `affiliate_product_click` fires on the Shopee button.

Params are `product_id`, `page_path`, `placement` and `recommendation_position`. No personal data is sent, and clicks are not counted as revenue.

## Verification

- `npx tsc --noEmit`: clean.
- `npm test`: 229 tests, 228 pass, 0 fail, 1 skipped (pre-existing).
- `next build` with the production env: exit 0.
- SEO diff on 16 URLs (`baseline-live-2026-10-19.json` vs `after-catalog-local-2026-10-19.json`): status, title, description, robots, canonical, H1 and JSON-LD types are identical everywhere. `robots.txt` is byte-identical. The sitemap only gains product URLs.
- Mobile at 375px in headless Chrome (article, /products, product page): CLS 0 and no horizontal overflow.
- Shopee links were not opened. Only their format was checked (`https://s.shopee.co.th/<code>`).

## Rollback

1. **Data:** run
   ```
   set -a; source .env.vercel; set +a
   npx tsx scripts/rollback-shopee-catalog.mts --file data/shopee-catalog/rollback-2026-10-19T09-36-50-563Z.json --dry
   ```
   Then run it again without `--dry`. This deletes the 402 created rows (only rows still unchanged since import) and restores the 10 updated rows' previous values.
2. **Code:** `git revert` the merge commit and deploy once, or promote the previous Vercel deployment.

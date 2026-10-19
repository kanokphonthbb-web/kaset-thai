# Contextual affiliate recommendations — change report (2026-10-19)

Branch: `feat/contextual-affiliate-recs` (from `main` 1256eba). Not deployed.

## Problem found (Phase 1)

1. `lib/affiliateMatch.ts` matched products by substring on `Product.category` and
   `Product.keywords`. Those fields hold the *article topic* a product was imported
   for, not what the product is. Result: gold scales, network-cable label printers,
   dog food and hatching eggs showed on farm tools and articles.
2. Homepage picked the first product of each article category (round-robin), so
   dog food and fertile eggs appeared in "สินค้าเพื่อการเกษตรแนะนำ".
3. Articles topped up with random products from the same category.
4. `lib/analytics.ts` pushed plain `{event: ...}` objects to `dataLayer`. Production
   loads GA4 `gtag.js` only (GTM is skipped when GA is set), and gtag.js ignores
   plain objects, so custom events were most likely never recorded.

## What changed

Logic (Phase 2)
- `lib/productRelevance.ts` (new): classifies each product by its **name** into one
  of 38 product types (account book, plot label, produce scale, drip, feeder, egg
  tray, pond, …) with include/exclude rules, plus a never-farm blocklist (gold
  scales, network cable, POS, pet food, cosmetics, figures…) and a live-animal /
  hatching-egg blocklist. Pages declare a context (ordered list of types, optional
  crop/animal subjects). Seeds, fertiliser, feed, books and mushroom spawn are
  "subject-specific": shown only when the page names the same crop/animal.
  Scoring is deterministic, max 2 per type, near-duplicate listings removed.
  No paid AI, no DB writes, no schema change.
- Tools: every `AffiliateRecommendations` call now passes `context="<tool slug>"`
  instead of `tags`. `/tools/plant-cost` gained a recommendation block after the
  calculator (it had none). The legacy `tags` prop still works.
- Homepage: 8 broadly useful farm items, one per type (`HOME_CONTEXT`).
- Articles: topic → types via `articleContext()`; no random top-up. Curated
  per-article lists are kept, minus never-farm/live-animal listings, and topped
  up only with rule-based matches. Section hidden when nothing fits.
- Long names are shortened for display only (`productCardName`, ≤60 chars, Thai
  word-boundary cut). Stored names are unchanged.

Card (Phase 3)
- `ProductCard` gained optional `displayName`, `reason`, `recommendation`
  props. Without them it renders exactly as before (product listing pages
  unaffected). Recommendation blocks show 2 columns on mobile, a one-line reason,
  and keep lazy-loaded `next/image`.

Tracking (Phase 4)
- `track()` now calls `gtag('event', …)` when gtag is loaded, queues an
  `arguments` entry when GA is configured but gtag is not yet initialised, and
  falls back to the old dataLayer object push otherwise. No second GA install.
- New events: `affiliate_product_impression` (once per card when the block is
  ≥25% visible), `recommended_product_click` (card click), `affiliate_product_click`
  (outbound Shopee button on product pages), `tool_result_view` (mirrors every
  existing `tool_result`). Params: `page_path`, `product_id`, `product_category`
  (product type), `placement` (`home`, `article`, `tool:<slug>`, `product_page`),
  `tool_name`, `recommendation_position`. No user input or personal data.
- Legacy `affiliate_impression` is still sent from recommendation blocks, but
  now fires on visibility (not mount) and `category` is the placement name.
  Treat data before/after this deploy as separate series.

## Files

New: `lib/productRelevance.ts`, `components/RecommendationTracker.tsx`,
`components/AffiliateClickTracker.tsx`, `tests/productRelevance.test.ts`,
`scripts/seo-baseline.mjs`, `docs/affiliate-recs/*`.

Changed: `components/AffiliateRecommendations.tsx`, `components/ProductCard.tsx`,
`components/DbArticleView.tsx`, `lib/analytics.ts`, `app/page.tsx`,
`app/articles/[slug]/page.tsx`, `app/products/[slug]/page.tsx` (data-* attributes
on outbound buttons only; href/rel/target unchanged), 19 `app/tools/*/page.tsx`
(prop swap; plant-cost adds the block).

Not touched: URLs, routing, titles, meta descriptions, H1, canonical, JSON-LD,
robots.txt, sitemap.xml, header/nav/footer/breadcrumb, DB schema/data,
affiliate URLs, in-body product links on non-curated articles, dependencies.

## Verification

- `npm test`: 217 tests, 216 pass, 0 fail, 1 skipped (pre-existing). 9 new tests
  cover gold scale/cable printer/dog food/hatching eggs rejected, farm-record
  context, layer-chicken context excludes pig trough, crop-matched seeds,
  empty result hides block, determinism, name shortening.
- `tsc --noEmit`: clean. `next build` (production env): exit 0.
- ESLint: not run — the project has no ESLint config (Next prompts to create one).
- SEO before/after (`baseline-live-2026-10-19.json` vs `after-local-2026-10-19.json`,
  16 URLs): status, title, description, robots, canonical, H1 and JSON-LD types
  identical on every page; robots.txt and sitemap.xml byte-identical.
- All product links rendered in new blocks return 200 locally.
- Products shown before/after: `before-products-shown.txt`, `after-products-shown.txt`.
- Not verified: real GA4 receipt (needs production + GA4 DebugView), Core Web
  Vitals on production, visual check at 375px in a real browser.

## Rollback

Code-only change. Revert the branch merge commit (`git revert -m 1 <merge>`) and
redeploy, or redeploy the previous Vercel deployment from the dashboard
(Deployments → previous → Promote). No data migration to undo.

## Owner setup in GA4

1. Admin → Custom definitions → create event-scoped dimensions: `placement`,
   `product_id`, `product_category`, `tool_name`, `recommendation_position`,
   `page_path` (optional; GA already has page path).
2. Admin → Events → mark `affiliate_product_click` as a key event.
3. After deploy, open DebugView with `?debug_mode=1` or GA Debugger and confirm
   the four new events arrive.

## Checklist after deploy

- Day 7: Search Console — no new 404/coverage errors, indexed page count stable;
  GA4 — new events arriving, impression→click rate per placement.
- Day 14: compare Shopee affiliate clicks/orders vs the 14 days before; check the
  `tool:` placements with zero clicks and review their product types.
- Day 28: rankings/clicks for the 16 baseline URLs vs before; CWV report; decide
  whether to widen article contexts or add more product types for the ~380
  unclassified listings.

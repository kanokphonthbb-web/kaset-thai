// SEO snapshot for a fixed URL list. Usage: node scripts/seo-baseline.mjs <baseUrl> <out.json>
// Captures status, title, meta description, H1, canonical, robots meta, JSON-LD types,
// internal link count and product-card count so before/after runs can be diffed.
import { parse } from "node-html-parser";
import { writeFileSync } from "node:fs";

const base = process.argv[2] ?? "https://www.kasettakonthai.com";
const out = process.argv[3] ?? "seo-baseline.json";
const paths = [
  "/", "/products", "/tools/farm-record", "/tools/plant-cost", "/products/product-1",
  "/articles/plants-how-to-grow-rice-jasmine",
  "/articles/animals-cost-raise-beef-cattle",
  "/articles/fishery-how-to-raise-white-shrimp",
  "/articles/soil-water-fertilizer-clay-soil-581",
  "/articles/cost-profit-checklist-796",
  "/articles/diseases-care-weed-control-689",
  "/articles/agri-tech-tools-agri-drone-940",
  "/articles/animals-how-to-raise-layer-chicken",
  "/articles/soil-water-fertilizer-wh-drip-what-types",
  "/robots.txt", "/sitemap.xml",
];

const rows = [];
for (const p of paths) {
  const t0 = Date.now();
  const res = await fetch(base + p, { redirect: "follow", headers: { "user-agent": "kaset-seo-baseline" } });
  const ms = Date.now() - t0;
  const body = await res.text();
  if (!(res.headers.get("content-type") ?? "").includes("html")) {
    rows.push({ path: p, status: res.status, bytes: body.length, sha: hash(body) });
    continue;
  }
  const root = parse(body);
  const meta = (n) => root.querySelector(`meta[name="${n}"]`)?.getAttribute("content") ?? null;
  const ld = root.querySelectorAll('script[type="application/ld+json"]').flatMap((s) => {
    try { const j = JSON.parse(s.text); return collectTypes(j); } catch { return ["INVALID"]; }
  });
  const links = root.querySelectorAll("a[href]").map((a) => a.getAttribute("href"));
  rows.push({
    path: p,
    status: res.status,
    finalUrl: res.url,
    ms,
    bytes: body.length,
    title: root.querySelector("title")?.text ?? null,
    description: meta("description"),
    robots: meta("robots"),
    h1: root.querySelectorAll("h1").map((h) => h.text.trim()),
    canonical: root.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null,
    ldTypes: [...new Set(ld)].sort(),
    internalLinks: links.filter((h) => h.startsWith("/") || h.includes("kasettakonthai.com")).length,
    productLinks: links.filter((h) => /\/products\/product-/.test(h)).length,
    scripts: root.querySelectorAll("script[src]").length,
  });
}
writeFileSync(out, JSON.stringify(rows, null, 2));
console.log(`wrote ${rows.length} rows to ${out}`);

function collectTypes(j) {
  if (Array.isArray(j)) return j.flatMap(collectTypes);
  if (!j || typeof j !== "object") return [];
  const own = j["@type"] ? [].concat(j["@type"]) : [];
  return [...own, ...(j["@graph"] ? collectTypes(j["@graph"]) : [])];
}
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }

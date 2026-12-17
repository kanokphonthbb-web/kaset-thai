import type { MetadataRoute } from "next";
import { ARTICLES, CATEGORIES, TOOLS } from "@/lib/data";
import { SITE_URL } from "@/lib/site";
import { prisma } from "@/lib/prisma";
import { getAllStarterKits } from "@/lib/starterKits";
import { REDIRECTED_ARTICLE_SLUGS } from "@/lib/articleSeoRules.mjs";
import { isArticleIndexable } from "@/lib/articleNoindex.mjs";
import { getAllProducts, isProductIndexable } from "@/lib/products";
import { PRODUCT_CATEGORIES } from "@/lib/productCategories";
import { PROVINCES } from "@/lib/weather/locations";
import { PRODUCT_SLUGS } from "@/lib/agri-data/slugs";
import {
  articleContentModifiedAt,
  categoryArchiveHref,
} from "@/lib/articleDiscovery";

// Cache the generated sitemap instead of querying Turso on every crawler hit.
// Article lastmod uses contentUpdatedAt so unrelated DB backfills do not emit false freshness.
export const dynamic = "force-static";
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = [
    "",
    "/about",
    "/tools",
    "/blog",
    "/products",
    "/tanks",
    "/prices",
    "/weather",
    "/farm-dashboard",
    "/data-sources",
    "/data-methodology",
  ].map((path) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: "weekly" as const,
    priority: path === "" ? 1 : path === "/weather" || path === "/prices" ? 0.8 : 0.7,
  }));

  // หน้าอากาศรายจังหวัด — พยากรณ์สด + บริบทเกษตร (unique value ต่อจังหวัด)
  const weatherProvinceRoutes = PROVINCES.map((p) => ({
    url: `${SITE_URL}/weather/${p.slug}`,
    changeFrequency: "daily" as const,
    priority: 0.6,
  }));

  const priceProductRoutes = Object.values(PRODUCT_SLUGS).filter((slug) => slug !== "dry-coconut-small").map((slug) => ({
    url: `${SITE_URL}/prices/${slug}`,
    changeFrequency: "daily" as const,
    priority: 0.6,
  }));

  const categoryRoutes = CATEGORIES.filter((c) => c.href.startsWith("/")).map((c) => ({
    url: `${SITE_URL}${c.href.split("#")[0]}`,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  const categoryArchiveRoutes = CATEGORIES.map((category) => ({
    url: `${SITE_URL}${categoryArchiveHref(category.slug)}`,
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  const toolRoutes = TOOLS.map((t) => ({
    url: `${SITE_URL}${t.href}`,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  const productCategoryRoutes = PRODUCT_CATEGORIES.map((category) => ({
    url: `${SITE_URL}/products/category/${category.slug}`,
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  const starterKitRoutes = getAllStarterKits().map((kit) => ({
    url: `${SITE_URL}/tools/starter-kits/${encodeURIComponent(kit.kitId)}`,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  const staticArticleRoutes = ARTICLES.map((a) => ({
    url: `${SITE_URL}/articles/${a.slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  const [postsResult, productsResult] = await Promise.allSettled([
    prisma.article.findMany({
      where: {
        status: "published",
        slug: { notIn: [...REDIRECTED_ARTICLE_SLUGS] },
      },
      select: {
        slug: true,
        contentUpdatedAt: true,
        publishedAt: true,
        createdAt: true,
      },
    }),
    getAllProducts(),
  ]);

  // บทความจากระบบหลังบ้าน (CMS) ที่เผยแพร่แล้ว
  const cmsArticleRoutes: MetadataRoute.Sitemap =
    postsResult.status === "fulfilled"
      ? postsResult.value
          // หน้าที่ถูกตั้ง noindex (ตระกูล angle-variant / เนื้อหาสั้น) ไม่ควรอยู่ใน sitemap
          .filter((p) => isArticleIndexable(p.slug))
          .map((p) => ({
      url: `${SITE_URL}/articles/${encodeURIComponent(p.slug)}`,
      lastModified: articleContentModifiedAt(p),
      changeFrequency: "monthly" as const,
      priority: 0.7,
        }))
      : [];

  // สินค้าเพื่อการเกษตร (affiliate) — เฉพาะที่ status active เท่านั้น (held ไม่รวม)
  const productRoutes: MetadataRoute.Sitemap =
    productsResult.status === "fulfilled"
      ? productsResult.value.filter(isProductIndexable).map((p) => ({
      url: `${SITE_URL}/products/${encodeURIComponent(p.slug)}`,
      lastModified: p.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.6,
        }))
      : [];

  const all = [
    ...staticRoutes,
    ...weatherProvinceRoutes,
    ...priceProductRoutes,
    ...categoryRoutes,
    ...categoryArchiveRoutes,
    ...toolRoutes,
    ...productCategoryRoutes,
    ...starterKitRoutes,
    ...staticArticleRoutes,
    ...cmsArticleRoutes,
    ...productRoutes,
  ];
  const seen = new Set<string>();
  return all.filter((r) => (seen.has(r.url) ? false : seen.add(r.url)));
}

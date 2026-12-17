import { unstable_cache } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { REDIRECTED_ARTICLE_SLUGS } from "@/lib/articleSeoRules.mjs";

/**
 * Cached article listings for pages that are rendered per request.
 *
 * /blog and /blog/category/[slug] read `searchParams` (pagination), so they
 * render on every request. Each render ran a COUNT plus an ORDER BY publishedAt
 * query, and with no index on publishedAt Turso bills every scanned row as a
 * read. Crawlers paging through the archive exhausted the monthly read quota.
 * The results now live in the Next data cache for an hour, tagged "articles";
 * admin article saves call revalidateTag(ARTICLES_CACHE_TAG). Articles written
 * straight to the database by scripts show up within the hour.
 */

export const ARTICLES_CACHE_TAG = "articles";
const REVALIDATE_SECONDS = 3600;

const publishedWhere = {
  status: "published",
  slug: { notIn: [...REDIRECTED_ARTICLE_SLUGS] },
} satisfies Prisma.ArticleWhereInput;

export type BlogListPost = {
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string;
  category: { name: string } | null;
};

export const getCachedBlogPage = unstable_cache(
  async (page: number, perPage: number): Promise<{ total: number; posts: BlogListPost[] }> => {
    const [total, posts] = await Promise.all([
      prisma.article.count({ where: publishedWhere }),
      prisma.article.findMany({
        where: publishedWhere,
        orderBy: { publishedAt: "desc" },
        skip: (page - 1) * perPage,
        take: perPage,
        select: {
          slug: true,
          title: true,
          excerpt: true,
          coverImage: true,
          category: { select: { name: true } },
        },
      }),
    ]);
    return { total, posts };
  },
  ["blog-page-v1"],
  { revalidate: REVALIDATE_SECONDS, tags: [ARTICLES_CACHE_TAG] },
);

export type CategoryListPost = {
  slug: string;
  title: string;
  excerpt: string;
  coverImage: string;
  subcategory: string;
};

export const getCachedCategoryPage = unstable_cache(
  async (
    categorySlug: string,
    page: number,
    perPage: number,
  ): Promise<{ total: number; posts: CategoryListPost[] }> => {
    const where = {
      ...publishedWhere,
      category: { slug: categorySlug },
    } satisfies Prisma.ArticleWhereInput;
    const [total, posts] = await Promise.all([
      prisma.article.count({ where }),
      prisma.article.findMany({
        where,
        orderBy: [{ publishedAt: "desc" }, { articleNo: "asc" }],
        skip: (page - 1) * perPage,
        take: perPage,
        select: {
          slug: true,
          title: true,
          excerpt: true,
          coverImage: true,
          subcategory: true,
        },
      }),
    ]);
    return { total, posts };
  },
  ["blog-category-page-v1"],
  { revalidate: REVALIDATE_SECONDS, tags: [ARTICLES_CACHE_TAG] },
);

export type SearchIndexEntry = {
  title: string;
  slug: string;
  excerpt: string;
  focusKeyword: string;
  metaDescription: string;
};

/**
 * Lightweight index of every published article for /api/search, newest first.
 * Kept in module memory per server instance (it can exceed the 2MB data-cache
 * entry limit), refreshed at most once an hour. Searching it in memory replaces
 * a LIKE scan over the full article table (including `content`) per request.
 */
const SEARCH_INDEX_TTL_MS = REVALIDATE_SECONDS * 1000;
let searchIndex: { at: number; entries: SearchIndexEntry[] } | null = null;
let searchIndexLoading: Promise<SearchIndexEntry[]> | null = null;

export async function getArticleSearchIndex(): Promise<SearchIndexEntry[]> {
  if (searchIndex && Date.now() - searchIndex.at < SEARCH_INDEX_TTL_MS) return searchIndex.entries;
  if (!searchIndexLoading) {
    searchIndexLoading = prisma.article
      .findMany({
        where: publishedWhere,
        orderBy: { publishedAt: "desc" },
        select: { title: true, slug: true, excerpt: true, focusKeyword: true, metaDescription: true },
      })
      .then((entries) => {
        searchIndex = { at: Date.now(), entries };
        return entries;
      })
      .catch((error) => {
        // Keep serving the previous index if the refresh fails.
        if (searchIndex) return searchIndex.entries;
        throw error;
      })
      .finally(() => {
        searchIndexLoading = null;
      });
  }
  return searchIndexLoading;
}

export function searchArticleIndex(entries: SearchIndexEntry[], query: string, limit = 20) {
  const q = query.toLowerCase();
  const hits: SearchIndexEntry[] = [];
  for (const entry of entries) {
    if (
      entry.title.toLowerCase().includes(q) ||
      entry.excerpt.toLowerCase().includes(q) ||
      entry.focusKeyword.toLowerCase().includes(q) ||
      entry.metaDescription.toLowerCase().includes(q)
    ) {
      hits.push(entry);
      if (hits.length >= limit) break;
    }
  }
  return hits;
}

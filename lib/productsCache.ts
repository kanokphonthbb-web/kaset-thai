import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isProductIndexable, productsFromRows, type Product, type ProductRow } from "@/lib/products";

/**
 * Cached product list for article renders.
 *
 * Article pages used to query every active product (and map/filter ~1.5k rows)
 * on each render. The raw rows are now kept in the Next data cache under the
 * `products` tag; the mapping still runs in code, so a deploy that changes the
 * mapping or the override JSON files applies immediately.
 *
 * Revalidate is 86400 (not shorter) on purpose: Next lowers a page's ISR
 * interval to the smallest revalidate of any cached call it makes, so a shorter
 * value here would shorten the article pages' 24h ISR interval too.
 * Admin product saves call revalidateTag("products"), which also refreshes the
 * article pages that were rendered with this data.
 */

export const PRODUCTS_CACHE_TAG = "products";

// Every column toProduct reads, in a fixed order. Rows are stored as value
// tuples (no repeated key names) to stay well under the 2MB data-cache limit.
const COLUMNS = [
  "id",
  "slug",
  "name",
  "imageUrl",
  "affiliateLink",
  "category",
  "keywords",
  "whyNeeded",
  "benefits",
  "usage",
  "shopeeId",
  "status",
  "howToChoose",
  "useCasesJson",
  "safetyNote",
  "priceLabel",
  "priceCheckedAt",
  "relatedArticlesJson",
  "updatedAt",
] as const satisfies readonly (keyof ProductRow)[];

type Column = (typeof COLUMNS)[number];
export type CachedRows = { columns: string[]; rows: unknown[][] };

const DATA_CACHE_LIMIT = 2 * 1024 * 1024;

const SELECT = Object.fromEntries(COLUMNS.map((column) => [column, true])) as Record<Column, true>;

export function encodeProductRows(rows: ProductRow[]): CachedRows {
  return { columns: [...COLUMNS], rows: rows.map((row) => COLUMNS.map((column) => row[column])) };
}

const getCachedActiveProductRows = unstable_cache(
  async (): Promise<CachedRows> => {
    // Same query as getAllProducts (status + ordering), minus createdAt.
    const rows = await prisma.product.findMany({
      where: { status: "active" },
      orderBy: { createdAt: "asc" },
      select: SELECT,
    });
    const payload = encodeProductRows(rows);
    const size = JSON.stringify(payload).length;
    if (size > DATA_CACHE_LIMIT * 0.9) {
      console.warn(
        `[productsCache] cached product rows are ${size} chars; Next skips data-cache entries over ${DATA_CACHE_LIMIT}, so this would stop being cached.`,
      );
    }
    return payload;
  },
  ["products-active-rows-v1"],
  { revalidate: 86400, tags: [PRODUCTS_CACHE_TAG] },
);

function toDate(value: unknown): Date {
  return value instanceof Date ? value : new Date(value as string);
}

export function decodeProductRows(payload: CachedRows): ProductRow[] {
  const index = new Map(payload.columns.map((column, i) => [column, i]));
  const at = (row: unknown[], column: Column) => row[index.get(column) as number];
  return payload.rows.map((row) => {
    const decoded = Object.fromEntries(COLUMNS.map((column) => [column, at(row, column)])) as Record<
      Column,
      unknown
    >;
    // The data cache stores JSON, so Dates come back as ISO strings.
    const priceCheckedAt = decoded.priceCheckedAt;
    return {
      ...(decoded as unknown as ProductRow),
      priceCheckedAt: priceCheckedAt == null ? null : toDate(priceCheckedAt),
      updatedAt: toDate(decoded.updatedAt),
    };
  });
}

// The mapping + isProductIndexable filter is deterministic for a given payload,
// so reuse the result while the cached payload is unchanged.
let memo: { key: string; products: Product[] } | null = null;

/**
 * Equivalent to `(await getAllProducts()).filter(isProductIndexable)`, served
 * from the data cache. Callers must not mutate the returned array.
 */
export async function getCachedIndexableProducts(): Promise<Product[]> {
  const payload = await getCachedActiveProductRows();
  const key = JSON.stringify(payload);
  if (memo && memo.key === key) return memo.products;
  const products = productsFromRows(decodeProductRows(payload)).filter(isProductIndexable);
  memo = { key, products };
  return products;
}

/**
 * Equivalent to `(await getProductsByCategory(category)).filter(isProductIndexable)`,
 * served from the same cached rows. Filters on the raw row category (before
 * PRODUCT_CATEGORY_OVERRIDES), exactly like the database query did.
 */
export async function getCachedIndexableProductsByCategory(category: string): Promise<Product[]> {
  const payload = await getCachedActiveProductRows();
  const rows = decodeProductRows(payload).filter((row) => row.category === category);
  return productsFromRows(rows).filter(isProductIndexable);
}

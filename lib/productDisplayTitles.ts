import displayTitlesRaw from "@/data/productDisplayTitles.json";

// Short, readable titles for products imported from the Shopee catalog
// (2026-10-19), keyed by Shopee product_id. Each title only reuses words from the
// original listing title (no added claims). The stored product name stays the
// original title. Products that existed before that import are deliberately not
// listed, so their page titles and H1s do not change.
const DISPLAY_TITLES = displayTitlesRaw as Record<string, string>;

export function productDisplayTitleOverride(product: { shopeeId?: string | null }): string | null {
  return (product.shopeeId && DISPLAY_TITLES[product.shopeeId]) || null;
}

/** True for products added by the 2026-10-19 Shopee catalog import. */
export function isCatalogImportProduct(product: { shopeeId?: string | null }): boolean {
  return productDisplayTitleOverride(product) !== null;
}

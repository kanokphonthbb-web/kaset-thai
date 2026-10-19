import { matchAffiliateProducts } from "@/lib/affiliateMatch";
import { getAllProducts, isProductIndexable } from "@/lib/products";
import {
  TOOL_CONTEXTS,
  productCardName,
  recommendProducts,
  type RecommendationContext,
} from "@/lib/productRelevance";
import ProductCard from "@/components/ProductCard";
import AffiliateImpressionPing from "@/components/AffiliateImpressionPing";
import RecommendationTracker from "@/components/RecommendationTracker";

const DISCLOSURE =
  "ลิงก์นี้เป็นลิงก์พันธมิตร (affiliate link) หากคุณสั่งซื้อผ่านลิงก์นี้ เว็บไซต์อาจได้รับค่าคอมมิชชันโดยที่คุณไม่ต้องจ่ายเพิ่ม";

// Shared "related products" block. Renders nothing (returns null) when there
// are zero matches — the section must fully disappear rather than show an
// empty state.
//
// Preferred: pass `context` (a TOOL_CONTEXTS key such as "farm-record", or a
// RecommendationContext) for rule-based, type-aware matching. The legacy
// `tags` prop still works for any caller not migrated yet.
export default async function AffiliateRecommendations({
  tags,
  context,
  placement,
  heading = "สินค้าที่เกี่ยวข้อง",
  max = 4,
}: {
  tags?: string[];
  context?: string | RecommendationContext;
  placement?: string;
  heading?: string;
  max?: number;
}) {
  if (!context) {
    if (!tags?.length) return null;
    return <LegacyRecommendations tags={tags} heading={heading} />;
  }

  const contextKey = typeof context === "string" ? context : undefined;
  const resolved = typeof context === "string" ? TOOL_CONTEXTS[context] : context;
  if (!resolved) return null;

  const products = (await getAllProducts()).filter(isProductIndexable);
  const recommendations = recommendProducts(products, resolved, { max });
  if (recommendations.length === 0) return null;

  const placementName = placement ?? (contextKey ? `tool:${contextKey}` : "recommendations");
  const toolName = contextKey?.split(":")[0];

  return (
    <section className="card mt-10" aria-label={heading} data-rec-section>
      <RecommendationTracker placement={placementName} toolName={toolName} />
      <h2 className="font-display text-xl font-bold text-ink">{heading}</h2>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
        {recommendations.map((rec, index) => (
          <ProductCard
            key={rec.product.id}
            product={rec.product}
            compact
            displayName={productCardName(rec.product)}
            reason={rec.reason}
            recommendation={{ type: rec.type, position: index + 1 }}
          />
        ))}
      </div>
      {/* Same disclosure wording used on /products/[slug] — reused, not invented */}
      <p className="mt-4 text-xs text-stone">{DISCLOSURE}</p>
    </section>
  );
}

async function LegacyRecommendations({ tags, heading }: { tags: string[]; heading: string }) {
  const products = await matchAffiliateProducts(tags);
  if (products.length === 0) return null;

  return (
    <section className="card mt-10">
      <AffiliateImpressionPing count={products.length} category={tags[0]} />
      <h2 className="font-display text-xl font-bold text-ink">{heading}</h2>
      <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} compact />
        ))}
      </div>
      <p className="mt-4 text-xs text-stone">{DISCLOSURE}</p>
    </section>
  );
}

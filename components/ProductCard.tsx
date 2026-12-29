import Link from "next/link";
import ProductImage from "@/components/ProductImage";

// Structural subset — deliberately excludes the outbound link field so this
// component works with any trimmed product shape (e.g. the browse/search list,
// which must never serialize the raw outbound link into client hydration payload).
type CardProduct = {
  id: string;
  slug: string;
  name: string;
  imageUrl: string;
};

export default function ProductCard({
  product,
  compact = false,
  priority = false,
  displayName,
  reason,
  recommendation,
}: {
  product: CardProduct;
  compact?: boolean;
  priority?: boolean;
  /** Shortened title for display; the stored product name is unchanged. */
  displayName?: string;
  /** One-line reason the product fits the page it is shown on. */
  reason?: string;
  /** Tracking metadata read by RecommendationTracker. */
  recommendation?: { type: string; position: number };
}) {
  const title = displayName ?? product.name;
  return (
    <Link
      href={`/products/${product.slug}`}
      prefetch={false}
      data-rec-id={recommendation ? product.id : undefined}
      data-rec-type={recommendation?.type}
      data-rec-position={recommendation?.position}
      className={`group flex h-full flex-col rounded-2xl bg-paper shadow-sm ring-1 ring-ash/15 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg hover:ring-lime-deep/50 ${
        compact ? "p-2.5" : "p-3"
      }`}
    >
      {/* Product photo — object-contain so photos on white backgrounds don't get cropped */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-mist">
        <ProductImage
          src={product.imageUrl}
          alt={title}
          fill
          sizes="(max-width: 640px) 85vw, (max-width: 1024px) 46vw, 270px"
          quality={55}
          priority={priority}
          className="object-contain transition-transform duration-300 group-hover:scale-105"
        />
      </div>

      <div className={`flex flex-1 flex-col ${compact ? "pt-2.5" : "pt-3.5"}`}>
        <h3
          className={`line-clamp-2 font-display font-bold text-ink ${
            compact ? "text-sm" : "text-base"
          }`}
        >
          {title}
        </h3>

        {reason && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-stone">{reason}</p>}

        <span className={`${reason ? "mt-auto pt-2" : "mt-2"} inline-flex items-center gap-1 text-sm font-semibold text-ink`}>
          ดูรายละเอียด
          <span className="transition-transform group-hover:translate-x-1" aria-hidden>
            →
          </span>
        </span>
      </div>
    </Link>
  );
}

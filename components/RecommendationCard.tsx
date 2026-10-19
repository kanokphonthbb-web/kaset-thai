import Link from "next/link";
import ProductImage from "@/components/ProductImage";
import { productCardName, type Recommendation } from "@/lib/productRelevance";

export const SHOPEE_CTA = "ดูสินค้าและราคาที่ Shopee";

// Same wording as the disclosure on /products/[slug].
export const AFFILIATE_DISCLOSURE =
  "ลิงก์ไปยัง Shopee เป็นลิงก์พันธมิตร (affiliate link) หากคุณสั่งซื้อผ่านลิงก์ เว็บไซต์อาจได้รับค่าคอมมิชชันโดยที่คุณไม่ต้องจ่ายเพิ่ม ราคาและรายละเอียดจริงอาจต่างกันในแต่ละร้าน กรุณาตรวจสอบก่อนสั่งซื้อ";

// Product recommendation card for articles and tools: photo, short name, what it
// is for, why it fits this page, what to check before buying, and the Shopee
// button. The product page link and the outbound link are separate anchors (no
// nesting). Prices, stock, ratings and reviews are never shown here.
export default function RecommendationCard({
  rec,
  position,
}: {
  rec: Pick<Recommendation, "product" | "type" | "typeLabel" | "reason" | "checkBeforeBuy">;
  position: number;
}) {
  const { product } = rec;
  const name = productCardName(product);
  const trackingId = product.shopeeId ?? product.id;
  return (
    <div
      data-rec-id={trackingId}
      data-rec-type={rec.type}
      data-rec-position={position}
      className="flex h-full flex-col rounded-2xl bg-paper p-2.5 shadow-sm ring-1 ring-ash/15"
    >
      <Link href={`/products/${product.slug}`} className="group block">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-mist">
          <ProductImage
            src={product.imageUrl}
            alt={name}
            fill
            loading="lazy"
            sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 240px"
            quality={55}
            className="object-contain"
          />
        </div>
        <h3 className="mt-2.5 line-clamp-2 min-h-[2.5rem] font-display text-sm font-bold leading-snug text-ink group-hover:underline">
          {name}
        </h3>
      </Link>
      {rec.typeLabel && <p className="mt-1 text-xs font-semibold text-lime-deep">{rec.typeLabel}</p>}
      {rec.reason && <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-stone">{rec.reason}</p>}
      {rec.checkBeforeBuy.length > 0 && (
        <div className="mt-2 text-xs text-ink/80">
          <p className="font-semibold">เช็กก่อนซื้อ</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {rec.checkBeforeBuy.slice(0, 2).map((item) => (
              <li key={item} className="line-clamp-2">
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-auto pt-3">
        <a
          href={product.affiliateLink}
          target="_blank"
          rel="sponsored nofollow noopener noreferrer"
          data-affiliate-link
          className="btn-primary w-full px-2 py-2 text-center text-xs sm:text-sm"
        >
          {SHOPEE_CTA}
        </a>
      </div>
    </div>
  );
}

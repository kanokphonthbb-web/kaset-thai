"use client";

import { useEffect } from "react";
import { track, TOOL_EVENTS } from "@/lib/analytics";

// Product detail page: reports clicks on outbound affiliate buttons marked with
// data-affiliate-product-id. The link itself (href, rel, target) is unchanged.
export default function AffiliateClickTracker() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest<HTMLElement>("[data-affiliate-product-id]");
      if (!link) return;
      track(TOOL_EVENTS.affiliate_product_click, {
        page_path: window.location.pathname,
        product_id: link.dataset.affiliateProductId,
        product_category: link.dataset.affiliateProductCategory,
        placement: link.dataset.affiliatePlacement ?? "product_page",
        recommendation_position: Number(link.dataset.affiliatePosition) || undefined,
      });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}

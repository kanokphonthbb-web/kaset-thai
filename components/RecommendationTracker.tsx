"use client";

import { useEffect, useRef } from "react";
import { track, TOOL_EVENTS } from "@/lib/analytics";

// Tracks the recommendation block it is rendered in (nearest [data-rec-section]
// or <section>): one impression event per
// card the first time the section scrolls into view, and a click event when a
// card is opened (recommended_product_click) or its Shopee button is clicked
// (affiliate_product_click). Reads only the data-rec-* attributes ProductCard sets — no
// user input or personal data.
export default function RecommendationTracker({
  placement,
  toolName,
}: {
  placement: string;
  toolName?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const section = ref.current?.closest<HTMLElement>("[data-rec-section], section");
    if (!section) return;

    const paramsFor = (card: HTMLElement) => ({
      page_path: window.location.pathname,
      product_id: card.dataset.recId,
      product_category: card.dataset.recType,
      placement,
      tool_name: toolName,
      recommendation_position: Number(card.dataset.recPosition) || undefined,
    });
    const cards = () => Array.from(section.querySelectorAll<HTMLElement>("[data-rec-id]"));

    let impressed = false;
    const fireImpressions = () => {
      if (impressed) return;
      impressed = true;
      const all = cards();
      track(TOOL_EVENTS.affiliate_impression, { count: all.length, category: placement });
      for (const card of all) track(TOOL_EVENTS.affiliate_product_impression, paramsFor(card));
    };

    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            fireImpressions();
            observer?.disconnect();
          }
        },
        { threshold: 0.25 },
      );
      observer.observe(section);
    } else {
      fireImpressions();
    }

    const onClick = (event: MouseEvent) => {
      const card = (event.target as Element | null)?.closest<HTMLElement>("[data-rec-id]");
      if (!card || !section.contains(card)) return;
      // Outbound Shopee button vs. opening the product page. Tracking runs
      // alongside the browser's own navigation; it never blocks or delays it.
      const outbound = (event.target as Element).closest("[data-affiliate-link]");
      track(
        outbound ? TOOL_EVENTS.affiliate_product_click : TOOL_EVENTS.recommended_product_click,
        paramsFor(card),
      );
    };
    section.addEventListener("click", onClick);

    return () => {
      observer?.disconnect();
      section.removeEventListener("click", onClick);
    };
  }, [placement, toolName]);

  return <span ref={ref} hidden />;
}

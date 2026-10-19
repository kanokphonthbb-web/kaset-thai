// ─────────────────────────────────────────────────────────────
// Analytics helper. When GA4 gtag.js is loaded (components/Analytics.tsx with
// NEXT_PUBLIC_GA_ID) events go through gtag('event', ...) so GA4 receives them;
// otherwise a plain object is pushed onto window.dataLayer for GTM.
// Safe no-op outside the browser or when nothing is configured.
// ─────────────────────────────────────────────────────────────

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export const TOOL_EVENTS = {
  tool_view: "tool_view",
  tool_start: "tool_start",
  tool_submit: "tool_submit",
  tool_result: "tool_result",
  tool_reset: "tool_reset",
  tool_print: "tool_print",
  tool_export: "tool_export",
  related_article_click: "related_article_click",
  related_tool_click: "related_tool_click",
  affiliate_impression: "affiliate_impression",
  affiliate_click: "affiliate_click",
  tool_result_view: "tool_result_view",
  affiliate_product_impression: "affiliate_product_impression",
  affiliate_product_click: "affiliate_product_click",
  recommended_product_click: "recommended_product_click",
} as const;

export type ToolEvent = (typeof TOOL_EVENTS)[keyof typeof TOOL_EVENTS];

// Allowed payload fields: tool slug/category, result group, product id,
// affiliate category, article slug — NEVER raw user input, personal data,
// or itemized financial figures.
export function track(
  event: string,
  params?: Record<string, string | number | boolean | undefined>,
): void {
  try {
    if (typeof window === "undefined") return;
    send(event, params);
    // Every tool already reports tool_result once per calculation; mirror it as
    // tool_result_view so result views are counted without touching each tool.
    if (event === TOOL_EVENTS.tool_result) {
      send(TOOL_EVENTS.tool_result_view, {
        tool_name: typeof params?.tool === "string" ? params.tool : undefined,
        page_path: window.location.pathname,
      });
    }
  } catch {
    // never throw from analytics
  }
}

const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

function send(event: string, params?: Record<string, string | number | boolean | undefined>): void {
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag === "function") {
    window.gtag("event", event, params ?? {});
  } else if (GA_ID) {
    // gtag.js not initialised yet (afterInteractive): queue the call the same
    // way the official gtag() stub does, so gtag.js replays it once loaded.
    queueGtag("event", event, params ?? {});
  } else {
    window.dataLayer.push({ event, ...params });
  }
}

function queueGtag(..._args: unknown[]): void {
  // gtag.js only replays Arguments objects, not plain arrays.
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer!.push(arguments);
}

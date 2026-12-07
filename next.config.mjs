import { ARTICLE_REDIRECTS } from "./lib/articleSeoRules.mjs";
import { PRODUCT_REDIRECTS } from "./lib/productCanonical.mjs";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    // Fewer widths = fewer billed image transformations. 1440px is kept so
    // common laptop/desktop viewports don't get the much larger 1920px hero.
    deviceSizes: [640, 750, 828, 1080, 1200, 1440, 1920],
    // Uploads always get a new file name (app/api/admin/upload), so an
    // optimized image never needs to change at the same URL: cache 31 days.
    minimumCacheTTL: 2678400,
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "images.pexels.com" },
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
      { protocol: "https", hostname: "*.img.susercontent.com" },
    ],
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.kasettakonthai.com" }],
        destination: "https://kasettakonthai.com/:path*",
        permanent: true,
      },
      ...Object.entries(ARTICLE_REDIRECTS).map(([sourceSlug, destinationSlug]) => ({
        source: `/articles/${sourceSlug}`,
        destination: `/articles/${destinationSlug}`,
        permanent: true,
      })),
      ...Object.entries(PRODUCT_REDIRECTS).map(([sourceSlug, destinationSlug]) => ({
        source: `/products/${sourceSlug}`,
        destination: `/products/${destinationSlug}`,
        permanent: true,
      })),
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;

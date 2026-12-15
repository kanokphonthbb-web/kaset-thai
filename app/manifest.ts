import type { MetadataRoute } from "next";

// Lets phones add the site to the home screen and open it without browser chrome.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "เกษตรกรไทย | คลังความรู้เกษตรครบวงจร",
    short_name: "เกษตรกรไทย",
    description:
      "คลังความรู้เกษตรครบวงจร สำหรับปลูกพืช เลี้ยงสัตว์ ประมง ต้นทุนกำไร ราคาสินค้าเกษตร และอากาศเพื่อการเกษตร",
    lang: "th-TH",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon.png", sizes: "192x192", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}

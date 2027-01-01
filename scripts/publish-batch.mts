// Publish a batch of written articles to Turso (same gate/compile logic as savePostAction).
// Usage: npx tsx scripts/publish-batch.mts <payload.json> [--queue P1|P2|P3]
// --queue keeps the row a draft for /api/cron/publish-queue (same gates, published later, 20 per day).
// payload.json = [{ slug, html, seoTitle, metaDescription, focusKeyword, excerpt?, coverImage?, faqs?:[{q,a}], articleType? }]
import { readFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { ensureHeadingIds, htmlToAnalysisBlocks, blocksPlainText } from "../lib/blocks";
import { validateArticle } from "../lib/articleValidator";
import { QUEUE_PHASE } from "../lib/publishQueue";

function loadEnv() {
  // prefer .env.vercel (pulled from Vercel), fall back to process.env
  try {
    const t = readFileSync(new URL("../.env.vercel", import.meta.url), "utf8");
    const e: Record<string, string> = {};
    for (const l of t.split("\n")) {
      const m = l.match(/^([A-Z_]+)=(.*)$/);
      if (m) e[m[1]] = m[2].replace(/^"|"$/g, "");
    }
    return e;
  } catch {
    return process.env as Record<string, string>;
  }
}

function isoTz(d = new Date()) {
  return d.toISOString().replace("Z", "+00:00");
}

// รูปปกตามหมวด — pool ต่อหมวด (Unsplash photo id, WebFetch-verified CDN id) ป้องกันรูปซ้ำ
// ทุก id ผ่านการตรวจสอบจริงจากหน้า Unsplash แล้วว่าตรงกับเนื้อหาหมวดนั้น
export const CAT_IMAGE_POOLS: Record<string, string[]> = {
  plants: [
    "1519082572439-7ed19908e47e", // นาข้าว มุมสูง
    "1505471768190-275e2ad7b3f9", // ปลูกข้าว
    "1727099079513-952d40de9d78", // โรงเรือนผัก
    "1615129825073-c47c67bdec5b", // ไร่ข้าวโพด
    "1507637379087-515718ca7c58", // ต้นข้าวโพด
    "1529313780224-1a12b68bed16", // ผักใบเขียว
    "1519897831810-a9a01aceccd1", // เก็บกะหล่ำปลี
    "1727120279660-5c28b8461609", // สวนแอปเปิล
    "1683110752705-f474b57bebc6", // ต้นส้ม
    "1735282260417-cb781d757604", // ชั้นเห็ด
    "1762889278403-1d1a57d9a587", // เพาะเห็ดนางฟ้า
    "1533792344354-ed5e8fc12494", // กระถางสมุนไพร
    "1679321750826-34c10afa2b7d", // กรีดยางพารา
    // Pexels — เพิ่ม pool เดือน 2026-07 (นาข้าว/แปลงผัก/ไร่ข้าวโพด/สวนผลไม้ — pool ใหญ่เพราะ backlog plants มากสุด)
    "https://images.pexels.com/photos/35559222/pexels-photo-35559222.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/24243611/pexels-photo-24243611.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/3850176/pexels-photo-3850176.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16592319/pexels-photo-16592319.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35559229/pexels-photo-35559229.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37933142/pexels-photo-37933142.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16592316/pexels-photo-16592316.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19371515/pexels-photo-19371515.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27742358/pexels-photo-27742358.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19031117/pexels-photo-19031117.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38279065/pexels-photo-38279065.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28102052/pexels-photo-28102052.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16872660/pexels-photo-16872660.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/3889959/pexels-photo-3889959.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11573790/pexels-photo-11573790.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27176779/pexels-photo-27176779.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28454278/pexels-photo-28454278.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34076809/pexels-photo-34076809.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7543139/pexels-photo-7543139.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34253719/pexels-photo-34253719.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12944752/pexels-photo-12944752.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16781275/pexels-photo-16781275.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28264138/pexels-photo-28264138.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/3066814/pexels-photo-3066814.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32530110/pexels-photo-32530110.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31095026/pexels-photo-31095026.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14704981/pexels-photo-14704981.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32530096/pexels-photo-32530096.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28903103/pexels-photo-28903103.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35573254/pexels-photo-35573254.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32530076/pexels-photo-32530076.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch5 top-up — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — ข้าวไรซ์เบอร์รี่/เมล็ดข้าว)
    "https://images.pexels.com/photos/28488757/pexels-photo-28488757.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38473601/pexels-photo-38473601.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เอา 20987903 ออก 2026-07-29 (poisoned pool — ID นี้ถูกใช้ซ้ำกับบทความ cost-profit-profit-802
    // (ปลูกมะม่วง, cross-category ผ่าน COST_PROFIT_TITLE_POOLS["มะม่วง"]) ทำให้ plants-care-riceberry-faq-118
    // เกิด duplicate cover แบบไม่มี warning เพราะ coverFor() เช็คซ้ำเฉพาะในหมวดเดียวกัน)
    // เพิ่ม pool 2026-07-29 (batch7 top-up — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — นาข้าว/ทุ่งข้าว)
    "https://images.pexels.com/photos/38399970/pexels-photo-38399970.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37320337/pexels-photo-37320337.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35245104/pexels-photo-35245104.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31737301/pexels-photo-31737301.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11053137/pexels-photo-11053137.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  animals: [
    // Pexels — เพิ่ม pool เดือน 2026-07 (ขยายก่อนล็อตเขียนถัดไป)
    "https://images.pexels.com/photos/37466235/pexels-photo-37466235.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15645658/pexels-photo-15645658.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15645665/pexels-photo-15645665.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เอา 4911710 ออก 2026-07-29 (poisoned pool — ID นี้ถูกใช้ซ้ำกับบทความ cost-profit-profit-822
    // (เลี้ยงไก่ไข่, cross-category ผ่าน COST_PROFIT_TITLE_POOLS["ไก่ไข่"]) ทำให้ animals-disease-broiler-answer-2400
    // เกิด duplicate cover แบบไม่มี warning เพราะ coverFor() เช็คซ้ำเฉพาะในหมวดเดียวกัน)
    "https://images.pexels.com/photos/24017332/pexels-photo-24017332.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/22699847/pexels-photo-22699847.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31548249/pexels-photo-31548249.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20729021/pexels-photo-20729021.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เอา 2252541 ออก 2026-07-29 (poisoned pool — ID นี้ถูกใช้ซ้ำกับบทความ cost-profit-cost-829
    // (ต้นทุนเลี้ยงหมูขุน, cross-category ผ่าน COST_PROFIT_TITLE_POOLS["หมูขุน"]) ทำให้ animals-disease-broiler-decision-2399
    // เกิด duplicate cover แบบไม่มี warning เพราะ coverFor() เช็คซ้ำเฉพาะในหมวดเดียวกัน)
    "https://images.pexels.com/photos/27167732/pexels-photo-27167732.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9768959/pexels-photo-9768959.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "1548550023-2bdb3c5beed7",
    "1538170989343-ce003278e1a3", // ฟาร์มไก่
    "1548781518-d5f5e6a5e281", // ลูกหมู
    "1636998980792-63f27ddea4e3", // วัวในโรงเรือน
    "1498191923457-88552caeccb3", // ฝูงวัวทุ่งหญ้า
    "1549488235-42996ae3b650", // ฝูงวัวทุ่งหญ้า2
    "1677851417571-fd39a3a8d1b9", // เป็ดทุ่งหญ้า
    "1640531783655-95eba670fb00", // เป็ดวิ่ง
    "1593750187970-84858a2aaf5e", // ฝูงแพะ
    "1622837699015-9a4cb8b7a94b", // ฝูงแพะหญ้าเขียว
    // Pexels — เพิ่ม pool เดือน 2026-07 (ไก่เนื้อ/ไก่ไข่ โรงเรือน)
    "https://images.pexels.com/photos/19972937/pexels-photo-19972937.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30248442/pexels-photo-30248442.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17765441/pexels-photo-17765441.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7790127/pexels-photo-7790127.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15645695/pexels-photo-15645695.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27083552/pexels-photo-27083552.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17064389/pexels-photo-17064389.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/26625882/pexels-photo-26625882.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35877071/pexels-photo-35877071.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15645680/pexels-photo-15645680.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4911711/pexels-photo-4911711.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4530409/pexels-photo-4530409.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover batch5: animals-disease-broiler-beginner-2392
    // ไปซ้ำกับ cost-profit-profit-822 — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้)
    "https://images.pexels.com/photos/38636427/pexels-photo-38636427.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4911738/pexels-photo-4911738.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9783726/pexels-photo-9783726.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch7 top-up — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — ไก่เนื้อ/สัตว์ปีกในฟาร์ม)
    "https://images.pexels.com/photos/12211043/pexels-photo-12211043.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14944651/pexels-photo-14944651.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16733511/pexels-photo-16733511.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7269131/pexels-photo-7269131.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38365059/pexels-photo-38365059.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  fishery: [
    // Pexels — เพิ่ม pool เดือน 2026-07 (ขยายก่อนล็อตเขียนถัดไป)
    "https://images.pexels.com/photos/9210283/pexels-photo-9210283.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14024728/pexels-photo-14024728.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32230041/pexels-photo-32230041.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6872322/pexels-photo-6872322.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6416342/pexels-photo-6416342.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/23692726/pexels-photo-23692726.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16521533/pexels-photo-16521533.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "1541441056316-443fff347c40",
    "1674962296996-b17a771d44b3", // กุ้ง
    "1717737853712-b6c0e9be4057", // บ่อน้ำ
    "1543285129-bfdac0db10b2", // ปลาคาร์พ
    "1625241481569-65ff5465b148", // ฝูงปลาคาร์พ
    // Pexels — เพิ่ม pool เดือน 2026-07 (บ่อปลา/บ่อกุ้ง เลี้ยงสัตว์น้ำ)
    "https://images.pexels.com/photos/33995746/pexels-photo-33995746.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12349154/pexels-photo-12349154.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31636077/pexels-photo-31636077.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29760309/pexels-photo-29760309.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8352786/pexels-photo-8352786.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7509417/pexels-photo-7509417.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5786581/pexels-photo-5786581.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7509424/pexels-photo-7509424.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11035625/pexels-photo-11035625.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14024725/pexels-photo-14024725.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15059730/pexels-photo-15059730.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5806533/pexels-photo-5806533.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30780717/pexels-photo-30780717.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: fishery-cost-tilapia-answer-4080 ไปซ้ำกับบทความอื่น
    // — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/37939313/pexels-photo-37939313.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11334473/pexels-photo-11334473.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/10436682/pexels-photo-10436682.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33017787/pexels-photo-33017787.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: fishery-how-to-raise-snakehead-mistakes-4087
    // ไปซ้ำกับบทความอื่น — pool เดิม 33 รูปอิ่มตัวหมดทั้งไซต์ — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/18042356/pexels-photo-18042356.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32859012/pexels-photo-32859012.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14021744/pexels-photo-14021744.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover batch5: fishery-pond-snakehead-beginner-4092,
    // fishery-pond-snakehead-compare-4095 ไปซ้ำกับ fishery-cost-snakehead/fishery-feed-snakehead —
    // Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้)
    "https://images.pexels.com/photos/32229959/pexels-photo-32229959.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15610910/pexels-photo-15610910.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch6 top-up — pool เดิม 37 รูปอิ่มตัวหมดทั้งไซต์ ทำให้ fishery-pond-snakehead-answer-4100
    // ไปซ้ำกับ fishery-cost-carp — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — บ่อปลา/ฟาร์มสัตว์น้ำ)
    "https://images.pexels.com/photos/5774415/pexels-photo-5774415.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5806537/pexels-photo-5806537.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6289291/pexels-photo-6289291.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6340904/pexels-photo-6340904.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9210281/pexels-photo-9210281.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17065418/pexels-photo-17065418.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch8 top-up — pool เดิมอิ่มตัวหมดในหมวดนี้ ทำให้ 4 บทความ fishery-cost-snakehead-*/
    // fishery-feed-snakehead-answer-4110 ไปซ้ำกับบทความอื่นข้ามหมวด (pool-exhausted warning) — Pexels-verified HTTP 200,
    // DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — บ่อปลา/ฟาร์มสัตว์น้ำ)
    "https://images.pexels.com/photos/12167096/pexels-photo-12167096.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34019080/pexels-photo-34019080.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/10615220/pexels-photo-10615220.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28676939/pexels-photo-28676939.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32243190/pexels-photo-32243190.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12387388/pexels-photo-12387388.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "mixed-farming": [
    // Pexels — เพิ่ม pool เดือน 2026-07 (ขยายก่อนล็อตเขียนถัดไป)
    "https://images.pexels.com/photos/30255157/pexels-photo-30255157.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7765190/pexels-photo-7765190.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/1567791/pexels-photo-1567791.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14407239/pexels-photo-14407239.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4350649/pexels-photo-4350649.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/3266776/pexels-photo-3266776.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28144221/pexels-photo-28144221.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12387507/pexels-photo-12387507.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8244158/pexels-photo-8244158.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20111927/pexels-photo-20111927.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28506418/pexels-photo-28506418.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34438780/pexels-photo-34438780.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9954075/pexels-photo-9954075.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37527058/pexels-photo-37527058.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16360837/pexels-photo-16360837.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "1677741447046-2021fb219d3e",
    "1535379453347-1ffd615e2e08", // รถบรรทุกไร่
    "1533062618053-d51e617307ec", // รถแทรกเตอร์เขียว
    "1468253926858-331ac6e1e97f", // รถแทรกเตอร์แดง
    // Pexels — เพิ่ม pool เดือน 2026-07 (แปลงเกษตรผสมผสาน/สวนหลังบ้าน)
    "https://images.pexels.com/photos/15422584/pexels-photo-15422584.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8148241/pexels-photo-8148241.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4894614/pexels-photo-4894614.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37553150/pexels-photo-37553150.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34150447/pexels-photo-34150447.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/730923/pexels-photo-730923.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27176761/pexels-photo-27176761.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27176781/pexels-photo-27176781.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32047262/pexels-photo-32047262.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7457011/pexels-photo-7457011.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8105623/pexels-photo-8105623.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27742375/pexels-photo-27742375.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7299965/pexels-photo-7299965.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // Pexels — เพิ่ม pool 2026-07-29 (แก้ duplicate cover: pool เดิมหมดแล้ว ทำให้ mixed-farming-integrated-farm-mistakes-4917,
    // -faq-4918, -decision-4919, -answer-4920 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/21764384/pexels-photo-21764384.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/175414/pexels-photo-175414.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4947363/pexels-photo-4947363.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38514736/pexels-photo-38514736.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37590052/pexels-photo-37590052.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18710221/pexels-photo-18710221.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5174197/pexels-photo-5174197.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: pool เดิมหมดแล้ว ทำให้ mixed-farming-integrated-farm-1-answer-4930,
    // -2-compare-4935 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/11113955/pexels-photo-11113955.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31138614/pexels-photo-31138614.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36106131/pexels-photo-36106131.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: mixed-farming-integrated-farm-2-answer-4940,
    // -2-decision-4939 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/36249642/pexels-photo-36249642.png?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16663953/pexels-photo-16663953.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12460093/pexels-photo-12460093.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30775983/pexels-photo-30775983.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover batch5: 5 บทความ mixed-farming-integrated-farm-3/5-*
    // ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้)
    "https://images.pexels.com/photos/37765149/pexels-photo-37765149.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7457219/pexels-photo-7457219.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch6 top-up — pool เดิม 48 รูปอิ่มตัวหมดทั้งไซต์ ทำให้ 3 บทความ
    // mixed-farming-integrated-farm-5-faq/answer/decision-495x ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200,
    // DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — แปลงเกษตรผสมผสาน)
    "https://images.pexels.com/photos/33004848/pexels-photo-33004848.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27033658/pexels-photo-27033658.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20258695/pexels-photo-20258695.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5126445/pexels-photo-5126445.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4894634/pexels-photo-4894634.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27176062/pexels-photo-27176062.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch8 top-up — pool เดิมอิ่มตัวหมดในหมวดนี้ ทำให้ 4 บทความ mixed-farming-integrated-farm-*
    // ไปซ้ำกับบทความอื่นข้ามหมวด (pool-exhausted warning) — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — ฟาร์มเกษตรผสมผสาน)
    "https://images.pexels.com/photos/30393472/pexels-photo-30393472.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37114142/pexels-photo-37114142.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20361934/pexels-photo-20361934.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38220073/pexels-photo-38220073.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35782541/pexels-photo-35782541.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36840397/pexels-photo-36840397.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // wave20 sourced 2026-09-20, visually verified
    "https://images.pexels.com/photos/12387520/pexels-photo-12387520.jpeg?auto=compress&cs=tinysrgb&w=1400", // ภาพมุมสูงทุ่งนาข้าวสีทองสลับแปลงเขียว มีบ้านหลังคาแดง โรงเรือน บ่อน้ำ และดงมะพร้าวรวมอยู่ในผืนเดียวกัน
    "https://images.pexels.com/photos/19371512/pexels-photo-19371512.jpeg?auto=compress&cs=tinysrgb&w=1400", // มุมสูงเหนือแปลงนาข้าวเขียวขนาดเล็กหลายแปลงคั่นด้วยคันนาคดเคี้ยว มีกระท่อมปลายนาหลังเล็ก
    "https://images.pexels.com/photos/31141178/pexels-photo-31141178.jpeg?auto=compress&cs=tinysrgb&w=1400", // แปลงข้าวโพดปลูกแซมพืชใบกว้างบนดินแดงเชิงเขา มีบ้านไม้หลังคากระเบื้องและป่าเป็นฉากหลัง
    "https://images.pexels.com/photos/7013409/pexels-photo-7013409.jpeg?auto=compress&cs=tinysrgb&w=1400", // มุมสูงพื้นที่เกษตรผสมผสานเขตร้อน มีบ่อเลี้ยงปลาเป็นแถบยาว แปลงผัก ดงกล้วยมะพร้าว และบ้านเรือนแทรกอยู่
    "https://images.pexels.com/photos/38815309/pexels-photo-38815309.jpeg?auto=compress&cs=tinysrgb&w=1400", // มุมสูงฟาร์มผสมผสาน มีบ้าน โรงเรือน กังหันลม แปลงผักยกร่องคลุมพลาสติกหลายแปลง และทุ่งหญ้าเลี้ยงสัตว์
    "https://images.pexels.com/photos/4773624/pexels-photo-4773624.jpeg?auto=compress&cs=tinysrgb&w=1400", // บ้านไร่หลังเล็กริมทุ่งหญ้าในแสงเย็น มีม้าและวัวเล็มหญ้าอยู่รอบบ้าน
  ],
  diseases: [
    "1692481060581-98c224124f12",
    "1620055494738-248ba57ed714", // ใบไม้เหลือง
    "1604481986614-e48521951d81", // ใบไม้จุดน้ำตาล
    "1758614307700-1e8ed56dd032", // ใบไม้ตุ่มเหลือง
    "1774427477281-9d4faf8d19d1", // ใบไม้เป็นรู
    "1641118593381-ded30a11d4e1", // แปลงพืชเหี่ยวแล้ง
    "1725318868270-75c8bb45c083", // ต้นข้าวโพดตายแล้ง
    "1633945375508-035305e4275d", // ต้นข้าวโพดเหี่ยวใกล้
    "1758158476251-b1754057722e", // ข้าวโพดแห้งเก็บเกี่ยว
    "1607804384775-9a14cf1f12e5", // ทุ่งข้าวสาลีแห้ง
    // Pexels — เพิ่ม pool เดือน 2026-07 (โรคพืช/แมลงศัตรูพืช/โรคสัตว์/โรคสัตว์น้ำ wave2)
    "https://images.pexels.com/photos/34234358/pexels-photo-34234358.jpeg?auto=compress&cs=tinysrgb&w=1400", // ใบเน่าเป็นเชื้อรา
    "https://images.pexels.com/photos/20223372/pexels-photo-20223372.jpeg?auto=compress&cs=tinysrgb&w=1400", // ใบติดเชื้อรา
    "https://images.pexels.com/photos/33995964/pexels-photo-33995964.jpeg?auto=compress&cs=tinysrgb&w=1400", // ใบถูกแมลงกัดเป็นรู (หนอนชอนใบ)
    "https://images.pexels.com/photos/11588748/pexels-photo-11588748.jpeg?auto=compress&cs=tinysrgb&w=1400", // เพลี้ยสีส้มเกาะใบ
    "https://images.pexels.com/photos/16902610/pexels-photo-16902610.jpeg?auto=compress&cs=tinysrgb&w=1400", // เพลี้ยแดงเกาะใบ
    "https://images.pexels.com/photos/20826372/pexels-photo-20826372.jpeg?auto=compress&cs=tinysrgb&w=1400", // เพลี้ยเกาะลำต้น
    "https://images.pexels.com/photos/17333448/pexels-photo-17333448.jpeg?auto=compress&cs=tinysrgb&w=1400", // กลุ่มเพลี้ยแป้งสีเหลือง
    "https://images.pexels.com/photos/3007693/pexels-photo-3007693.jpeg?auto=compress&cs=tinysrgb&w=1400", // มดกับเพลี้ยบนใบ
    "https://images.pexels.com/photos/12246335/pexels-photo-12246335.jpeg?auto=compress&cs=tinysrgb&w=1400", // ไก่รวมฝูงในฟาร์ม
    "https://images.pexels.com/photos/34406262/pexels-photo-34406262.jpeg?auto=compress&cs=tinysrgb&w=1400", // ไก่ในกรงตลาด (แยกกักโรค)
    "https://images.pexels.com/photos/6339152/pexels-photo-6339152.jpeg?auto=compress&cs=tinysrgb&w=1400", // วัวโคนม/โคเนื้อระยะใกล้
    "https://images.pexels.com/photos/11357088/pexels-photo-11357088.jpeg?auto=compress&cs=tinysrgb&w=1400", // วัวกินอาหารในฟาร์ม
    "https://images.pexels.com/photos/7509423/pexels-photo-7509423.jpeg?auto=compress&cs=tinysrgb&w=1400", // คนงานดูแลบ่อปลา
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: 7 รูปเดิมในพูลนี้ซ้ำกับพูลอื่น (animals/fattening-pig/layer-chicken)
    // ทำให้ diseases-downy-mildew-682-compare-6825 ไปซ้ำกับบทความ animals — ลบรูปซ้ำออกแล้วเติมรูปใหม่ Pexels-verified HTTP 200,
    // ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์และไม่ซ้ำกับรูปอื่นในไฟล์นี้)
    "https://images.pexels.com/photos/10528837/pexels-photo-10528837.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37589417/pexels-photo-37589417.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28939999/pexels-photo-28939999.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35171717/pexels-photo-35171717.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20336746/pexels-photo-20336746.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28738435/pexels-photo-28738435.jpeg?auto=compress&cs=tinysrgb&w=1400", // บ่อปลากระชังมุมสูง
    "https://images.pexels.com/photos/36519888/pexels-photo-36519888.jpeg?auto=compress&cs=tinysrgb&w=1400", // กบในบ่อน้ำ
    "https://images.pexels.com/photos/35540381/pexels-photo-35540381.jpeg?auto=compress&cs=tinysrgb&w=1400", // กบบนหินริมบ่อ
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover batch5: diseases-thrips-684-mistakes-6847, -calendar-6846
    // ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — แมลง/เพลี้ยบนใบพืช)
    "https://images.pexels.com/photos/34551232/pexels-photo-34551232.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35604827/pexels-photo-35604827.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36409233/pexels-photo-36409233.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch7 top-up — pool เดิมอิ่มตัวหมดในหมวดนี้ ทำให้ 5 บทความ
    // diseases-whitefly-686-*/mealybug-685-* ไปซ้ำกับบทความอื่นในหมวดเดียวกัน (pool-exhausted warning) —
    // Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — แมลงศัตรูพืชระยะใกล้)
    "https://images.pexels.com/photos/15220329/pexels-photo-15220329.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13336179/pexels-photo-13336179.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/25961589/pexels-photo-25961589.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34784054/pexels-photo-34784054.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12888279/pexels-photo-12888279.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/762948/pexels-photo-762948.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "cost-profit": [
    "1626266061368-46a8f578ddd6", // เครื่องคิดเลขโต๊ะทำงาน
    "1648201637025-1c77b9be3013", // เครื่องคิดเลข+ปากกา
    "1642043175009-5997b3a078d8", // เครื่องคิดเลขบนเอกสาร
    "1611125832047-1d7ad1e8e48f", // เครื่องคิดเลข+ปากกาดำ
    "1544761634-dc512f2238a3", // ปากกา+เครื่องคิดเลข
    "1710625040193-79a7728d7677", // สมุดบันทึกรายรับรายจ่าย
    "1673874855449-e8620ddfa867", // เอกสารการเงินกองซ้อน
    // เอา 1649209979970-f01d950cc5ed ออก 2026-07-29 (dead weight — ID นี้ถูกใช้ซ้ำกับบทความ
    // agri-news-law-standards-gap-certification-guide ไปแล้ว ทำให้ cost-profit-cost-decision-7889 เกิด duplicate cover)
    "1546198632-9ef6368bef12", // เอกสารบัญชีตัวเลข
    "1633158829875-e5316a358c6f", // กระปุกออมเหรียญ
    "1578091436046-ecd3f4fe6992", // กระปุกออมเงินเพื่อบ้าน
    "1711344397160-b23d5deaa012",
    "1709880945165-d2208c6ad2ec",
    "1668930185267-1f3c19851b5b",
    "1625225233840-695456021cde",
    "1587145820266-a5951ee6f620",
    "1631511258193-252ab3da6b8b",
    "1648201188793-418f2b9b4b32",
    "1683884361203-69b7f969e9ff",
    "1709534486708-fb8f94150d0a",
    "1653361860636-36f2fb89eab9",
    "1707157284454-553ef0a4ed0d",
    "1628935687655-8530bb7211bc",
    "1707779491435-000c45820db2",
    "1541140911322-98afe66ea6da",
    "1656049471456-cc1d221639d6",
    "1591297331465-be14a181be87",
    "1574884280706-7342ca3d4231",
    "1656049471469-c99e5d2eadd7",
    "1725452119234-187f396623e7",
    "1565514417878-a66a6b0f2c7f",
    "1707299650066-2ad3ac43dc83",
    "1693045181254-08462917f681",
    "1632406895682-4d38b3ac4c7a",
    "1527859117301-9c98fd2a1d1f",
    "1762831063004-bbd3ea38ba3a",
    "1526463167347-75e844ce1ea5",
    "1723889604400-c58f89d9a89d",
    "1658251345087-df33c2fdb2d4",
    "1658251372083-b43eedc5ec90",
    "1708945503671-e6a5d0c4c6b1",
    "1639727712187-c343b440275c",
    "1585915714214-f527f262dd6a",
    "1571429681462-d7b1d8c14758",
    "1632500068545-9c48bc84287a",
    "1663398073649-245bac266d9f",
    "1553490950-4ad206ef9570",
    "1764770704852-4d595f07a6ec",
    "1714041484970-a1c03c4359e9",
    "1696698184542-78a89ba247a2",
    "1669642550102-4715072f1c84",
    // Pexels — เพิ่ม pool เดือน 2026-07 (ปฏิทินงบประมาณ/เอกสารบัญชี/เครื่องคิดเลข) กัน pool หมด เพราะ cost-profit เผยแพร่ไปมากแล้ว
    "https://images.pexels.com/photos/4386341/pexels-photo-4386341.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เอา 6962993 ออก 2026-07-29 (poisoned pool — ID นี้ถูกใช้ซ้ำกับบทความ agri-tech-tools-farm-google-sheets-964
    // (รูปนี้เป็น rightful owner ของ KEYWORD_IMAGE_POOLS["farm-google-sheets"], cross-category) ทำให้
    // cost-profit-cost-mistakes-7927 เกิด duplicate cover แบบไม่มี warning เพราะ coverFor() เช็คซ้ำเฉพาะในหมวดเดียวกัน)
    "https://images.pexels.com/photos/6694543/pexels-photo-6694543.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/209224/pexels-photo-209224.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/259065/pexels-photo-259065.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6694563/pexels-photo-6694563.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6956131/pexels-photo-6956131.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5466798/pexels-photo-5466798.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38473092/pexels-photo-38473092.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7054413/pexels-photo-7054413.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5900228/pexels-photo-5900228.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5466800/pexels-photo-5466800.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7054399/pexels-photo-7054399.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16600134/pexels-photo-16600134.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33175651/pexels-photo-33175651.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7821914/pexels-photo-7821914.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: cost-profit-cost-decision-7889 ไปซ้ำกับบทความอื่น
    // (Unsplash 1649209979970 ที่อยู่ใน pool นี้ถูกใช้ซ้ำกับบทความ agri-news-law-standards ไปแล้ว) —
    // Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/5184951/pexels-photo-5184951.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8250947/pexels-photo-8250947.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch7 top-up — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — ไร่ข้าวโพด/เอกสารบัญชี)
    "https://images.pexels.com/photos/33786601/pexels-photo-33786601.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15203352/pexels-photo-15203352.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9672835/pexels-photo-9672835.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/1366083/pexels-photo-1366083.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13168947/pexels-photo-13168947.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  market: [
    // Pexels — เพิ่ม pool เดือน 2026-07 (ขยายก่อนล็อตเขียนถัดไป)
    "https://images.pexels.com/photos/23614249/pexels-photo-23614249.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5709282/pexels-photo-5709282.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28654108/pexels-photo-28654108.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/1265627/pexels-photo-1265627.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27087093/pexels-photo-27087093.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38384704/pexels-photo-38384704.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15484964/pexels-photo-15484964.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30893338/pexels-photo-30893338.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/10697692/pexels-photo-10697692.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18380292/pexels-photo-18380292.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33554284/pexels-photo-33554284.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35244807/pexels-photo-35244807.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30712705/pexels-photo-30712705.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36791058/pexels-photo-36791058.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20267214/pexels-photo-20267214.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12062202/pexels-photo-12062202.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "1579113800032-c38bd7635818",
    "1485637701894-09ad422f6de6", // มะเขือเทศตลาด
    "1550989460-0adf9ea622e2", // แผงผัก
    "1604200657090-ae45994b2451", // แผงผลไม้ริมถนน
    "1488459716781-31db52582fe9", // ผลไม้หลากสี
    "1627989147125-a004d05946d3", // ตะกร้าผักผลไม้
    "1624668430039-0175a0fbf006", // มะเขือเทศในลัง
    "1609842947419-ba4f04d5d60f", // แครอทแตงกวาในตะกร้า
    "1631021967261-c57ee4dfa9bb", // มะเขือเทศตะกร้าไม้สาน
    "1635774855717-0aec182f92cc", // ผักรวมในตะกร้า
    "1690934167884-08c184b6c606", // ตะกร้าสานผลไม้ผัก
    "1720798706592-c516eceaade1", // ตะกร้าใหญ่ผักหลากชนิด
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: market-banana-processing-863-faq-8638,
    // -863-mistakes-8637 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/17309031/pexels-photo-17309031.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27592995/pexels-photo-27592995.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4946998/pexels-photo-4946998.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27173521/pexels-photo-27173521.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover batch5: 5 บทความ market-mango-processing-864-*
    // ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — ผลไม้แปรรูป/บรรจุภัณฑ์)
    "https://images.pexels.com/photos/10111853/pexels-photo-10111853.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13325953/pexels-photo-13325953.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6086004/pexels-photo-6086004.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch6 top-up — pool เดิม 41 รูปอิ่มตัวหมดทั้งไซต์ ทำให้ market-chili-processing-865-compare/cost
    // ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้)
    "https://images.pexels.com/photos/38675684/pexels-photo-38675684.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38293666/pexels-photo-38293666.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31558800/pexels-photo-31558800.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32130697/pexels-photo-32130697.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33224237/pexels-photo-33224237.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17161099/pexels-photo-17161099.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // wave20 sourced 2026-09-20, visually verified
    "https://images.pexels.com/photos/12298301/pexels-photo-12298301.jpeg?auto=compress&cs=tinysrgb&w=1400", // พ่อค้านั่งขายผักสดริมทางเท้า มีถุงแตงกวา ถั่วฝักยาว มะเขือ และผักชีวางเรียงขาย
    "https://images.pexels.com/photos/12823120/pexels-photo-12823120.jpeg?auto=compress&cs=tinysrgb&w=1400", // พ่อค้าคนกลางกับผู้ซื้อกำลังตรวจผักใบเขียวในกระสอบและลังพลาสติกที่จุดรับซื้อผลผลิต
    "https://images.pexels.com/photos/13688384/pexels-photo-13688384.jpeg?auto=compress&cs=tinysrgb&w=1400", // แผงผักในตลาดสดเมืองไทย แม่ค้าอยู่หลังตาชั่งจาน ผักสดวางเต็มลังทั้งแผง
    "https://images.pexels.com/photos/15872919/pexels-photo-15872919.jpeg?auto=compress&cs=tinysrgb&w=1400", // ชาวบ้านนั่งขายผักริมถนน กางผ้าวางกะหล่ำ ดอกกะหล่ำ และผักกาด พร้อมตาชั่งข้างตัว
    "https://images.pexels.com/photos/17160597/pexels-photo-17160597.jpeg?auto=compress&cs=tinysrgb&w=1400", // พ่อค้าแผงผักใต้ผ้าใบ มีมะเขือเทศ กระเจี๊ยบเขียว มะระ และเครื่องชั่งดิจิทัลบนแผง
    "https://images.pexels.com/photos/29414851/pexels-photo-29414851.jpeg?auto=compress&cs=tinysrgb&w=1400", // ตรอกตลาดเช้า ชาวบ้านนั่งขายผักบนพื้นสองฝั่งทาง อีกฝั่งเป็นแผงผักผลไม้บนรถเข็น
    "https://images.pexels.com/photos/32856480/pexels-photo-32856480.jpeg?auto=compress&cs=tinysrgb&w=1400", // แม่ค้านั่งยองชั่งผักด้วยตาชั่งสปริงริมทางเท้า ผักบุ้ง ผักกาด และแครอทใส่ถุงวางขายเรียงแถว
    "https://images.pexels.com/photos/35699382/pexels-photo-35699382.jpeg?auto=compress&cs=tinysrgb&w=1400", // แผงผักริมถนนยามเช้า ผักสดกองใหญ่ กล้วยแขวน และกะละมังแดงใส่ผัก มีลูกค้ายืนเลือกซื้อ
    "https://images.pexels.com/photos/37321079/pexels-photo-37321079.jpeg?auto=compress&cs=tinysrgb&w=1400", // ผลผลิตในกระด้งสานที่แผงตลาด มะเขือเทศ ถั่วฝัก พริกหยวก และต้นหอมมัดเป็นกำ
    "https://images.pexels.com/photos/37636576/pexels-photo-37636576.jpeg?auto=compress&cs=tinysrgb&w=1400", // ผู้ซื้อเดินเลือกมะเขือเทศและผักที่วางขายในลังโฟมริมถนนย่านตลาดยามเช้า
    "https://images.pexels.com/photos/39206252/pexels-photo-39206252.jpeg?auto=compress&cs=tinysrgb&w=1400", // มะเขือม่วง มะเขือเปราะ และกระเจี๊ยบเขียวใส่ถุงวางขายบนแผงผักในตลาดสด
    "https://images.pexels.com/photos/39552280/pexels-photo-39552280.jpeg?auto=compress&cs=tinysrgb&w=1400", // แม่ค้าคัดพริกสดในกระด้งสานใบใหญ่ที่โรงคัดผลผลิตหลังตลาด มีหอมแดงอยู่ในกระด้งข้างกัน
    "https://images.pexels.com/photos/4281601/pexels-photo-4281601.jpeg?auto=compress&cs=tinysrgb&w=1400", // แม่ค้าแผงผักในตลาดสดนั่งหลังตาชั่งแบบตุ้มถ่วง มีแครอท ผักชี และถั่วฝักยาววางขาย
    "https://images.pexels.com/photos/5807481/pexels-photo-5807481.jpeg?auto=compress&cs=tinysrgb&w=1400", // พ่อค้าจัดหอมแดงและถั่วบนแผงผักในตลาด รายล้อมด้วยกะหล่ำ กระเทียม และฟักเขียว
  ],
  "soil-water-fertilizer": [
    "1611843467160-25afb8df1074",
    "1618212624319-3cd9681707e2", // ต้นกล้าในดิน
    "1642952273588-ed6fa28870ac", // กำมือดิน
    "1692369584496-3216a88f94c1", // สปริงเกลอร์
    "1738598665698-7fd7af4b5e0c", // ระบบน้ำไร่ข้าวโพด
    "1710223221719-6251cb1b5c5b", // เม็ดปุ๋ย
    "1587733761376-3f26fc81d17f", // ใบไม้แห้งทำปุ๋ยหมัก
    "1621459565706-3b7612533b15", // ต้นไม้เขียวในดินอุดม
    "1693414853994-1080baaacb4d", // มือหยิบดิน
    "1708437237775-6c89e28913d4", // เศษไม้สับทำปุ๋ย
    "1523349312806-f5dde0a01c32", // ต้นไม้ใบเขียวดินดำ
    // Pexels — เพิ่ม pool เดือน 2026-07 (ดิน/ปุ๋ย/น้ำ/ชลประทาน)
    "https://images.pexels.com/photos/11996945/pexels-photo-11996945.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/21967623/pexels-photo-21967623.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/24260575/pexels-photo-24260575.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18328388/pexels-photo-18328388.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7299923/pexels-photo-7299923.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5503338/pexels-photo-5503338.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28214180/pexels-photo-28214180.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7728868/pexels-photo-7728868.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7299926/pexels-photo-7299926.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31110992/pexels-photo-31110992.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17765487/pexels-photo-17765487.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11678428/pexels-photo-11678428.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182300/pexels-photo-34182300.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29067120/pexels-photo-29067120.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2684805/pexels-photo-2684805.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34344768/pexels-photo-34344768.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20960018/pexels-photo-20960018.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: soil-water-fertilizer-compost-584-compare-5845,
    // -cost-5844 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/11678439/pexels-photo-11678439.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4207905/pexels-photo-4207905.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20286981/pexels-photo-20286981.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31699602/pexels-photo-31699602.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover batch5: soil-water-fertilizer-bio-fermented-liquid-585-compare-5855,
    // -cost-5854 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — ปุ๋ยหมัก/น้ำหมักชีวภาพ)
    "https://images.pexels.com/photos/33995853/pexels-photo-33995853.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4751990/pexels-photo-4751990.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7768447/pexels-photo-7768447.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch6 top-up — pool เดิม 42 รูปอิ่มตัวหมดทั้งไซต์ ทำให้
    // soil-water-fertilizer-bio-fermented-liquid-585-decision-5859 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200,
    // DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้)
    "https://images.pexels.com/photos/36571568/pexels-photo-36571568.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35090073/pexels-photo-35090073.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4207907/pexels-photo-4207907.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11676985/pexels-photo-11676985.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38709232/pexels-photo-38709232.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9229422/pexels-photo-9229422.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch8 top-up — pool เดิมอิ่มตัวหมดในหมวดนี้ ทำให้ soil-water-fertilizer-manure-types-586-*
    // ไปซ้ำกับบทความอื่นข้ามหมวด (pool-exhausted warning) — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — ปุ๋ยคอก/มูลสัตว์/รถแทรกเตอร์หว่านปุ๋ย)
    "https://images.pexels.com/photos/11996941/pexels-photo-11996941.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20238488/pexels-photo-20238488.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18185333/pexels-photo-18185333.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6290217/pexels-photo-6290217.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31374933/pexels-photo-31374933.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14242187/pexels-photo-14242187.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // wave20 sourced 2026-09-20, visually verified
    "https://images.pexels.com/photos/10624282/pexels-photo-10624282.jpeg?auto=compress&cs=tinysrgb&w=1400", // ผืนดินแปลงนาเปียกชื้นมีน้ำขังเป็นหย่อม ๆ สะท้อนแสงยามเย็น
    "https://images.pexels.com/photos/10954153/pexels-photo-10954153.jpeg?auto=compress&cs=tinysrgb&w=1400", // ดินสีเข้มแตกระแหงระหว่างแปลงผักใบเขียวมองจากด้านบน
    "https://images.pexels.com/photos/11126106/pexels-photo-11126106.jpeg?auto=compress&cs=tinysrgb&w=1400", // ผิวดินแห้งสีน้ำตาลมีหญ้าแห้งปกคลุม สภาพดินขาดน้ำ
    "https://images.pexels.com/photos/12103291/pexels-photo-12103291.jpeg?auto=compress&cs=tinysrgb&w=1400", // เม็ดดินร่วนก้อนเล็กก้อนใหญ่หลังไถเตรียมแปลง
    "https://images.pexels.com/photos/12338170/pexels-photo-12338170.jpeg?auto=compress&cs=tinysrgb&w=1400", // นาข้าวขั้นบันไดที่มีน้ำขังเต็มแปลง ต้นกล้าเรียงเป็นแถว
    "https://images.pexels.com/photos/13511742/pexels-photo-13511742.jpeg?auto=compress&cs=tinysrgb&w=1400", // กองใบไม้แห้งและฟางสุมไว้มุมกำแพง วัสดุสำหรับทำปุ๋ยหมัก
    "https://images.pexels.com/photos/18699404/pexels-photo-18699404.jpeg?auto=compress&cs=tinysrgb&w=1400", // สปริงเกลอร์หลายหัวพ่นน้ำรดแปลงพืชไร่เชิงเขา
    "https://images.pexels.com/photos/20280076/pexels-photo-20280076.jpeg?auto=compress&cs=tinysrgb&w=1400", // รถแทรกเตอร์ติดบูมพ่นสารบำรุงเหนือแปลงผักที่ยกร่องดิน
    "https://images.pexels.com/photos/27282429/pexels-photo-27282429.jpeg?auto=compress&cs=tinysrgb&w=1400", // กองเปลือกมะพร้าวแห้งสำหรับทำขุยมะพร้าวปรับปรุงดิน
    "https://images.pexels.com/photos/27695817/pexels-photo-27695817.jpeg?auto=compress&cs=tinysrgb&w=1400", // หน้าตัดดินเหนียวสีน้ำตาลที่ถูกน้ำกัดเซาะเป็นร่อง
    "https://images.pexels.com/photos/28214197/pexels-photo-28214197.jpeg?auto=compress&cs=tinysrgb&w=1400", // แปลงหอมยกร่องดินเป็นแถวยาวในพื้นที่เกษตรเขตร้อน
    "https://images.pexels.com/photos/30218920/pexels-photo-30218920.jpeg?auto=compress&cs=tinysrgb&w=1400", // ภาพระยะใกล้ของดินร่วนปนทรายเปียกน้ำ เห็นเม็ดดินและเศษหิน
    "https://images.pexels.com/photos/31190668/pexels-photo-31190668.jpeg?auto=compress&cs=tinysrgb&w=1400", // กองปุ๋ยคอกผสมฟางกลางแปลงนา มีไอความร้อนลอยขึ้น
    "https://images.pexels.com/photos/32487573/pexels-photo-32487573.jpeg?auto=compress&cs=tinysrgb&w=1400", // รถแทรกเตอร์ลากเครื่องหว่านปุ๋ยเม็ดกระจายลงแปลงหญ้า
    "https://images.pexels.com/photos/32938348/pexels-photo-32938348.jpeg?auto=compress&cs=tinysrgb&w=1400", // เกษตรกรหว่านปุ๋ยเม็ดด้วยมือจากกะละมังในแปลงพืชเขียว
    "https://images.pexels.com/photos/34031021/pexels-photo-34031021.jpeg?auto=compress&cs=tinysrgb&w=1400", // ภาพมุมสูงของแปลงเพาะปลูกวงกลมที่ใช้ระบบน้ำแบบหมุนรอบจุดกลาง
    "https://images.pexels.com/photos/35366701/pexels-photo-35366701.jpeg?auto=compress&cs=tinysrgb&w=1400", // ภาพเงาเกษตรกรหว่านปุ๋ยในแปลงต้นกล้าเขียวยามแสงเย็น
    "https://images.pexels.com/photos/35763359/pexels-photo-35763359.jpeg?auto=compress&cs=tinysrgb&w=1400", // เกษตรกรสะพายถังพ่นฉีดพ่นปุ๋ยน้ำในนาข้าวเขียวชอุ่ม
  ],
  "agri-tech-tools": [
    // Pexels — เพิ่ม pool เดือน 2026-07 (ขยายก่อนล็อตเขียนถัดไป)
    "https://images.pexels.com/photos/34182313/pexels-photo-34182313.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182409/pexels-photo-34182409.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182383/pexels-photo-34182383.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182341/pexels-photo-34182341.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37288742/pexels-photo-37288742.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37288741/pexels-photo-37288741.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16905006/pexels-photo-16905006.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32079709/pexels-photo-32079709.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18471551/pexels-photo-18471551.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18471565/pexels-photo-18471565.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28129605/pexels-photo-28129605.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6510867/pexels-photo-6510867.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15784822/pexels-photo-15784822.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "1500382017468-9049fed747ef",
    "1713952160156-bb59cac789a9", // โดรนบินเหนือไร่
    "1634143174678-ecd0c3c2375b", // แทรกเตอร์ขับในไร่
    "1521405924368-64c5b84bec60", // โดรนระยะใกล้
    // Pexels — เพิ่ม pool เดือน 2026-07 (โดรน/โรงเรือน/ระบบน้ำอัตโนมัติ)
    "https://images.pexels.com/photos/34182412/pexels-photo-34182412.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37288723/pexels-photo-37288723.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/1064608/pexels-photo-1064608.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182315/pexels-photo-34182315.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6792187/pexels-photo-6792187.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/3912469/pexels-photo-3912469.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182311/pexels-photo-34182311.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36917505/pexels-photo-36917505.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19581775/pexels-photo-19581775.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28240873/pexels-photo-28240873.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36834230/pexels-photo-36834230.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4975400/pexels-photo-4975400.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17797257/pexels-photo-17797257.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33881124/pexels-photo-33881124.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/21675714/pexels-photo-21675714.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: agri-tech-tools-soil-moisture-sensor-943-mistakes-9437
    // ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/34182314/pexels-photo-34182314.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9146392/pexels-photo-9146392.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182340/pexels-photo-34182340.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182310/pexels-photo-34182310.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: pool เดิม 39 รูปอิ่มตัวหมดทั้งไซต์ ทำให้ agri-tech-tools-farm-google-sheets-944-beginner-9442,
    // -compare-9445, -mistakes-9447, -cost-9444, -calendar-9446 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/8296983/pexels-photo-8296983.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7654590/pexels-photo-7654590.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8099485/pexels-photo-8099485.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5668491/pexels-photo-5668491.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5668808/pexels-photo-5668808.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6368834/pexels-photo-6368834.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover batch5: agri-tech-tools-line-oa-farm-945-compare-9455,
    // -calendar-9456 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — เกษตรกรใช้มือถือ/แท็บเล็ตในไร่)
    "https://images.pexels.com/photos/37288733/pexels-photo-37288733.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5230960/pexels-photo-5230960.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5230983/pexels-photo-5230983.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch6 top-up — pool เดิม 48 รูปอิ่มตัวหมดทั้งไซต์ ทำให้ 6 บทความ
    // agri-tech-tools-wood-chipper-farm-946-*/line-oa-farm-945-answer ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200,
    // DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้)
    "https://images.pexels.com/photos/34182369/pexels-photo-34182369.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182385/pexels-photo-34182385.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182408/pexels-photo-34182408.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182414/pexels-photo-34182414.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/442589/pexels-photo-442589.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182312/pexels-photo-34182312.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch8 top-up — pool เดิมอิ่มตัวหมดในหมวดนี้ ทำให้ 6 บทความ
    // agri-tech-tools-battery-sprayer-947-*/farm-cctv-948-guide-9481 ไปซ้ำกับบทความอื่นข้ามหมวด (pool-exhausted warning) —
    // Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — เครื่องพ่นยา/กล้องวงจรปิดฟาร์ม/โดรนเกษตร)
    "https://images.pexels.com/photos/20499915/pexels-photo-20499915.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31492484/pexels-photo-31492484.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37288725/pexels-photo-37288725.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12612073/pexels-photo-12612073.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/25384403/pexels-photo-25384403.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/207574/pexels-photo-207574.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // wave20 sourced 2026-09-20, visually verified
    "https://images.pexels.com/photos/10269715/pexels-photo-10269715.jpeg?auto=compress&cs=tinysrgb&w=1400", // ฟาร์มแนวตั้งในร่ม ชั้นปลูกผักสลัดใต้หลอดไฟ LED ปลูกพืช
    "https://images.pexels.com/photos/11530543/pexels-photo-11530543.jpeg?auto=compress&cs=tinysrgb&w=1400", // รถแทรกเตอร์สีเขียวติดบุ้งกี๋หน้าจอดบนทุ่งหญ้าริมน้ำ
    "https://images.pexels.com/photos/11620153/pexels-photo-11620153.jpeg?auto=compress&cs=tinysrgb&w=1400", // โดรนบินสำรวจเหนือผืนแปลงเกษตรที่แบ่งเป็นช่องสี่เหลี่ยม
    "https://images.pexels.com/photos/12487585/pexels-photo-12487585.jpeg?auto=compress&cs=tinysrgb&w=1400", // ต้นสตรอว์เบอร์รีปลูกในท่อพีวีซีแนวตั้งแบบประหยัดพื้นที่
    "https://images.pexels.com/photos/15954902/pexels-photo-15954902.jpeg?auto=compress&cs=tinysrgb&w=1400", // ห้องปลูกไฮโดรโปนิกส์ใต้แสง LED สีชมพู ต้นกล้าผักสลัดในแผ่นโฟม
    "https://images.pexels.com/photos/20447240/pexels-photo-20447240.jpeg?auto=compress&cs=tinysrgb&w=1400", // ภาพมุมสูง รถแทรกเตอร์สองคันไถพรวนแปลงดินพร้อมกัน
    "https://images.pexels.com/photos/27539606/pexels-photo-27539606.jpeg?auto=compress&cs=tinysrgb&w=1400", // รถแทรกเตอร์ลากอุปกรณ์ไถ ฝุ่นฟุ้งกระจายทั่วแปลง
    "https://images.pexels.com/photos/30248663/pexels-photo-30248663.jpeg?auto=compress&cs=tinysrgb&w=1400", // รถแทรกเตอร์ติดเครื่องเก็บเกี่ยวทำงานในแปลงดินเปียก มีนกบินตาม
    "https://images.pexels.com/photos/32058370/pexels-photo-32058370.jpeg?auto=compress&cs=tinysrgb&w=1400", // รถแทรกเตอร์ลากเครื่องสับหญ้าเป่าลงพ่วงบรรทุกกลางแปลงหญ้าแห้ง
    "https://images.pexels.com/photos/32146752/pexels-photo-32146752.jpeg?auto=compress&cs=tinysrgb&w=1400", // แปลงผักสลัดไฮโดรโปนิกส์ในโรงเรือน มีพัดลมระบายอากาศด้านบน
    "https://images.pexels.com/photos/33184443/pexels-photo-33184443.jpeg?auto=compress&cs=tinysrgb&w=1400", // โรงเรือนหลังคาโค้งคลุมพลาสติกสีขาว เปิดไฟส่องสว่างตอนค่ำ
    "https://images.pexels.com/photos/33265389/pexels-photo-33265389.jpeg?auto=compress&cs=tinysrgb&w=1400", // โรงเรือนปลูกสตรอว์เบอร์รีในกระถางบนรางยกสูง พร้อมสายน้ำหยด
    "https://images.pexels.com/photos/34182309/pexels-photo-34182309.jpeg?auto=compress&cs=tinysrgb&w=1400", // เกษตรกรสองคนเตรียมโดรนพ่นสารการเกษตรกลางแปลง
    "https://images.pexels.com/photos/34182316/pexels-photo-34182316.jpeg?auto=compress&cs=tinysrgb&w=1400", // โดรนพ่นสารบินอยู่เหนือแปลงข้าวสาลี โดยมีผู้ควบคุมยืนดูอยู่
    "https://images.pexels.com/photos/37314899/pexels-photo-37314899.jpeg?auto=compress&cs=tinysrgb&w=1400", // ภาพมุมสูง รถแทรกเตอร์ติดเครื่องตีหญ้าทำงานเป็นแนวยาวในทุ่งหญ้า
    "https://images.pexels.com/photos/4093908/pexels-photo-4093908.jpeg?auto=compress&cs=tinysrgb&w=1400", // รถแทรกเตอร์ลากเครื่องหยอดเมล็ดขนาดใหญ่ในแปลงตอซัง ฝุ่นตลบ
    "https://images.pexels.com/photos/7299963/pexels-photo-7299963.jpeg?auto=compress&cs=tinysrgb&w=1400", // เกษตรกรหญิงตัดแต่งไหลสตรอว์เบอร์รีในโรงเรือนปลูกแบบรางน้ำ
    "https://images.pexels.com/photos/9799044/pexels-photo-9799044.jpeg?auto=compress&cs=tinysrgb&w=1400", // รถแทรกเตอร์สองคันติดเครื่องขุดถั่วลิสงทำงานในแปลง ฝุ่นฟุ้ง
  ],
  "agri-news-law-standards": [
    // Pexels — เพิ่ม pool เดือน 2026-07 (ขยายก่อนล็อตเขียนถัดไป)
    "https://images.pexels.com/photos/7601056/pexels-photo-7601056.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4468974/pexels-photo-4468974.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/357514/pexels-photo-357514.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5235171/pexels-photo-5235171.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17564642/pexels-photo-17564642.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6950156/pexels-photo-6950156.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27435492/pexels-photo-27435492.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12199410/pexels-photo-12199410.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5622370/pexels-photo-5622370.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4975383/pexels-photo-4975383.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7723731/pexels-photo-7723731.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7821463/pexels-photo-7821463.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8205115/pexels-photo-8205115.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7876043/pexels-photo-7876043.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.unsplash.com/photo-1768399808130-abac2a8442e0?auto=format&fit=crop&w=1400&q=70", // อาคารหน่วยงาน
    // เอา https://images.unsplash.com/photo-1778080132813-d51b1b36b08e ออก 2026-07-29 (dead weight — URL นี้ถูกใช้ซ้ำกับบทความ
    // agri-news-law-standards-organic-thailand-972 ไปแล้ว ทำให้ agri-news-law-standards-processed-food-law-974-compare-9745 เกิด duplicate cover)
    // Pexels — เพิ่ม pool เดือน 2026-07 (อาคารราชการ/เอกสารกฎหมาย/มาตรฐานรับรอง)
    "https://images.pexels.com/photos/11361969/pexels-photo-11361969.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11105014/pexels-photo-11105014.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9858904/pexels-photo-9858904.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11145683/pexels-photo-11145683.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6358840/pexels-photo-6358840.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8112105/pexels-photo-8112105.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5953737/pexels-photo-5953737.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7163986/pexels-photo-7163986.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12324202/pexels-photo-12324202.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7771973/pexels-photo-7771973.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เอา 48148 ออก (dead — HTTP 404 confirmed 2026-07-18) แทนที่ด้วย entry ใหม่ด้านล่าง
    "https://images.pexels.com/photos/7054502/pexels-photo-7054502.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-11 (ขยายรองรับ batch เขียนเนื้อหาใหม่ 21 บทความ — pool เดิมไม่พอ)
    "https://images.pexels.com/photos/8441780/pexels-photo-8441780.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8124222/pexels-photo-8124222.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6445417/pexels-photo-6445417.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7841459/pexels-photo-7841459.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5816300/pexels-photo-5816300.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-18 (แทนที่ dead entry 48148 — ยืนยัน HTTP 200 แล้ว)
    "https://images.pexels.com/photos/6863526/pexels-photo-6863526.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6863508/pexels-photo-6863508.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7688995/pexels-photo-7688995.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-28 (pool เดิม 35 รูปอิ่มตัวหมดทั้งไซต์ — ยืนยัน HTTP 200 แล้วทุกรูป)
    "https://images.pexels.com/photos/33413740/pexels-photo-33413740.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19678251/pexels-photo-19678251.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6326287/pexels-photo-6326287.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6814526/pexels-photo-6814526.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7462692/pexels-photo-7462692.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6694481/pexels-photo-6694481.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: pool เดิมหมดแล้ว ทำให้ agri-news-law-standards-gap-standard-971-answer-9720,
    // organic-thailand-972-cost-9724, -compare-9725, -calendar-9726 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/8815849/pexels-photo-8815849.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7054510/pexels-photo-7054510.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8470831/pexels-photo-8470831.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: agri-news-law-standards-livestock-farm-standard-973-compare-9735,
    // -cost-9734 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/37942064/pexels-photo-37942064.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12735904/pexels-photo-12735904.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11105015/pexels-photo-11105015.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32694809/pexels-photo-32694809.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: pool เดิม 48 รูปอิ่มตัวหมดทั้งไซต์ ทำให้ agri-news-law-standards-processed-food-law-974-cost-9744,
    // -beginner-9742, -guide-9741, -compare-9745, -livestock-farm-standard-973-answer-9740 ไปซ้ำกับบทความอื่น —
    // Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/5953804/pexels-photo-5953804.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5953693/pexels-photo-5953693.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5953663/pexels-photo-5953663.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11679687/pexels-photo-11679687.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38336747/pexels-photo-38336747.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4975377/pexels-photo-4975377.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4975384/pexels-photo-4975384.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover batch5: agri-news-law-standards-agri-disaster-support-975-cost-9754
    // ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — พื้นที่เกษตรน้ำท่วม/ภัยพิบัติ)
    "https://images.pexels.com/photos/17667013/pexels-photo-17667013.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36210444/pexels-photo-36210444.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6225834/pexels-photo-6225834.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch6 top-up — pool เดิม 57 รูปอิ่มตัวหมดทั้งไซต์ ทำให้ 5 บทความ
    // agri-news-law-standards-doae-guide-976-*/agri-disaster-support-975-* ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200,
    // DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้)
    "https://images.pexels.com/photos/6015448/pexels-photo-6015448.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/22718715/pexels-photo-22718715.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14608504/pexels-photo-14608504.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20948982/pexels-photo-20948982.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2901843/pexels-photo-2901843.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7054505/pexels-photo-7054505.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch7 top-up — pool เดิมอิ่มตัวหมดในหมวดนี้ ทำให้ agri-news-law-standards-doae-guide-976-*
    // ไปซ้ำกับบทความอื่นในหมวดเดียวกัน (pool-exhausted warning) — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — อาคารราชการ/ธงชาติ)
    "https://images.pexels.com/photos/6613502/pexels-photo-6613502.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13175522/pexels-photo-13175522.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32151388/pexels-photo-32151388.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/795602/pexels-photo-795602.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch8 top-up — pool เดิมอิ่มตัวหมดในหมวดนี้ ทำให้ 3 บทความ agri-news-law-standards-dld-guide-977-*
    // ไปซ้ำกับบทความอื่นข้ามหมวด (pool-exhausted warning) — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — เอกสารเกษตรกร/ลงทะเบียน/เซ็นเอกสารราชการ)
    "https://images.pexels.com/photos/6636338/pexels-photo-6636338.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7651953/pexels-photo-7651953.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5510476/pexels-photo-5510476.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32834464/pexels-photo-32834464.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7821574/pexels-photo-7821574.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8540259/pexels-photo-8540259.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // wave20 sourced 2026-09-20, visually verified
    "https://images.pexels.com/photos/12655640/pexels-photo-12655640.jpeg?auto=compress&cs=tinysrgb&w=1400", // เกษตรกรจับมือตกลงซื้อขายโคกลางตลาดนัดวัว มีรถบรรทุกสัตว์จอดเรียงด้านหลัง
    "https://images.pexels.com/photos/12655650/pexels-photo-12655650.jpeg?auto=compress&cs=tinysrgb&w=1400", // กลุ่มเกษตรกรผู้เลี้ยงโคยืนคุยและจับมือกันหน้าคอกวัวในตลาดปศุสัตว์
    "https://images.pexels.com/photos/20356768/pexels-photo-20356768.jpeg?auto=compress&cs=tinysrgb&w=1400", // กลุ่มเกษตรกรหญิงยืนรวมตัวกันในแปลงปลูกพืชผสมผสาน ถือจอบและบัวรดน้ำ
    "https://images.pexels.com/photos/20458063/pexels-photo-20458063.jpeg?auto=compress&cs=tinysrgb&w=1400", // เกษตรกรหญิงหกคนนั่งล้อมวงประชุมกลางแปลงไร่ มีอุปกรณ์การเกษตรวางตรงกลาง
    "https://images.pexels.com/photos/20458079/pexels-photo-20458079.jpeg?auto=compress&cs=tinysrgb&w=1400", // เกษตรกรหญิงสองคนนั่งคุยและส่งต่อเมล็ดพันธุ์กันกลางแปลงดินที่เตรียมไว้
    "https://images.pexels.com/photos/20527521/pexels-photo-20527521.jpeg?auto=compress&cs=tinysrgb&w=1400", // เกษตรกรหญิงสองคนนั่งคุยกันริมคันนา ข้างแปลงหอมเขียวและท่อสูบน้ำ
    "https://images.pexels.com/photos/27867130/pexels-photo-27867130.jpeg?auto=compress&cs=tinysrgb&w=1400", // ชายสองคนยืนสนทนากันท่ามกลางฝูงชนในตลาดนัดปศุสัตว์
    "https://images.pexels.com/photos/27869943/pexels-photo-27869943.jpeg?auto=compress&cs=tinysrgb&w=1400", // เกษตรกรสูงวัยสองคนยืนคู่กันในตลาดนัด คนหนึ่งสวมหมวกสาน
    "https://images.pexels.com/photos/28491977/pexels-photo-28491977.jpeg?auto=compress&cs=tinysrgb&w=1400", // ภาพมุมสูงแปลงสวนผลไม้แบ่งเป็นล็อกชัดเจน มีตาข่ายพรางแสงและถนนคั่นแปลง
    "https://images.pexels.com/photos/29000146/pexels-photo-29000146.jpeg?auto=compress&cs=tinysrgb&w=1400", // ตลาดนัดโคกระบือในชนบท ผู้คนยืนล้อมดูวัวที่จูงมาขายหน้าอาคารคอกสัตว์
    "https://images.pexels.com/photos/34411658/pexels-photo-34411658.jpeg?auto=compress&cs=tinysrgb&w=1400", // ชายสวมหมวกแก๊ปย่อตัวตรวจต้นพืชในแปลงดินทราย ใต้ท้องฟ้าครึ้มฝน
    "https://images.pexels.com/photos/34632710/pexels-photo-34632710.jpeg?auto=compress&cs=tinysrgb&w=1400", // เจ้าหน้าที่ในชุดเครื่องแบบลายพรางยืนคุยกันกลางทุ่งนาที่เกี่ยวข้าวแล้ว
    "https://images.pexels.com/photos/36937772/pexels-photo-36937772.jpeg?auto=compress&cs=tinysrgb&w=1400", // ชายยืนตรวจแปลงเมล่อนในโรงเรือนพลาสติกที่ขึงเชือกค้างต้นเป็นแถว
    "https://images.pexels.com/photos/6508401/pexels-photo-6508401.jpeg?auto=compress&cs=tinysrgb&w=1400", // เจ้าหน้าที่สองคนเดินตรวจแปลงกล้าไม้ในโรงเรือน คนหนึ่งถือแท็บเล็ตบันทึกข้อมูล
    "https://images.pexels.com/photos/6508542/pexels-photo-6508542.jpeg?auto=compress&cs=tinysrgb&w=1400", // ผู้ตรวจหญิงถือแฟ้มบันทึกเดินตรวจต้นไม้ในโรงเรือนเพาะชำ
    "https://images.pexels.com/photos/6508543/pexels-photo-6508543.jpeg?auto=compress&cs=tinysrgb&w=1400", // เจ้าหน้าที่สองคนตรวจกระถางต้นกล้าในโรงเรือน คนหนึ่งสวมถุงมือยกต้นไม้ให้ดู
    "https://images.pexels.com/photos/7457533/pexels-photo-7457533.jpeg?auto=compress&cs=tinysrgb&w=1400", // ภาพมุมสูงแปลงปลูกพืชยกร่องเป็นแถวยาว มีคนงานเดินอยู่กลางแปลง
    "https://images.pexels.com/photos/8951001/pexels-photo-8951001.jpeg?auto=compress&cs=tinysrgb&w=1400", // กลุ่มเกษตรกรสูงวัยนั่งล้อมวงคุยกันบนผืนผ้าริมแปลงพืชสีเขียว
  ],
};

/** pool entry เป็นได้ทั้ง Unsplash bare id ("1234-abcd") หรือ full URL (เช่น Pexels) */
function toCoverUrl(entry: string): string {
  if (entry.startsWith("http")) return entry;
  return `https://images.unsplash.com/photo-${entry}?auto=format&fit=crop&w=1400&q=70`;
}

/** hash แบบ deterministic จาก slug (เหมือน coverFor()) — ใช้เลือกรูปได้ผลเดิมทุกครั้ง ไม่ใช่ Math.random() */
function hashSlug(slug: string): number {
  let hash = 0;
  for (const ch of slug) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash;
}

// รูปเฉพาะพันธุ์/ชนิด — ใช้ก่อน CAT_IMAGE_POOLS เสมอเมื่อ slug มีคำเหล่านี้ (ยาวสุดที่ match ชนะ)
// ป้องกันปัญหา "รูปไม่ตรงเรื่อง" เช่น บทความปลานิลได้รูปกุ้ง, บทความไก่เนื้อได้รูปหมู
// (พบและแก้ครบทั้งหมวด fishery/animals/plants เมื่อ 2026-07-11 — ทุก id ตรวจ alt-text จาก Pexels API แล้วว่าตรงชนิด)
export const KEYWORD_IMAGE_POOLS: Record<string, string[]> = {
  // fishery
  // เพิ่ม pool 2026-07-11 (pad demand จาก draft ใหม่: tilapia+1, seabass+2, silver-barb+2, snakehead+2, carp+2)
  tilapia: ["https://images.pexels.com/photos/15553656/pexels-photo-15553656.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/14924016/pexels-photo-14924016.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/8352786/pexels-photo-8352786.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32262908/pexels-photo-32262908.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: pool เดิม 4 รายการหมดแล้ว ทำให้ fishery-how-to-raise-tilapia-problems-4043,
    // -compare-4045, -mistakes-4047 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/32262896/pexels-photo-32262896.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32262913/pexels-photo-32262913.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36967888/pexels-photo-36967888.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36967893/pexels-photo-36967893.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: fishery-cost-tilapia-answer-4080 ไปซ้ำกับบทความอื่น
    // — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/10436679/pexels-photo-10436679.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5285503/pexels-photo-5285503.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18640095/pexels-photo-18640095.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7879363/pexels-photo-7879363.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  // เพิ่ม pool 2026-07-15 (catfish 4 รายการเดิมถูกใช้หมดแล้ว causing duplicate cover ระหว่าง
  // fishery-pond-catfish และ fishery-catfish-cost — Pexels-verified ทั้งคู่)
  catfish: ["https://images.pexels.com/photos/19040471/pexels-photo-19040471.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/33445044/pexels-photo-33445044.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/33560903/pexels-photo-33560903.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/4619577/pexels-photo-4619577.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/4220575/pexels-photo-4220575.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/38283737/pexels-photo-38283737.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: pool เดิม 6 รายการถูกใช้หมดแล้ว ทำให้ fishery-feed-catfish-mistakes-4027
    // และ fishery-feed-catfish-faq-4028 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/19145549/pexels-photo-19145549.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37314878/pexels-photo-37314878.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16296413/pexels-photo-16296413.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13693969/pexels-photo-13693969.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  seabass: ["https://images.pexels.com/photos/2042564/pexels-photo-2042564.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/26622789/pexels-photo-26622789.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7509420/pexels-photo-7509420.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37052317/pexels-photo-37052317.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "silver-barb": ["https://images.pexels.com/photos/7509417/pexels-photo-7509417.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/14024728/pexels-photo-14024728.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/27170715/pexels-photo-27170715.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32243189/pexels-photo-32243189.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  // เอา 14024725/5806533/37052302 ออก 2026-07-29 (poisoned pool — ทั้ง 3 ID ถูกใช้ซ้ำกับบทความ live อื่นแล้ว
  // (fishery-cost-snakehead, fishery-pond-tilapia/cost-profit-cost-845, fishery-feed-snakehead) ทำให้
  // fishery-pond-snakehead-beginner-4092/-compare-4095 เกิด duplicate cover batch5 — แทนที่ด้วย ID ใหม่
  // Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้)
  snakehead: ["https://images.pexels.com/photos/8878987/pexels-photo-8878987.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/20339265/pexels-photo-20339265.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/8849694/pexels-photo-8849694.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  carp: ["https://images.pexels.com/photos/33995746/pexels-photo-33995746.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/9210283/pexels-photo-9210283.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36707253/pexels-photo-36707253.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32763515/pexels-photo-32763515.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  // เพิ่ม pool 2026-07-11 (wave: market/mixed-farming/fishery)
  "giant-river-prawn": [
    "https://images.pexels.com/photos/28240644/pexels-photo-28240644.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17714806/pexels-photo-17714806.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17091518/pexels-photo-17091518.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17714805/pexels-photo-17714805.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32230039/pexels-photo-32230039.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16582780/pexels-photo-16582780.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "white-shrimp": [
    "https://images.pexels.com/photos/25014833/pexels-photo-25014833.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32230044/pexels-photo-32230044.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32230042/pexels-photo-32230042.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4220575/pexels-photo-4220575.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29159795/pexels-photo-29159795.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33202175/pexels-photo-33202175.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "rice-field-crab": [
    "https://images.pexels.com/photos/27903821/pexels-photo-27903821.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20733863/pexels-photo-20733863.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29266015/pexels-photo-29266015.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15375862/pexels-photo-15375862.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34350999/pexels-photo-34350999.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // เพิ่ม pool 2026-09-12 (batch 50 บทความใหม่ — "crab" alias เดิมชี้ไป rice-field-crab ซึ่งเป็นปูนาตัวเล็ก
  // ผิดชนิดกับปูทะเล/ปูนิ่มโดยสิ้นเชิง — เพิ่ม key เฉพาะให้ตรงสปีชีส์แทนที่จะปล่อยให้ fallback ผิด
  // ทุก ID ตรวจ caption จริงบน Pexels แล้ว, cross-check ไม่ซ้ำกับรูปที่ใช้ทั้งไฟล์)
  "soft-shell-crab": [
    "https://images.pexels.com/photos/39035476/pexels-photo-39035476.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/39035478/pexels-photo-39035478.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14568339/pexels-photo-14568339.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "blue-swimming-crab": [
    "https://images.pexels.com/photos/32987810/pexels-photo-32987810.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32987808/pexels-photo-32987808.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32987812/pexels-photo-32987812.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36076850/pexels-photo-36076850.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // หมายเหตุ: Pexels ไม่มีรูป caption ยืนยันชัดว่าเป็นปูทะเล/Scylla โดยเฉพาะ (มีแต่ปูก้ามดาบ/fiddler crab
  // ซึ่งหน้าตาต่างกันมาก — ก้ามข้างเดียวใหญ่ผิดปกติ) จึงเลือกรูปปูทั่วไปที่อยู่ในโคลน/ชายฝั่งแทน
  // ยังไม่ใช่การยืนยันสปีชีส์ Scylla 100% แต่ดีกว่าปล่อยให้ fallback ไปปูนา (rice-field-crab) ที่ผิดชนิดชัดเจนกว่า
  "mud-crab": [
    "https://images.pexels.com/photos/5102006/pexels-photo-5102006.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29450761/pexels-photo-29450761.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27468906/pexels-photo-27468906.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "freshwater-snail": [
    "https://images.pexels.com/photos/35674134/pexels-photo-35674134.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27017090/pexels-photo-27017090.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30340278/pexels-photo-30340278.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35855779/pexels-photo-35855779.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37499917/pexels-photo-37499917.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  frog: [
    "https://images.pexels.com/photos/32146740/pexels-photo-32146740.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33397130/pexels-photo-33397130.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11747503/pexels-photo-11747503.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15578668/pexels-photo-15578668.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17506293/pexels-photo-17506293.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "golden-apple-snail-feed": [
    "https://images.pexels.com/photos/4954783/pexels-photo-4954783.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33907958/pexels-photo-33907958.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4937495/pexels-photo-4937495.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9243150/pexels-photo-9243150.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18505758/pexels-photo-18505758.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "biofloc-small-farm": [
    "https://images.pexels.com/photos/32418620/pexels-photo-32418620.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19780693/pexels-photo-19780693.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5640315/pexels-photo-5640315.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12683413/pexels-photo-12683413.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9890560/pexels-photo-9890560.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29994589/pexels-photo-29994589.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5999546/pexels-photo-5999546.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12250553/pexels-photo-12250553.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "canvas-pond-fish": [
    "https://images.pexels.com/photos/6496652/pexels-photo-6496652.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36108526/pexels-photo-36108526.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9580802/pexels-photo-9580802.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28163721/pexels-photo-28163721.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35153367/pexels-photo-35153367.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36336721/pexels-photo-36336721.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30879837/pexels-photo-30879837.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33473054/pexels-photo-33473054.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "fish-pond-mixed-farm": [
    "https://images.pexels.com/photos/17355150/pexels-photo-17355150.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37052316/pexels-photo-37052316.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17355219/pexels-photo-17355219.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15837234/pexels-photo-15837234.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/10751394/pexels-photo-10751394.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37052312/pexels-photo-37052312.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/26245908/pexels-photo-26245908.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4830329/pexels-photo-4830329.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม 2026-07-11: pool มี 8 แต่ fish-pond-mixed-farm-* มี 9 slugs รวมทั้งไฟล์ (31-39) ต้องมี 9 รูปกันซ้ำ
    "https://images.pexels.com/photos/27155972/pexels-photo-27155972.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "stocking-density": [
    "https://images.pexels.com/photos/8598668/pexels-photo-8598668.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11331533/pexels-photo-11331533.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5941921/pexels-photo-5941921.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35181050/pexels-photo-35181050.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14021516/pexels-photo-14021516.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28738437/pexels-photo-28738437.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17014397/pexels-photo-17014397.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29123275/pexels-photo-29123275.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "water-quality-pond": [
    "https://images.pexels.com/photos/30824856/pexels-photo-30824856.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5561792/pexels-photo-5561792.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16678045/pexels-photo-16678045.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34076256/pexels-photo-34076256.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36626516/pexels-photo-36626516.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12220818/pexels-photo-12220818.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5795822/pexels-photo-5795822.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28542761/pexels-photo-28542761.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-11 (batch p2: water-quality-pond มี 9 slugs (50-90) pool เดิมมี 8 ไม่พอ)
    "https://images.pexels.com/photos/3141709/pexels-photo-3141709.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // animals
  // เพิ่ม pool 2026-07-12 (21 species clusters padded/created — pools ที่มีอยู่เดิมเล็กเกินไปหรือไม่มีเลย ทำให้ fallback ไป generic pool ผิด species)
  broiler: [
    "https://images.pexels.com/photos/27083552/pexels-photo-27083552.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35877057/pexels-photo-35877057.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/26625882/pexels-photo-26625882.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17064389/pexels-photo-17064389.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32840073/pexels-photo-32840073.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12995535/pexels-photo-12995535.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2253583/pexels-photo-2253583.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35877058/pexels-photo-35877058.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12995533/pexels-photo-12995533.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: animals-housing-broiler-answer-2370,
    // animals-how-to-raise-broiler-answer-2360 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/32840079/pexels-photo-32840079.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32840074/pexels-photo-32840074.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32840075/pexels-photo-32840075.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11350102/pexels-photo-11350102.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: animals-cost-raise-broiler-calendar-2386 ไปซ้ำกับบทความอื่น
    // — pool เดิมอิ่มตัวหมดทั้งไซต์ — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/17765441/pexels-photo-17765441.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  goose: [
    "https://images.pexels.com/photos/19203116/pexels-photo-19203116.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37902824/pexels-photo-37902824.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36931235/pexels-photo-36931235.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31927964/pexels-photo-31927964.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19721229/pexels-photo-19721229.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27329687/pexels-photo-27329687.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19985722/pexels-photo-19985722.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  duck: ["https://images.pexels.com/photos/11700747/pexels-photo-11700747.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28505058/pexels-photo-28505058.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28505047/pexels-photo-28505047.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/12741625/pexels-photo-12741625.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  quail: [
    "https://images.pexels.com/photos/4530404/pexels-photo-4530404.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4530408/pexels-photo-4530408.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34944214/pexels-photo-34944214.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4530403/pexels-photo-4530403.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4530395/pexels-photo-4530395.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13969420/pexels-photo-13969420.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4530410/pexels-photo-4530410.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "native-chicken": [
    "https://images.pexels.com/photos/35282555/pexels-photo-35282555.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31099676/pexels-photo-31099676.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5649238/pexels-photo-5649238.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32327956/pexels-photo-32327956.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34421199/pexels-photo-34421199.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13427991/pexels-photo-13427991.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8807303/pexels-photo-8807303.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "fattening-pig": [
    "https://images.pexels.com/photos/8839927/pexels-photo-8839927.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6791938/pexels-photo-6791938.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2737171/pexels-photo-2737171.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4636976/pexels-photo-4636976.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2737175/pexels-photo-2737175.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4892760/pexels-photo-4892760.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/26841069/pexels-photo-26841069.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "layer-chicken": [
    "https://images.pexels.com/photos/4911711/pexels-photo-4911711.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35877061/pexels-photo-35877061.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16667124/pexels-photo-16667124.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33869135/pexels-photo-33869135.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5194459/pexels-photo-5194459.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18474435/pexels-photo-18474435.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8794417/pexels-photo-8794417.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15645725/pexels-photo-15645725.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13690434/pexels-photo-13690434.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15645670/pexels-photo-15645670.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "beef-cattle": [
    "https://images.pexels.com/photos/7164014/pexels-photo-7164014.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/953966/pexels-photo-953966.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34154010/pexels-photo-34154010.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2253557/pexels-photo-2253557.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11684987/pexels-photo-11684987.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34211212/pexels-photo-34211212.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  buffalo: [
    "https://images.pexels.com/photos/7207169/pexels-photo-7207169.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2261770/pexels-photo-2261770.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19848150/pexels-photo-19848150.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13180841/pexels-photo-13180841.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19183783/pexels-photo-19183783.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "fattening-cattle": [
    "https://images.pexels.com/photos/27568762/pexels-photo-27568762.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30649707/pexels-photo-30649707.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17466300/pexels-photo-17466300.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4731089/pexels-photo-4731089.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4731098/pexels-photo-4731098.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5216140/pexels-photo-5216140.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  cricket: [
    "https://images.pexels.com/photos/6037816/pexels-photo-6037816.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4716888/pexels-photo-4716888.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12668990/pexels-photo-12668990.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/26998896/pexels-photo-26998896.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/23524542/pexels-photo-23524542.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "dairy-cow": [
    "https://images.pexels.com/photos/12821244/pexels-photo-12821244.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4910809/pexels-photo-4910809.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/69170/pexels-photo-69170.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4910823/pexels-photo-4910823.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2887110/pexels-photo-2887110.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "dairy-goat": [
    "https://images.pexels.com/photos/5953665/pexels-photo-5953665.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5953799/pexels-photo-5953799.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6733517/pexels-photo-6733517.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5953800/pexels-photo-5953800.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5953803/pexels-photo-5953803.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "deep-litter-pig": [
    "https://images.pexels.com/photos/16207036/pexels-photo-16207036.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31116486/pexels-photo-31116486.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31116488/pexels-photo-31116488.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29932539/pexels-photo-29932539.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18831697/pexels-photo-18831697.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  earthworm: [
    "https://images.pexels.com/photos/32405442/pexels-photo-32405442.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4205891/pexels-photo-4205891.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20876111/pexels-photo-20876111.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31416070/pexels-photo-31416070.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38025863/pexels-photo-38025863.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "layer-duck": [
    "https://images.pexels.com/photos/9664253/pexels-photo-9664253.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28505046/pexels-photo-28505046.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28505042/pexels-photo-28505042.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12741635/pexels-photo-12741635.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37744863/pexels-photo-37744863.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32183092/pexels-photo-32183092.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36350338/pexels-photo-36350338.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "meat-duck": [
    "https://images.pexels.com/photos/27924175/pexels-photo-27924175.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16901775/pexels-photo-16901775.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28124031/pexels-photo-28124031.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28505054/pexels-photo-28505054.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28505049/pexels-photo-28505049.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30283576/pexels-photo-30283576.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38159549/pexels-photo-38159549.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "meat-goat": [
    "https://images.pexels.com/photos/18748123/pexels-photo-18748123.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8627918/pexels-photo-8627918.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16725950/pexels-photo-16725950.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/3089482/pexels-photo-3089482.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14688313/pexels-photo-14688313.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  rabbit: [
    "https://images.pexels.com/photos/33223459/pexels-photo-33223459.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17949209/pexels-photo-17949209.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2397448/pexels-photo-2397448.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18063451/pexels-photo-18063451.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28623953/pexels-photo-28623953.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  sheep: [
    "https://images.pexels.com/photos/34158097/pexels-photo-34158097.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29449085/pexels-photo-29449085.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12555344/pexels-photo-12555344.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6342281/pexels-photo-6342281.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12209502/pexels-photo-12209502.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  silkworm: [
    "https://images.pexels.com/photos/4543909/pexels-photo-4543909.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6875096/pexels-photo-6875096.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/23884132/pexels-photo-23884132.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4543864/pexels-photo-4543864.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4543907/pexels-photo-4543907.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  sow: [
    "https://images.pexels.com/photos/27596691/pexels-photo-27596691.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29485402/pexels-photo-29485402.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11155920/pexels-photo-11155920.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37072999/pexels-photo-37072999.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6416106/pexels-photo-6416106.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // plants
  // เพิ่ม pool 2026-07-15 (rice-jasmine 4 รายการเดิมถูกใช้หมดแล้วสิ้นสุด causing duplicate cover
  // ระหว่าง plants-choose-variety-rice-jasmine และ plants-rice-jasmine-cost — Pexels-verified ทั้งคู่)
  "rice-jasmine": ["https://images.pexels.com/photos/35559229/pexels-photo-35559229.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37933142/pexels-photo-37933142.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/15879425/pexels-photo-15879425.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/38111089/pexels-photo-38111089.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34196061/pexels-photo-34196061.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/2804327/pexels-photo-2804327.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "sticky-rice": ["https://images.pexels.com/photos/17001692/pexels-photo-17001692.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36346840/pexels-photo-36346840.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32200253/pexels-photo-32200253.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/1204228/pexels-photo-1204228.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  riceberry: ["https://images.pexels.com/photos/30756211/pexels-photo-30756211.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34567037/pexels-photo-34567037.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/6086557/pexels-photo-6086557.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  cassava: ["https://images.pexels.com/photos/28454278/pexels-photo-28454278.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36846177/pexels-photo-36846177.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/30893342/pexels-photo-30893342.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7543161/pexels-photo-7543161.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  chili: ["https://images.pexels.com/photos/13222684/pexels-photo-13222684.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/13220059/pexels-photo-13220059.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/18591660/pexels-photo-18591660.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "chinese-cabbage": ["https://images.pexels.com/photos/31782675/pexels-photo-31782675.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36282128/pexels-photo-36282128.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36165467/pexels-photo-36165467.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  cucumber: ["https://images.pexels.com/photos/31737291/pexels-photo-31737291.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36628247/pexels-photo-36628247.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/31737298/pexels-photo-31737298.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/6516270/pexels-photo-6516270.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "feed-corn": ["https://images.pexels.com/photos/20234940/pexels-photo-20234940.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/1382102/pexels-photo-1382102.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/614006/pexels-photo-614006.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "sweet-corn": ["https://images.pexels.com/photos/13566357/pexels-photo-13566357.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/13054496/pexels-photo-13054496.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/30522013/pexels-photo-30522013.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37859282/pexels-photo-37859282.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  mungbean: ["https://images.pexels.com/photos/18358654/pexels-photo-18358654.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7420815/pexels-photo-7420815.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/5988202/pexels-photo-5988202.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "oil-palm": ["https://images.pexels.com/photos/3246159/pexels-photo-3246159.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/10269220/pexels-photo-10269220.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/38118040/pexels-photo-38118040.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/30251970/pexels-photo-30251970.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  peanut: ["https://images.pexels.com/photos/33303300/pexels-photo-33303300.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/18900465/pexels-photo-18900465.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/33303286/pexels-photo-33303286.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/33501329/pexels-photo-33501329.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  rubber: ["https://images.pexels.com/photos/36312566/pexels-photo-36312566.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/11425870/pexels-photo-11425870.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37681604/pexels-photo-37681604.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  sesame: ["https://images.pexels.com/photos/17362929/pexels-photo-17362929.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/18328396/pexels-photo-18328396.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7420888/pexels-photo-7420888.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/3682190/pexels-photo-3682190.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  soybean: ["https://images.pexels.com/photos/38328331/pexels-photo-38328331.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36893984/pexels-photo-36893984.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36063252/pexels-photo-36063252.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/31226914/pexels-photo-31226914.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  sugarcane: ["https://images.pexels.com/photos/11466855/pexels-photo-11466855.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/38302386/pexels-photo-38302386.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37753396/pexels-photo-37753396.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36976807/pexels-photo-36976807.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "sweet-potato": ["https://images.pexels.com/photos/2797398/pexels-photo-2797398.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/2889344/pexels-photo-2889344.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/9798970/pexels-photo-9798970.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/9798994/pexels-photo-9798994.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  // plants (40 new crops, sourced 2026-07-12)
  avocado: ["https://images.pexels.com/photos/3687927/pexels-photo-3687927.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34203032/pexels-photo-34203032.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/11669609/pexels-photo-11669609.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34203018/pexels-photo-34203018.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  bamboo: ["https://images.pexels.com/photos/37331249/pexels-photo-37331249.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/13777768/pexels-photo-13777768.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/13660643/pexels-photo-13660643.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/8266147/pexels-photo-8266147.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  banana: ["https://images.pexels.com/photos/34454659/pexels-photo-34454659.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/10372866/pexels-photo-10372866.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/15408866/pexels-photo-15408866.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/2168838/pexels-photo-2168838.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  cacao: ["https://images.pexels.com/photos/7450070/pexels-photo-7450070.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/14436361/pexels-photo-14436361.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/14681543/pexels-photo-14681543.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34750860/pexels-photo-34750860.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  coconut: ["https://images.pexels.com/photos/13071432/pexels-photo-13071432.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/5608055/pexels-photo-5608055.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/319894/pexels-photo-319894.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/11495862/pexels-photo-11495862.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  coffee: ["https://images.pexels.com/photos/30658793/pexels-photo-30658793.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34612102/pexels-photo-34612102.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/14776849/pexels-photo-14776849.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7761601/pexels-photo-7761601.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  coriander: ["https://images.pexels.com/photos/38457037/pexels-photo-38457037.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/3866618/pexels-photo-3866618.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/6633108/pexels-photo-6633108.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7456525/pexels-photo-7456525.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  durian: ["https://images.pexels.com/photos/37385943/pexels-photo-37385943.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/17910529/pexels-photo-17910529.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/4335545/pexels-photo-4335545.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/19270640/pexels-photo-19270640.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  galangal: ["https://images.pexels.com/photos/36090557/pexels-photo-36090557.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37420330/pexels-photo-37420330.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  garlic: ["https://images.pexels.com/photos/2764164/pexels-photo-2764164.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/24783891/pexels-photo-24783891.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34291937/pexels-photo-34291937.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/13430729/pexels-photo-13430729.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  ginger: ["https://images.pexels.com/photos/20234970/pexels-photo-20234970.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/10112135/pexels-photo-10112135.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/10112136/pexels-photo-10112136.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/20234958/pexels-photo-20234958.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  guava: ["https://images.pexels.com/photos/12985589/pexels-photo-12985589.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28884216/pexels-photo-28884216.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36706063/pexels-photo-36706063.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/27300024/pexels-photo-27300024.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "holy-basil": ["https://images.pexels.com/photos/32112349/pexels-photo-32112349.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34450160/pexels-photo-34450160.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/35494628/pexels-photo-35494628.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/29657652/pexels-photo-29657652.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  kale: ["https://images.pexels.com/photos/28935178/pexels-photo-28935178.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/35113272/pexels-photo-35113272.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28825963/pexels-photo-28825963.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/18764109/pexels-photo-18764109.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  lemongrass: ["https://images.pexels.com/photos/38004213/pexels-photo-38004213.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37335225/pexels-photo-37335225.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/6021461/pexels-photo-6021461.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/38509331/pexels-photo-38509331.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  lettuce: ["https://images.pexels.com/photos/11679732/pexels-photo-11679732.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/15887417/pexels-photo-15887417.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34757650/pexels-photo-34757650.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36866799/pexels-photo-36866799.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  lime: ["https://images.pexels.com/photos/9488377/pexels-photo-9488377.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7692709/pexels-photo-7692709.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/35445969/pexels-photo-35445969.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/17150513/pexels-photo-17150513.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  longan: ["https://images.pexels.com/photos/6870809/pexels-photo-6870809.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/38180241/pexels-photo-38180241.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36766999/pexels-photo-36766999.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32914314/pexels-photo-32914314.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  lychee: ["https://images.pexels.com/photos/32530077/pexels-photo-32530077.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37652213/pexels-photo-37652213.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32196746/pexels-photo-32196746.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32530109/pexels-photo-32530109.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  mango: ["https://images.pexels.com/photos/28903096/pexels-photo-28903096.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/11760088/pexels-photo-11760088.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32165143/pexels-photo-32165143.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34951165/pexels-photo-34951165.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  mangosteen: ["https://images.pexels.com/photos/2568457/pexels-photo-2568457.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/2132031/pexels-photo-2132031.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/4869135/pexels-photo-4869135.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/4516066/pexels-photo-4516066.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  melon: ["https://images.pexels.com/photos/34909202/pexels-photo-34909202.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36990311/pexels-photo-36990311.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/29229519/pexels-photo-29229519.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37005143/pexels-photo-37005143.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "morning-glory": ["https://images.pexels.com/photos/13768938/pexels-photo-13768938.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/18703337/pexels-photo-18703337.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28286657/pexels-photo-28286657.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/33214227/pexels-photo-33214227.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  mulberry: ["https://images.pexels.com/photos/31867785/pexels-photo-31867785.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36942711/pexels-photo-36942711.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/33912818/pexels-photo-33912818.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/8449325/pexels-photo-8449325.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "napier-grass": ["https://images.pexels.com/photos/34449970/pexels-photo-34449970.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "oyster-mushroom": ["https://images.pexels.com/photos/31203047/pexels-photo-31203047.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28930876/pexels-photo-28930876.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34716647/pexels-photo-34716647.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/31333811/pexels-photo-31333811.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  papaya: ["https://images.pexels.com/photos/14100444/pexels-photo-14100444.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/3187119/pexels-photo-3187119.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/13103458/pexels-photo-13103458.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/38499316/pexels-photo-38499316.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  pineapple: ["https://images.pexels.com/photos/33357052/pexels-photo-33357052.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37413905/pexels-photo-37413905.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/6875365/pexels-photo-6875365.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37405733/pexels-photo-37405733.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  pomelo: ["https://images.pexels.com/photos/12955945/pexels-photo-12955945.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36435648/pexels-photo-36435648.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37458630/pexels-photo-37458630.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/31119636/pexels-photo-31119636.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  pumpkin: ["https://images.pexels.com/photos/18748109/pexels-photo-18748109.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/1486976/pexels-photo-1486976.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/17511879/pexels-photo-17511879.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/5605274/pexels-photo-5605274.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  rambutan: ["https://images.pexels.com/photos/33864973/pexels-photo-33864973.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/12739672/pexels-photo-12739672.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28252504/pexels-photo-28252504.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/35205603/pexels-photo-35205603.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  shallot: ["https://images.pexels.com/photos/20234942/pexels-photo-20234942.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/6865765/pexels-photo-6865765.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/5766927/pexels-photo-5766927.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34377193/pexels-photo-34377193.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  shiitake: ["https://images.pexels.com/photos/35716003/pexels-photo-35716003.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/31727970/pexels-photo-31727970.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/31729435/pexels-photo-31729435.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34034738/pexels-photo-34034738.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "straw-mushroom": ["https://images.pexels.com/photos/8240930/pexels-photo-8240930.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/10893042/pexels-photo-10893042.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/27053737/pexels-photo-27053737.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34967609/pexels-photo-34967609.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  strawberry: ["https://images.pexels.com/photos/7457184/pexels-photo-7457184.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/12003825/pexels-photo-12003825.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/30855121/pexels-photo-30855121.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/16678046/pexels-photo-16678046.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "sweet-basil": ["https://images.pexels.com/photos/31529274/pexels-photo-31529274.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37616094/pexels-photo-37616094.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7382850/pexels-photo-7382850.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  taro: ["https://images.pexels.com/photos/31579980/pexels-photo-31579980.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/5479879/pexels-photo-5479879.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/30545513/pexels-photo-30545513.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/9937063/pexels-photo-9937063.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  tomato: ["https://images.pexels.com/photos/33872280/pexels-photo-33872280.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/30309037/pexels-photo-30309037.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/8180574/pexels-photo-8180574.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/5005518/pexels-photo-5005518.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  turmeric: ["https://images.pexels.com/photos/36075348/pexels-photo-36075348.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/12122270/pexels-photo-12122270.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7988018/pexels-photo-7988018.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7988011/pexels-photo-7988011.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  watermelon: ["https://images.pexels.com/photos/12746876/pexels-photo-12746876.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/25489216/pexels-photo-25489216.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/17745168/pexels-photo-17745168.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32694669/pexels-photo-32694669.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  // diseases/pests (found 14 of 15 published diseases articles mismatched on 2026-07-11 — same root cause)
  "asf-pig": ["https://images.pexels.com/photos/2737171/pexels-photo-2737171.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  // เพิ่ม pool 2026-08-30 (wave6 chunk10 — diagnostic Q&A batch, topic-specific covers, Pexels-verified HTTP 200,
  // DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์ 2,699 บทความ/1,518 unique photo id ณ ตอนเพิ่ม)
  "shrimp-wssv": ["https://images.pexels.com/photos/5273798/pexels-photo-5273798.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "dairy-mastitis": ["https://images.pexels.com/photos/8064100/pexels-photo-8064100.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "corn-downy-mildew": ["https://images.pexels.com/photos/12276256/pexels-photo-12276256.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "oilpalm-ganoderma": ["https://images.pexels.com/photos/2950868/pexels-photo-2950868.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "pink-disease-durian-rubber": ["https://images.pexels.com/photos/12996935/pexels-photo-12996935.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "downy-mildew": ["https://images.pexels.com/photos/7718268/pexels-photo-7718268.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "fish-water-shock": ["https://images.pexels.com/photos/5786581/pexels-photo-5786581.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "fmd-cattle": ["https://images.pexels.com/photos/8023245/pexels-photo-8023245.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "frog-disease": ["https://images.pexels.com/photos/9124980/pexels-photo-9124980.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "golden-apple-snail": ["https://images.pexels.com/photos/37616450/pexels-photo-37616450.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "layer-chicken-diseases": ["https://images.pexels.com/photos/16667124/pexels-photo-16667124.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "leaf-blight": ["https://images.pexels.com/photos/28166522/pexels-photo-28166522.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "leaf-miner": ["https://images.pexels.com/photos/33806232/pexels-photo-33806232.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  mealybug: [
    "https://images.pexels.com/photos/32343531/pexels-photo-32343531.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-18 (ยืนยัน HTTP 200 แล้ว)
    "https://images.pexels.com/photos/762936/pexels-photo-762936.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32681809/pexels-photo-32681809.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "root-rot": ["https://images.pexels.com/photos/4751971/pexels-photo-4751971.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  thrips: ["https://images.pexels.com/photos/12016351/pexels-photo-12016351.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "weed-control": ["https://images.pexels.com/photos/5410777/pexels-photo-5410777.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  whitefly: ["https://images.pexels.com/photos/2974409/pexels-photo-2974409.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "yellow-leaves": [
    "https://images.pexels.com/photos/5978538/pexels-photo-5978538.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-13 (Phase 2 problem-variant draft needs headroom — old pool of 1 was already used)
    "https://images.pexels.com/photos/5978539/pexels-photo-5978539.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5978535/pexels-photo-5978535.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // mixed-farming model pairs (found 8 of 8 published "mixed-model-X-Y" articles mismatched on 2026-07-11)
  "deep-litter-pig-manure": ["https://images.pexels.com/photos/16469478/pexels-photo-16469478.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "mixed-model-fish-vegetables": ["https://images.pexels.com/photos/16311186/pexels-photo-16311186.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "goat-forage": ["https://images.pexels.com/photos/36861200/pexels-photo-36861200.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "mushroom-earthworm": ["https://images.pexels.com/photos/2478421/pexels-photo-2478421.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "napier-cattle": ["https://images.pexels.com/photos/12204342/pexels-photo-12204342.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "orchard-native-chicken": ["https://images.pexels.com/photos/36215493/pexels-photo-36215493.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "rice-fish-duck": ["https://images.pexels.com/photos/36965358/pexels-photo-36965358.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "mixed-model-veg-chicken": ["https://images.pexels.com/photos/30319491/pexels-photo-30319491.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  // เพิ่ม pool 2026-07-11 (wave: market/mixed-farming/fishery)
  "buy-farmland-checklist": [
    "https://images.pexels.com/photos/14745185/pexels-photo-14745185.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9670372/pexels-photo-9670372.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16902638/pexels-photo-16902638.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31722504/pexels-photo-31722504.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4975391/pexels-photo-4975391.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18748575/pexels-photo-18748575.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18431204/pexels-photo-18431204.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9492160/pexels-photo-9492160.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "family-farm-system": [
    "https://images.pexels.com/photos/36395962/pexels-photo-36395962.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37788217/pexels-photo-37788217.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5529950/pexels-photo-5529950.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35615070/pexels-photo-35615070.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4894606/pexels-photo-4894606.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33944753/pexels-photo-33944753.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32415694/pexels-photo-32415694.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4084710/pexels-photo-4084710.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "farm-12-month-plan": [
    "https://images.pexels.com/photos/2381848/pexels-photo-2381848.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7550894/pexels-photo-7550894.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/760720/pexels-photo-760720.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5417628/pexels-photo-5417628.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5417636/pexels-photo-5417636.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27200470/pexels-photo-27200470.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5417693/pexels-photo-5417693.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15635242/pexels-photo-15635242.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "farm-accounting": [
    "https://images.pexels.com/photos/164686/pexels-photo-164686.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8297225/pexels-photo-8297225.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12983115/pexels-photo-12983115.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8296974/pexels-photo-8296974.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7821689/pexels-photo-7821689.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8297034/pexels-photo-8297034.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8296948/pexels-photo-8296948.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6694916/pexels-photo-6694916.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "farm-cost-saving": [
    "https://images.pexels.com/photos/9929281/pexels-photo-9929281.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6863252/pexels-photo-6863252.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9821387/pexels-photo-9821387.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9755390/pexels-photo-9755390.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/259209/pexels-photo-259209.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6774947/pexels-photo-6774947.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11348150/pexels-photo-11348150.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18501298/pexels-photo-18501298.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "farm-labor-plan": [
    "https://images.pexels.com/photos/9051683/pexels-photo-9051683.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11678438/pexels-photo-11678438.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33596704/pexels-photo-33596704.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11678427/pexels-photo-11678427.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11678442/pexels-photo-11678442.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11678441/pexels-photo-11678441.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9798988/pexels-photo-9798988.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35095347/pexels-photo-35095347.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "farm-risk-management": [
    "https://images.pexels.com/photos/10150981/pexels-photo-10150981.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12248016/pexels-photo-12248016.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15048526/pexels-photo-15048526.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/129539/pexels-photo-129539.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17437550/pexels-photo-17437550.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8962190/pexels-photo-8962190.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9267931/pexels-photo-9267931.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33103445/pexels-photo-33103445.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "farm-work-schedule": [
    "https://images.pexels.com/photos/5990265/pexels-photo-5990265.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7580842/pexels-photo-7580842.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28891929/pexels-photo-28891929.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8866815/pexels-photo-8866815.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/3861970/pexels-photo-3861970.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7580853/pexels-photo-7580853.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/1181537/pexels-photo-1181537.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17724741/pexels-photo-17724741.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "quit-job-farming": [
    "https://images.pexels.com/photos/8279211/pexels-photo-8279211.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9301906/pexels-photo-9301906.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9301910/pexels-photo-9301910.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6120213/pexels-photo-6120213.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6489279/pexels-photo-6489279.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32064400/pexels-photo-32064400.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30425501/pexels-photo-30425501.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11849619/pexels-photo-11849619.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "weekend-farm": [
    "https://images.pexels.com/photos/1023404/pexels-photo-1023404.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14007005/pexels-photo-14007005.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/1023234/pexels-photo-1023234.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4894603/pexels-photo-4894603.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7658772/pexels-photo-7658772.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4971729/pexels-photo-4971729.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27176769/pexels-photo-27176769.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27670382/pexels-photo-27670382.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // market/processing (found 8 of 16 published market articles mismatched on 2026-07-11)
  "banana-processing": [
    "https://images.pexels.com/photos/37646934/pexels-photo-37646934.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-11 (wave: market/mixed-farming/fishery)
    "https://images.pexels.com/photos/9191924/pexels-photo-9191924.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7263033/pexels-photo-7263033.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27508849/pexels-photo-27508849.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32280801/pexels-photo-32280801.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9832651/pexels-photo-9832651.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: market-banana-processing-863-faq-8638,
    // -863-mistakes-8637 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/7262975/pexels-photo-7262975.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7262697/pexels-photo-7262697.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34454658/pexels-photo-34454658.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30750551/pexels-photo-30750551.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "chili-processing": [
    "https://images.pexels.com/photos/36362789/pexels-photo-36362789.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เอา 33588417 ออก 2026-07-29 (poisoned pool — ID นี้ถูกใช้ซ้ำกับบทความ market-processing-chili-processing-913
    // ไปแล้ว ทำให้ market-chili-processing-865-compare-8655 เกิด duplicate cover)
    "https://images.pexels.com/photos/221140/pexels-photo-221140.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36606065/pexels-photo-36606065.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38257989/pexels-photo-38257989.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35068971/pexels-photo-35068971.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch6 top-up — แก้ duplicate cover: market-chili-processing-865-compare-8655,
    // -cost-8654 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — พริกแปรรูป/แปรรูปพืชผล)
    "https://images.pexels.com/photos/30688211/pexels-photo-30688211.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5988100/pexels-photo-5988100.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6823272/pexels-photo-6823272.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34143550/pexels-photo-34143550.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "mango-processing": [
    "https://images.pexels.com/photos/37816783/pexels-photo-37816783.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4499212/pexels-photo-4499212.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/26151058/pexels-photo-26151058.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34112846/pexels-photo-34112846.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/26604409/pexels-photo-26604409.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35268684/pexels-photo-35268684.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sell-eggs-community": [
    "https://images.pexels.com/photos/31037330/pexels-photo-31037330.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29181504/pexels-photo-29181504.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13029283/pexels-photo-13029283.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4042067/pexels-photo-4042067.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20518741/pexels-photo-20518741.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31558751/pexels-photo-31558751.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sell-fruit-farmgate": [
    "https://images.pexels.com/photos/17885434/pexels-photo-17885434.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32189195/pexels-photo-32189195.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27691635/pexels-photo-27691635.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15922880/pexels-photo-15922880.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33329206/pexels-photo-33329206.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11669641/pexels-photo-11669641.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-18 (ยืนยัน HTTP 200 แล้ว)
    "https://images.pexels.com/photos/13644025/pexels-photo-13644025.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15167296/pexels-photo-15167296.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28699589/pexels-photo-28699589.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "facebook-line-farm-sales": [
    "https://images.pexels.com/photos/8939504/pexels-photo-8939504.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6994271/pexels-photo-6994271.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8939268/pexels-photo-8939268.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12519455/pexels-photo-12519455.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8939513/pexels-photo-8939513.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6868789/pexels-photo-6868789.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "herb-processing": [
    "https://images.pexels.com/photos/4834332/pexels-photo-4834332.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/10614247/pexels-photo-10614247.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6103379/pexels-photo-6103379.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11763581/pexels-photo-11763581.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6626976/pexels-photo-6626976.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34558849/pexels-photo-34558849.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "ready-to-cook-vegetables": [
    "https://images.pexels.com/photos/16563148/pexels-photo-16563148.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28670063/pexels-photo-28670063.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30893267/pexels-photo-30893267.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33930755/pexels-photo-33930755.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31087589/pexels-photo-31087589.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30893251/pexels-photo-30893251.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // เพิ่ม pool 2026-07-11 (wave: market/mixed-farming/fishery)
  "agri-pricing": [
    "https://images.pexels.com/photos/30893233/pexels-photo-30893233.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37957650/pexels-photo-37957650.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11831458/pexels-photo-11831458.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/262470/pexels-photo-262470.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8970688/pexels-photo-8970688.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6039897/pexels-photo-6039897.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "agri-product-standards": [
    "https://images.pexels.com/photos/13202066/pexels-photo-13202066.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17405756/pexels-photo-17405756.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6358834/pexels-photo-6358834.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7657392/pexels-photo-7657392.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33316026/pexels-photo-33316026.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32424228/pexels-photo-32424228.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "farm-branding": [
    "https://images.pexels.com/photos/37539930/pexels-photo-37539930.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14609143/pexels-photo-14609143.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12070248/pexels-photo-12070248.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27509161/pexels-photo-27509161.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29892493/pexels-photo-29892493.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37539928/pexels-photo-37539928.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "farmer-group-selling": [
    "https://images.pexels.com/photos/20527347/pexels-photo-20527347.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13620347/pexels-photo-13620347.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36384099/pexels-photo-36384099.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20356942/pexels-photo-20356942.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12015190/pexels-photo-12015190.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6130170/pexels-photo-6130170.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "preorder-farm-products": [
    "https://images.pexels.com/photos/4451870/pexels-photo-4451870.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7657078/pexels-photo-7657078.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7657079/pexels-photo-7657079.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8248291/pexels-photo-8248291.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7657063/pexels-photo-7657063.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6994268/pexels-photo-6994268.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "price-drop-risk": [
    "https://images.pexels.com/photos/18392977/pexels-photo-18392977.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37009052/pexels-photo-37009052.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/701970/pexels-photo-701970.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33214228/pexels-photo-33214228.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9705830/pexels-photo-9705830.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16950489/pexels-photo-16950489.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sell-to-restaurants": [
    "https://images.pexels.com/photos/8629083/pexels-photo-8629083.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8093836/pexels-photo-8093836.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4252137/pexels-photo-4252137.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17584427/pexels-photo-17584427.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29062078/pexels-photo-29062078.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6971732/pexels-photo-6971732.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sell-vegetables-online": [
    "https://images.pexels.com/photos/8939510/pexels-photo-8939510.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8939267/pexels-photo-8939267.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8939505/pexels-photo-8939505.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8939261/pexels-photo-8939261.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16052346/pexels-photo-16052346.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8939307/pexels-photo-8939307.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-15 (all 6 prior entries already used sitewide — Phase 2 cost-variant draft
    // market-sell-vegetables-online-cost needs headroom; verified HTTP 200 + unused sitewide via DB query)
    "https://images.pexels.com/photos/4451870/pexels-photo-4451870.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // soil-water-fertilizer (found 20 of 22 published articles mismatched on 2026-07-11 — severe cross-shuffle between irrigation/soil/manure topics)
  // padded 2026-07-11: each cluster needs 6-7 unique covers to match published+draft demand (78 drafts across 15 clusters)
  "bio-fermented-liquid": [
    "https://images.pexels.com/photos/2786527/pexels-photo-2786527.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35105422/pexels-photo-35105422.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8260310/pexels-photo-8260310.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6872102/pexels-photo-6872102.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6872104/pexels-photo-6872104.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8257859/pexels-photo-8257859.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8257857/pexels-photo-8257857.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch6 top-up — แก้ duplicate cover: soil-water-fertilizer-bio-fermented-liquid-585-decision-5859
    // ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้)
    "https://images.pexels.com/photos/7728740/pexels-photo-7728740.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7728714/pexels-photo-7728714.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7114147/pexels-photo-7114147.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "clay-soil": [
    "https://images.pexels.com/photos/12103312/pexels-photo-12103312.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5739224/pexels-photo-5739224.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12940879/pexels-photo-12940879.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5950839/pexels-photo-5950839.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/216692/pexels-photo-216692.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/216693/pexels-photo-216693.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/1097016/pexels-photo-1097016.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  compost: [
    "https://images.pexels.com/photos/5503336/pexels-photo-5503336.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29555030/pexels-photo-29555030.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32408464/pexels-photo-32408464.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38319851/pexels-photo-38319851.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9861464/pexels-photo-9861464.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7728739/pexels-photo-7728739.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11573789/pexels-photo-11573789.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (แก้ duplicate cover: soil-water-fertilizer-compost-584-compare-5845,
    // -584-cost-5844 ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200 ทั้งหมด, ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์)
    "https://images.pexels.com/photos/17577525/pexels-photo-17577525.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13048833/pexels-photo-13048833.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9475362/pexels-photo-9475362.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7512962/pexels-photo-7512962.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "drip-irrigation": [
    "https://images.pexels.com/photos/10606633/pexels-photo-10606633.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29396001/pexels-photo-29396001.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7299933/pexels-photo-7299933.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27624218/pexels-photo-27624218.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30839537/pexels-photo-30839537.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12532707/pexels-photo-12532707.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182297/pexels-photo-34182297.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "green-manure": [
    "https://images.pexels.com/photos/29925665/pexels-photo-29925665.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28396511/pexels-photo-28396511.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14776863/pexels-photo-14776863.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8268855/pexels-photo-8268855.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37385599/pexels-photo-37385599.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12529226/pexels-photo-12529226.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "manure-types": [
    "https://images.pexels.com/photos/31096626/pexels-photo-31096626.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15671396/pexels-photo-15671396.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15671402/pexels-photo-15671402.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31110988/pexels-photo-31110988.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5793262/pexels-photo-5793262.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7245216/pexels-photo-7245216.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15600436/pexels-photo-15600436.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  mulching: [
    "https://images.pexels.com/photos/28310056/pexels-photo-28310056.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28310057/pexels-photo-28310057.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36840017/pexels-photo-36840017.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9890699/pexels-photo-9890699.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36836963/pexels-photo-36836963.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27509142/pexels-photo-27509142.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "npk-fertilizer": [
    "https://images.pexels.com/photos/25974981/pexels-photo-25974981.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15388818/pexels-photo-15388818.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31673795/pexels-photo-31673795.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15388810/pexels-photo-15388810.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20280085/pexels-photo-20280085.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20280081/pexels-photo-20280081.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/26762732/pexels-photo-26762732.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "over-fertilizing": [
    "https://images.pexels.com/photos/36911967/pexels-photo-36911967.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/1145033/pexels-photo-1145033.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12903898/pexels-photo-12903898.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9968768/pexels-photo-9968768.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5661702/pexels-photo-5661702.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6204041/pexels-photo-6204041.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35726768/pexels-photo-35726768.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "problem-soil": [
    "https://images.pexels.com/photos/36767372/pexels-photo-36767372.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32831482/pexels-photo-32831482.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37609637/pexels-photo-37609637.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9903807/pexels-photo-9903807.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37655686/pexels-photo-37655686.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36969414/pexels-photo-36969414.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7348668/pexels-photo-7348668.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "rainwater-harvesting": [
    "https://images.pexels.com/photos/13772681/pexels-photo-13772681.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18312505/pexels-photo-18312505.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27566315/pexels-photo-27566315.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13652079/pexels-photo-13652079.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/3715067/pexels-photo-3715067.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/529964/pexels-photo-529964.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sandy-soil": [
    "https://images.pexels.com/photos/7501533/pexels-photo-7501533.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37710743/pexels-photo-37710743.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32938383/pexels-photo-32938383.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18765260/pexels-photo-18765260.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16694046/pexels-photo-16694046.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19819163/pexels-photo-19819163.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37168026/pexels-photo-37168026.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-18 (ยืนยัน HTTP 200 แล้ว)
    "https://images.pexels.com/photos/7527857/pexels-photo-7527857.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/507894/pexels-photo-507894.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5908848/pexels-photo-5908848.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12496890/pexels-photo-12496890.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "soil-test-ph": [
    "https://images.pexels.com/photos/17621449/pexels-photo-17621449.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28965721/pexels-photo-28965721.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12413454/pexels-photo-12413454.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8851253/pexels-photo-8851253.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7944396/pexels-photo-7944396.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8392576/pexels-photo-8392576.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7223304/pexels-photo-7223304.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sprinkler-fruit": [
    "https://images.pexels.com/photos/31231189/pexels-photo-31231189.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9886539/pexels-photo-9886539.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29894790/pexels-photo-29894790.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9325560/pexels-photo-9325560.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17058054/pexels-photo-17058054.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27351043/pexels-photo-27351043.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "worm-compost": [
    "https://images.pexels.com/photos/3696170/pexels-photo-3696170.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4386491/pexels-photo-4386491.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33534747/pexels-photo-33534747.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31416063/pexels-photo-31416063.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4386496/pexels-photo-4386496.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7670144/pexels-photo-7670144.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // diseases (15 clusters, zero prior keyword-pool coverage on 2026-07-12 — all relying on generic CAT_IMAGE_POOLS["diseases"] fallback)
  "care-asf-pig": [
    "https://images.pexels.com/photos/13590647/pexels-photo-13590647.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34154075/pexels-photo-34154075.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/66627/pexels-photo-66627.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31548254/pexels-photo-31548254.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6792159/pexels-photo-6792159.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15500453/pexels-photo-15500453.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-downy-mildew": [
    "https://images.pexels.com/photos/30438530/pexels-photo-30438530.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36729977/pexels-photo-36729977.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/10479415/pexels-photo-10479415.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5978603/pexels-photo-5978603.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29454154/pexels-photo-29454154.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12264567/pexels-photo-12264567.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37877335/pexels-photo-37877335.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-fish-water-shock": [
    "https://images.pexels.com/photos/5131195/pexels-photo-5131195.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32438533/pexels-photo-32438533.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35526523/pexels-photo-35526523.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32072434/pexels-photo-32072434.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18733131/pexels-photo-18733131.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19590004/pexels-photo-19590004.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-fmd-cattle": [
    "https://images.pexels.com/photos/16053487/pexels-photo-16053487.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27421346/pexels-photo-27421346.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38198195/pexels-photo-38198195.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38198202/pexels-photo-38198202.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37805782/pexels-photo-37805782.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38117650/pexels-photo-38117650.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-frog-disease": [
    "https://images.pexels.com/photos/38369133/pexels-photo-38369133.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/10931687/pexels-photo-10931687.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/21327284/pexels-photo-21327284.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36186244/pexels-photo-36186244.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18453598/pexels-photo-18453598.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17868071/pexels-photo-17868071.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-golden-apple-snail-rice": [
    "https://images.pexels.com/photos/34965367/pexels-photo-34965367.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35782270/pexels-photo-35782270.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14036284/pexels-photo-14036284.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/10345220/pexels-photo-10345220.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34620558/pexels-photo-34620558.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35782262/pexels-photo-35782262.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30685509/pexels-photo-30685509.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-layer-chicken-diseases": [
    "https://images.pexels.com/photos/27685255/pexels-photo-27685255.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29863325/pexels-photo-29863325.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2255459/pexels-photo-2255459.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13289167/pexels-photo-13289167.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16733498/pexels-photo-16733498.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37541930/pexels-photo-37541930.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-leaf-blight": [
    "https://images.pexels.com/photos/11916385/pexels-photo-11916385.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27810913/pexels-photo-27810913.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34346427/pexels-photo-34346427.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19200236/pexels-photo-19200236.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19248484/pexels-photo-19248484.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15876350/pexels-photo-15876350.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/3968168/pexels-photo-3968168.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-leaf-miner": [
    "https://images.pexels.com/photos/34922948/pexels-photo-34922948.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8992138/pexels-photo-8992138.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5235967/pexels-photo-5235967.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13695384/pexels-photo-13695384.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4113903/pexels-photo-4113903.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9779107/pexels-photo-9779107.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37552241/pexels-photo-37552241.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-mealybug": [
    "https://images.pexels.com/photos/5136274/pexels-photo-5136274.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36833633/pexels-photo-36833633.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34784055/pexels-photo-34784055.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12388313/pexels-photo-12388313.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38221168/pexels-photo-38221168.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32961689/pexels-photo-32961689.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13214199/pexels-photo-13214199.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-18 (ยืนยัน HTTP 200 แล้ว)
    "https://images.pexels.com/photos/32520080/pexels-photo-32520080.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32864671/pexels-photo-32864671.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-root-rot": [
    "https://images.pexels.com/photos/13405008/pexels-photo-13405008.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5479034/pexels-photo-5479034.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9413758/pexels-photo-9413758.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13543739/pexels-photo-13543739.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4202324/pexels-photo-4202324.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9413788/pexels-photo-9413788.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6913442/pexels-photo-6913442.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-thrips": [
    "https://images.pexels.com/photos/7887002/pexels-photo-7887002.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32700469/pexels-photo-32700469.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20826378/pexels-photo-20826378.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20797349/pexels-photo-20797349.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/24504145/pexels-photo-24504145.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13541362/pexels-photo-13541362.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27585553/pexels-photo-27585553.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-weed-control": [
    "https://images.pexels.com/photos/20841301/pexels-photo-20841301.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17056280/pexels-photo-17056280.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36848601/pexels-photo-36848601.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17765471/pexels-photo-17765471.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33325757/pexels-photo-33325757.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34641330/pexels-photo-34641330.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37218952/pexels-photo-37218952.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-whitefly": [
    "https://images.pexels.com/photos/28168759/pexels-photo-28168759.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17190758/pexels-photo-17190758.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35101721/pexels-photo-35101721.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30930182/pexels-photo-30930182.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15725126/pexels-photo-15725126.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37453872/pexels-photo-37453872.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35101720/pexels-photo-35101720.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "care-yellow-leaves": [
    "https://images.pexels.com/photos/16180524/pexels-photo-16180524.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5641295/pexels-photo-5641295.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5726026/pexels-photo-5726026.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27959640/pexels-photo-27959640.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5750110/pexels-photo-5750110.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12433710/pexels-photo-12433710.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5726020/pexels-photo-5726020.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // agri-tech-tools (found 17 of 18 published articles mismatched on 2026-07-11 — shared generic drone/finance stock pool, zero relevance logic)
  "agri-apps": [
    "https://images.pexels.com/photos/16678079/pexels-photo-16678079.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4975400/pexels-photo-4975400.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19134496/pexels-photo-19134496.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "agri-drone": [
    "https://images.pexels.com/photos/34182370/pexels-photo-34182370.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182367/pexels-photo-34182367.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/21364323/pexels-photo-21364323.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-13 (Phase 2 problem-variant draft needs headroom — old pool of 3 was already used)
    "https://images.pexels.com/photos/34182383/pexels-photo-34182383.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34182311/pexels-photo-34182311.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "battery-sprayer": [
    "https://images.pexels.com/photos/36027197/pexels-photo-36027197.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/10697911/pexels-photo-10697911.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14944259/pexels-photo-14944259.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "farm-cctv": [
    "https://images.pexels.com/photos/15640038/pexels-photo-15640038.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29866272/pexels-photo-29866272.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37591149/pexels-photo-37591149.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "farm-google-sheets": [
    "https://images.pexels.com/photos/7821708/pexels-photo-7821708.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8296981/pexels-photo-8296981.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6962993/pexels-photo-6962993.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "line-oa-farm": [
    // เอา 8541349 ออก 2026-07-29 (poisoned pool — ID นี้ถูกใช้ซ้ำกับบทความ market-sell-vegetables-line-oa
    // ไปแล้ว ทำให้ agri-tech-tools-line-oa-farm-945 เกิด duplicate cover)
    "https://images.pexels.com/photos/23939071/pexels-photo-23939071.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7857532/pexels-photo-7857532.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch6 top-up — แก้ duplicate cover: agri-tech-tools-line-oa-farm-945-answer-9460
    // ไปซ้ำกับบทความอื่น — Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์,
    // ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — เกษตรกรใช้มือถือ/LINE OA)
    "https://images.pexels.com/photos/29858623/pexels-photo-29858623.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/21407937/pexels-photo-21407937.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5293197/pexels-photo-5293197.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31397161/pexels-photo-31397161.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "soil-moisture-sensor": [
    "https://images.pexels.com/photos/16905006/pexels-photo-16905006.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/21675714/pexels-photo-21675714.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6792187/pexels-photo-6792187.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "solar-water-pump": [
    "https://images.pexels.com/photos/9799706/pexels-photo-9799706.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38360727/pexels-photo-38360727.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33813856/pexels-photo-33813856.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-18 (ยืนยัน HTTP 200 แล้ว)
    "https://images.pexels.com/photos/14973439/pexels-photo-14973439.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33679995/pexels-photo-33679995.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35093531/pexels-photo-35093531.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37252656/pexels-photo-37252656.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "vegetable-greenhouse": [
    "https://images.pexels.com/photos/36917505/pexels-photo-36917505.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19581775/pexels-photo-19581775.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20075896/pexels-photo-20075896.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "wood-chipper-farm": [
    "https://images.pexels.com/photos/34581908/pexels-photo-34581908.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11124086/pexels-photo-11124086.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31238872/pexels-photo-31238872.jpeg?auto=compress&cs=tinysrgb&w=1400",
    // เพิ่ม pool 2026-07-29 (batch6 top-up — pool เดิม 3 รายการหมดแล้ว ทำให้ 4 บทความ
    // agri-tech-tools-wood-chipper-farm-946-beginner/calendar/problems/compare ไปซ้ำกับบทความอื่น —
    // Pexels-verified HTTP 200, DB-checked ไม่ซ้ำกับรูปที่ใช้ทั้งไซต์, ไม่ซ้ำกับรูปอื่นในไฟล์นี้ — เครื่องสับไม้/เศษวัสดุการเกษตร)
    "https://images.pexels.com/photos/12278580/pexels-photo-12278580.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11118633/pexels-photo-11118633.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12278578/pexels-photo-12278578.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33308134/pexels-photo-33308134.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12278582/pexels-photo-12278582.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12278577/pexels-photo-12278577.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15407739/pexels-photo-15407739.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5851532/pexels-photo-5851532.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // เพิ่ม pool 2026-07-13 (agri-news-law-standards CAT pool exhausted — all 33 entries already used sitewide,
  // caused a duplicate cover on first publish of farmer-registration-problems; added dedicated keyword pool)
  "farmer-registration": [
    "https://images.pexels.com/photos/33635929/pexels-photo-33635929.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4975376/pexels-photo-4975376.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // เพิ่ม pool 2026-07-13 (COST_PROFIT_TITLE_POOLS["ข้าว"] fully exhausted — all 4 entries already used
  // sitewide, caused a duplicate cover between cost-profit-rice-growing-problems and cost-profit-profit;
  // this slug literally contains "rice-growing" so matchKeywordPool() catches it before matchTitlePool())
  "rice-growing": [
    "https://images.pexels.com/photos/34965367/pexels-photo-34965367.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34965356/pexels-photo-34965356.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // เพิ่ม 2026-09-01 รอบ 3 (owner สั่ง "เช็ครูปทั้งหมดเลย และปรับให้เกี่ยวข้อง" — หารูปใหม่ครบทุกสปีชีส์ที่ยังไม่มี
  // pool เจาะจง แต่ละ URL ผ่านการดาวน์โหลด+ดูภาพจริงยืนยันตรงสปีชีส์/หัวข้อก่อนใส่ ไม่เดา ไม่ยัดรูปใกล้เคียงผิดชนิด)
  "abalone": [
    "https://images.pexels.com/photos/8352355/pexels-photo-8352355.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8112386/pexels-photo-8112386.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "angelfish": [
    "https://images.pexels.com/photos/8807499/pexels-photo-8807499.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37537340/pexels-photo-37537340.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32850608/pexels-photo-32850608.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "angled-luffa": [
    "https://images.pexels.com/photos/35072410/pexels-photo-35072410.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33778443/pexels-photo-33778443.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33211277/pexels-photo-33211277.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "arowana": [
    "https://images.pexels.com/photos/38448775/pexels-photo-38448775.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36982252/pexels-photo-36982252.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35368078/pexels-photo-35368078.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "asparagus": [
    "https://images.pexels.com/photos/545028/pexels-photo-545028.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/351679/pexels-photo-351679.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7195357/pexels-photo-7195357.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "bee-italian-native": [
    "https://images.pexels.com/photos/29562511/pexels-photo-29562511.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36195873/pexels-photo-36195873.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "betel-leaf": [
    "https://images.pexels.com/photos/39045466/pexels-photo-39045466.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36866578/pexels-photo-36866578.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32788640/pexels-photo-32788640.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "betta": [
    "https://images.pexels.com/photos/325045/pexels-photo-325045.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/1335971/pexels-photo-1335971.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12660120/pexels-photo-12660120.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4090856/pexels-photo-4090856.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "bilimbi": [
    "https://images.pexels.com/photos/34372248/pexels-photo-34372248.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "bitter-gourd": [
    "https://images.pexels.com/photos/28909474/pexels-photo-28909474.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36361608/pexels-photo-36361608.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12942531/pexels-photo-12942531.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4590490/pexels-photo-4590490.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "brown-planthopper": [
    "https://images.pexels.com/photos/34058007/pexels-photo-34058007.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "bsf-larvae": [
    "https://images.pexels.com/photos/39154794/pexels-photo-39154794.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/39154796/pexels-photo-39154796.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/39154799/pexels-photo-39154799.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/39154802/pexels-photo-39154802.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "cashew-apple": [
    "https://images.pexels.com/photos/10615955/pexels-photo-10615955.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "celery": [
    "https://images.pexels.com/photos/13044694/pexels-photo-13044694.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7129172/pexels-photo-7129172.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5984753/pexels-photo-5984753.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29152230/pexels-photo-29152230.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "choy-sum": [
    "https://images.pexels.com/photos/3941718/pexels-photo-3941718.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "cichlid": [
    "https://images.pexels.com/photos/18256861/pexels-photo-18256861.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2109800/pexels-photo-2109800.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "climbing-perch": [
    "https://images.pexels.com/photos/32262734/pexels-photo-32262734.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32262737/pexels-photo-32262737.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32262740/pexels-photo-32262740.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32262736/pexels-photo-32262736.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "clownfish": [
    "https://images.pexels.com/photos/128756/pexels-photo-128756.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4781926/pexels-photo-4781926.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/1125979/pexels-photo-1125979.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "cockle": [
    "https://images.pexels.com/photos/7469559/pexels-photo-7469559.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36296428/pexels-photo-36296428.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18502881/pexels-photo-18502881.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "crayfish": [
    "https://images.pexels.com/photos/18704360/pexels-photo-18704360.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20679001/pexels-photo-20679001.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34486954/pexels-photo-34486954.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "crocodile": [
    "https://images.pexels.com/photos/6477294/pexels-photo-6477294.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/26673799/pexels-photo-26673799.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6407978/pexels-photo-6407978.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "custard-apple": [
    "https://images.pexels.com/photos/15506342/pexels-photo-15506342.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38739334/pexels-photo-38739334.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37958202/pexels-photo-37958202.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5454243/pexels-photo-5454243.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "cuttlefish": [
    "https://images.pexels.com/photos/35658810/pexels-photo-35658810.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4702377/pexels-photo-4702377.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "dendrobium-orchid": [
    "https://images.pexels.com/photos/33734514/pexels-photo-33734514.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11686598/pexels-photo-11686598.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34782677/pexels-photo-34782677.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "dragon-fruit": [
    "https://images.pexels.com/photos/39210529/pexels-photo-39210529.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18916473/pexels-photo-18916473.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38080046/pexels-photo-38080046.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31558794/pexels-photo-31558794.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "edamame": [
    "https://images.pexels.com/photos/18363407/pexels-photo-18363407.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28460870/pexels-photo-28460870.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/3297805/pexels-photo-3297805.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "emu": [
    "https://images.pexels.com/photos/13974468/pexels-photo-13974468.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6477245/pexels-photo-6477245.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19287794/pexels-photo-19287794.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "field-rat": [
    "https://images.pexels.com/photos/7212697/pexels-photo-7212697.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34285353/pexels-photo-34285353.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12964769/pexels-photo-12964769.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "flowerhorn": [
    "https://images.pexels.com/photos/33632875/pexels-photo-33632875.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38448779/pexels-photo-38448779.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18256861/pexels-photo-18256861.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "fruit-fly": [
    "https://images.pexels.com/photos/38853679/pexels-photo-38853679.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7996161/pexels-photo-7996161.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "giant-gourami": [
    "https://images.pexels.com/photos/10952816/pexels-photo-10952816.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30663636/pexels-photo-30663636.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "giant-honey-bee": [
    "https://images.pexels.com/photos/33047585/pexels-photo-33047585.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27414330/pexels-photo-27414330.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "golden-tamarind": [
    "https://images.pexels.com/photos/5009731/pexels-photo-5009731.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "goldfish": [
    "https://images.pexels.com/photos/19680232/pexels-photo-19680232.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37431486/pexels-photo-37431486.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7254919/pexels-photo-7254919.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "green-mussel": [
    "https://images.pexels.com/photos/38958753/pexels-photo-38958753.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38697030/pexels-photo-38697030.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33653255/pexels-photo-33653255.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "grouper": [
    "https://images.pexels.com/photos/7227932/pexels-photo-7227932.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/27402084/pexels-photo-27402084.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "guppy": [
    "https://images.pexels.com/photos/36426327/pexels-photo-36426327.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18435511/pexels-photo-18435511.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36426326/pexels-photo-36426326.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "hard-clam": [
    "https://images.pexels.com/photos/8352783/pexels-photo-8352783.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34556497/pexels-photo-34556497.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "highland-sturgeon": [
    "https://images.pexels.com/photos/29452932/pexels-photo-29452932.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7987543/pexels-photo-7987543.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33598176/pexels-photo-33598176.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "hybrid-wild-boar": [
    "https://images.pexels.com/photos/28699897/pexels-photo-28699897.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17011891/pexels-photo-17011891.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30076998/pexels-photo-30076998.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "indian-gooseberry": [
    "https://images.pexels.com/photos/32112805/pexels-photo-32112805.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34928280/pexels-photo-34928280.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32112814/pexels-photo-32112814.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "jackfruit": [
    "https://images.pexels.com/photos/6871015/pexels-photo-6871015.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11669555/pexels-photo-11669555.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38601692/pexels-photo-38601692.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19229291/pexels-photo-19229291.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "java-plum": [
    "https://images.pexels.com/photos/8703806/pexels-photo-8703806.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37043794/pexels-photo-37043794.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "jersey-holstein": [
    "https://images.pexels.com/photos/19958300/pexels-photo-19958300.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/29184440/pexels-photo-29184440.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34164400/pexels-photo-34164400.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8637756/pexels-photo-8637756.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "jicama": [
    "https://images.pexels.com/photos/35614101/pexels-photo-35614101.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17429175/pexels-photo-17429175.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "koi": [
    "https://images.pexels.com/photos/28536474/pexels-photo-28536474.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31793357/pexels-photo-31793357.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31563640/pexels-photo-31563640.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "kratom": [
    "https://images.pexels.com/photos/4439071/pexels-photo-4439071.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4439055/pexels-photo-4439055.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "leghorn-vs-hyline": [
    "https://images.pexels.com/photos/35057569/pexels-photo-35057569.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37033383/pexels-photo-37033383.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/195226/pexels-photo-195226.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "litchi": [
    "https://images.pexels.com/photos/30540388/pexels-photo-30540388.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38519290/pexels-photo-38519290.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6870823/pexels-photo-6870823.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "lobster": [
    "https://images.pexels.com/photos/13446484/pexels-photo-13446484.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5147257/pexels-photo-5147257.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4990589/pexels-photo-4990589.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "longkong": [
    "https://images.pexels.com/photos/5945935/pexels-photo-5945935.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "lotus": [
    "https://images.pexels.com/photos/8264702/pexels-photo-8264702.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37066401/pexels-photo-37066401.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14582450/pexels-photo-14582450.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "marian-plum": [
    "https://images.pexels.com/photos/25315413/pexels-photo-25315413.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "marigold": [
    "https://images.pexels.com/photos/1031628/pexels-photo-1031628.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6447351/pexels-photo-6447351.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20061656/pexels-photo-20061656.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "mayongchid-maprang": [
    "https://images.pexels.com/photos/25315413/pexels-photo-25315413.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "meat-pigeon": [
    "https://images.pexels.com/photos/39077092/pexels-photo-39077092.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6438048/pexels-photo-6438048.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "moringa": [
    "https://images.pexels.com/photos/4884811/pexels-photo-4884811.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4884823/pexels-photo-4884823.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4884808/pexels-photo-4884808.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37911594/pexels-photo-37911594.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "mussel": [
    "https://images.pexels.com/photos/33653255/pexels-photo-33653255.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30910212/pexels-photo-30910212.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8352388/pexels-photo-8352388.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "noni-fruit": [
    "https://images.pexels.com/photos/36846777/pexels-photo-36846777.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35354513/pexels-photo-35354513.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5406812/pexels-photo-5406812.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5406813/pexels-photo-5406813.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "okra": [
    "https://images.pexels.com/photos/28577186/pexels-photo-28577186.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38272573/pexels-photo-38272573.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36791064/pexels-photo-36791064.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2583187/pexels-photo-2583187.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "orchid": [
    "https://images.pexels.com/photos/16638209/pexels-photo-16638209.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30755508/pexels-photo-30755508.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4090814/pexels-photo-4090814.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12701202/pexels-photo-12701202.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "ornate-spiny-lobster": [
    "https://images.pexels.com/photos/4610209/pexels-photo-4610209.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4606069/pexels-photo-4606069.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "ostrich": [
    "https://images.pexels.com/photos/29878992/pexels-photo-29878992.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32154053/pexels-photo-32154053.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33315721/pexels-photo-33315721.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "oyster": [
    "https://images.pexels.com/photos/36029499/pexels-photo-36029499.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33733334/pexels-photo-33733334.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2819899/pexels-photo-2819899.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "pandan": [
    "https://images.pexels.com/photos/5857658/pexels-photo-5857658.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5857656/pexels-photo-5857656.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "pangasius": [
    "https://images.pexels.com/photos/35621424/pexels-photo-35621424.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35621426/pexels-photo-35621426.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31479648/pexels-photo-31479648.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "passion-fruit": [
    "https://images.pexels.com/photos/35748903/pexels-photo-35748903.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32419594/pexels-photo-32419594.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5945951/pexels-photo-5945951.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "perilla-herb": [
    "https://images.pexels.com/photos/35663682/pexels-photo-35663682.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13686900/pexels-photo-13686900.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "pomegranate": [
    "https://images.pexels.com/photos/12148143/pexels-photo-12148143.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6956386/pexels-photo-6956386.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "potato": [
    "https://images.pexels.com/photos/31908568/pexels-photo-31908568.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8369485/pexels-photo-8369485.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17617617/pexels-photo-17617617.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "powdery-mildew": [
    "https://images.pexels.com/photos/7718268/pexels-photo-7718268.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "rainbow-lobster": [
    "https://images.pexels.com/photos/18704360/pexels-photo-18704360.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34486954/pexels-photo-34486954.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "rakam-sala": [
    "https://images.pexels.com/photos/38953036/pexels-photo-38953036.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4025632/pexels-photo-4025632.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4025634/pexels-photo-4025634.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "red-amaranth": [
    "https://images.pexels.com/photos/8243930/pexels-photo-8243930.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38948398/pexels-photo-38948398.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32858377/pexels-photo-32858377.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "red-dragon-fruit": [
    "https://images.pexels.com/photos/33656107/pexels-photo-33656107.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8813523/pexels-photo-8813523.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36935129/pexels-photo-36935129.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/30850863/pexels-photo-30850863.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "red-spider-mite": [
    "https://images.pexels.com/photos/760223/pexels-photo-760223.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "rhode-island-red": [
    "https://images.pexels.com/photos/18474426/pexels-photo-18474426.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18474455/pexels-photo-18474455.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38725446/pexels-photo-38725446.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "rose": [
    "https://images.pexels.com/photos/32356065/pexels-photo-32356065.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4135654/pexels-photo-4135654.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35678148/pexels-photo-35678148.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "rose-apple": [
    "https://images.pexels.com/photos/446459/pexels-photo-446459.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35228889/pexels-photo-35228889.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37634274/pexels-photo-37634274.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/19995301/pexels-photo-19995301.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "roselle": [
    "https://images.pexels.com/photos/38956796/pexels-photo-38956796.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38956797/pexels-photo-38956797.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/10597645/pexels-photo-10597645.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37931503/pexels-photo-37931503.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "rusa-deer": [
    "https://images.pexels.com/photos/36700141/pexels-photo-36700141.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "saffron": [
    "https://images.pexels.com/photos/14262714/pexels-photo-14262714.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34060195/pexels-photo-34060195.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/16510847/pexels-photo-16510847.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sago-grub": [
    "https://images.pexels.com/photos/38935146/pexels-photo-38935146.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sapodilla": [
    "https://images.pexels.com/photos/3942502/pexels-photo-3942502.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34690044/pexels-photo-34690044.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/28625600/pexels-photo-28625600.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sator": [
    "https://images.pexels.com/photos/33428390/pexels-photo-33428390.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "scorpion": [
    "https://images.pexels.com/photos/3696179/pexels-photo-3696179.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14625314/pexels-photo-14625314.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/17671574/pexels-photo-17671574.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sea-grape": [
    "https://images.pexels.com/photos/33719950/pexels-photo-33719950.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "seaweed": [
    "https://images.pexels.com/photos/35534343/pexels-photo-35534343.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37908655/pexels-photo-37908655.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38330391/pexels-photo-38330391.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "shama-songbird": [
    "https://images.pexels.com/photos/31539851/pexels-photo-31539851.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6714549/pexels-photo-6714549.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31539839/pexels-photo-31539839.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "siamese-betta": [
    "https://images.pexels.com/photos/1335971/pexels-photo-1335971.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/325045/pexels-photo-325045.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/26627586/pexels-photo-26627586.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "soft-coral": [
    "https://images.pexels.com/photos/35050316/pexels-photo-35050316.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34632401/pexels-photo-34632401.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34903267/pexels-photo-34903267.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "softshell-turtle": [
    "https://images.pexels.com/photos/18022341/pexels-photo-18022341.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7081474/pexels-photo-7081474.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13561547/pexels-photo-13561547.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "spotted-babylon": [
    "https://images.pexels.com/photos/38436124/pexels-photo-38436124.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "star-gooseberry": [
    "https://images.pexels.com/photos/38934058/pexels-photo-38934058.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/38934063/pexels-photo-38934063.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5500454/pexels-photo-5500454.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "starfruit": [
    "https://images.pexels.com/photos/14776788/pexels-photo-14776788.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/13524365/pexels-photo-13524365.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36506739/pexels-photo-36506739.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36506734/pexels-photo-36506734.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "stingless-bee": [
    "https://images.pexels.com/photos/18478467/pexels-photo-18478467.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18478468/pexels-photo-18478468.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6471290/pexels-photo-6471290.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "super-jumbo-jujube": [
    "https://images.pexels.com/photos/18465069/pexels-photo-18465069.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36007953/pexels-photo-36007953.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sweet-passion-fruit-taiwan": [
    "https://images.pexels.com/photos/6332803/pexels-photo-6332803.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/5945945/pexels-photo-5945945.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34845574/pexels-photo-34845574.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35748903/pexels-photo-35748903.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "sweet-tamarind": [
    "https://images.pexels.com/photos/11536825/pexels-photo-11536825.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18495829/pexels-photo-18495829.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/2348740/pexels-photo-2348740.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "taiwan-softshell-turtle": [
    "https://images.pexels.com/photos/13561547/pexels-photo-13561547.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "tea": [
    "https://images.pexels.com/photos/5707071/pexels-photo-5707071.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32262521/pexels-photo-32262521.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "tea-chrysanthemum": [
    "https://images.pexels.com/photos/8459518/pexels-photo-8459518.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6913383/pexels-photo-6913383.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6913396/pexels-photo-6913396.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "thai-eggplant": [
    "https://images.pexels.com/photos/4590483/pexels-photo-4590483.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35542721/pexels-photo-35542721.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "thai-gamecock": [
    "https://images.pexels.com/photos/38977519/pexels-photo-38977519.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36005402/pexels-photo-36005402.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/37349053/pexels-photo-37349053.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "thai-golden-pheasant": [
    "https://images.pexels.com/photos/8450483/pexels-photo-8450483.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31715526/pexels-photo-31715526.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31733929/pexels-photo-31733929.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "thai-hive-bee": [
    "https://images.pexels.com/photos/17915456/pexels-photo-17915456.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35375188/pexels-photo-35375188.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/6561763/pexels-photo-6561763.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "thai-peafowl": [
    "https://images.pexels.com/photos/34373191/pexels-photo-34373191.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/34826732/pexels-photo-34826732.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/36977596/pexels-photo-36977596.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "thai-pony": [
    "https://images.pexels.com/photos/5459810/pexels-photo-5459810.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9368011/pexels-photo-9368011.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "thai-ridgeback": [
    "https://images.pexels.com/photos/39045490/pexels-photo-39045490.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/31888571/pexels-photo-31888571.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "turkey": [
    "https://images.pexels.com/photos/13051235/pexels-photo-13051235.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/18243057/pexels-photo-18243057.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/20282027/pexels-photo-20282027.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "wax-gourd": [
    "https://images.pexels.com/photos/12459898/pexels-photo-12459898.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "welsh-onion": [
    "https://images.pexels.com/photos/6102654/pexels-photo-6102654.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8599718/pexels-photo-8599718.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/8599717/pexels-photo-8599717.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "yardlong-bean": [
    "https://images.pexels.com/photos/17975550/pexels-photo-17975550.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12942532/pexels-photo-12942532.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/12602995/pexels-photo-12602995.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "yisok-thet": [
    "https://images.pexels.com/photos/32263255/pexels-photo-32263255.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/32262909/pexels-photo-32262909.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/14673874/pexels-photo-14673874.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // เพิ่ม pool 2026-09-12 (batch 50 บทความใหม่ — ไม่เคยมี pool ให้ 3 keyword นี้มาก่อนเลย ทุก ID ตรวจ
  // caption จริงบน Pexels แล้ว, cross-check ไม่ซ้ำกับรูปที่ใช้ทั้งไฟล์)
  macadamia: [
    "https://images.pexels.com/photos/8162043/pexels-photo-8162043.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/9059848/pexels-photo-9059848.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/33793908/pexels-photo-33793908.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/24960983/pexels-photo-24960983.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  // หมายเหตุ: Pexels ไม่มีรูป caption ยืนยันสายพันธุ์เหมยซาน (Meishan) โดยเฉพาะ — ใช้รูปหมูดำทั่วไปแทน
  // (สีดำใกล้เคียงลักษณะเด่นของเหมยซานมากกว่า alias "pig" เดิมที่ชี้ไป fattening-pig/deep-litter-pig
  // ซึ่งเป็นหมูขาว/ชมพูทั่วไป) ยังไม่ใช่การยืนยันสายพันธุ์ 100%
  "meishan-pig": [
    "https://images.pexels.com/photos/6416110/pexels-photo-6416110.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/7811891/pexels-photo-7811891.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/11880858/pexels-photo-11880858.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4602350/pexels-photo-4602350.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
  "solar-farm": [
    "https://images.pexels.com/photos/9893731/pexels-photo-9893731.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/15751130/pexels-photo-15751130.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/4320449/pexels-photo-4320449.jpeg?auto=compress&cs=tinysrgb&w=1400",
    "https://images.pexels.com/photos/35425765/pexels-photo-35425765.jpeg?auto=compress&cs=tinysrgb&w=1400",
  ],
};

// เพิ่ม 2026-09-01 (แก้ "รูปไม่ตรงเนื้อหา" — agri-news/market articles ที่พูดถึงสัตว์/พืชเดียวกับหมวด
// plants/animals/fishery แต่ slug ไม่ตรง narrow key เจาะจงสักตัว เช่น "agri-news-faq-shrimp-broodstock-import-license"
// ไม่ตรง "white-shrimp"/"shrimp-wssv" เลย → fallback ไป category pool (รูป generic เซ็นเอกสาร ไม่เกี่ยวกุ้ง)
// แก้ด้วยการเพิ่ม key ทั่วไปที่ alias กลับไปยัง pool ที่ curate ไว้แล้วจริง (ไม่ใช้ URL ใหม่ที่ไม่ผ่านการตรวจสอบ)
// ตัวยาวกว่าชนะเสมออยู่แล้ว (matchKeywordPool เลือก key.length มากสุด) จึง key สั้นพวกนี้ไม่ทับ narrow pool เดิม
KEYWORD_IMAGE_POOLS["shrimp"] = [...KEYWORD_IMAGE_POOLS["white-shrimp"]];
KEYWORD_IMAGE_POOLS["corn"] = [...KEYWORD_IMAGE_POOLS["feed-corn"], ...KEYWORD_IMAGE_POOLS["sweet-corn"]];
KEYWORD_IMAGE_POOLS["chicken"] = [...KEYWORD_IMAGE_POOLS["native-chicken"], ...KEYWORD_IMAGE_POOLS["layer-chicken"]];
KEYWORD_IMAGE_POOLS["rice"] = [...KEYWORD_IMAGE_POOLS["rice-jasmine"], ...KEYWORD_IMAGE_POOLS["sticky-rice"]];
KEYWORD_IMAGE_POOLS["egg"] = [...KEYWORD_IMAGE_POOLS["sell-eggs-community"]];
KEYWORD_IMAGE_POOLS["cattle"] = [...KEYWORD_IMAGE_POOLS["beef-cattle"], ...KEYWORD_IMAGE_POOLS["fattening-cattle"]];
KEYWORD_IMAGE_POOLS["goat"] = [...KEYWORD_IMAGE_POOLS["dairy-goat"], ...KEYWORD_IMAGE_POOLS["meat-goat"]];
KEYWORD_IMAGE_POOLS["crab"] = [...KEYWORD_IMAGE_POOLS["rice-field-crab"]];
KEYWORD_IMAGE_POOLS["palm-oil"] = [...KEYWORD_IMAGE_POOLS["oil-palm"]];
// เพิ่ม 2026-09-01 รอบ 2 (ขยาย scope ตาม owner "เช็คบทความอื่นๆด้วย") — ปิด gap หมวด animals/fishery/diseases/
// cost-profit/agri-tech-tools ที่ตกไป CAT_IMAGE_POOLS ทั่วไป (29 รูปปนสัตว์ทุกชนิด ไม่แยกสปีชีส์ — เคยเจอบทความหมู
// ได้รูปไก่, บทความผึ้งได้รูปหมู) แก้เฉพาะกรณีมี pool จริงให้ alias กลับได้ ไม่ใช้ URL ใหม่ที่ไม่ผ่านการตรวจสอบ
KEYWORD_IMAGE_POOLS["pig"] = [...KEYWORD_IMAGE_POOLS["fattening-pig"], ...KEYWORD_IMAGE_POOLS["deep-litter-pig"]];
KEYWORD_IMAGE_POOLS["mushroom"] = [...KEYWORD_IMAGE_POOLS["oyster-mushroom"], ...KEYWORD_IMAGE_POOLS["straw-mushroom"]];
KEYWORD_IMAGE_POOLS["snail"] = [...KEYWORD_IMAGE_POOLS["golden-apple-snail"], ...KEYWORD_IMAGE_POOLS["freshwater-snail"]];
KEYWORD_IMAGE_POOLS["fish"] = [...KEYWORD_IMAGE_POOLS["canvas-pond-fish"], ...KEYWORD_IMAGE_POOLS["fish-pond-mixed-farm"]];
// bee: ไม่มี pool ผึ้งอยู่แล้วในระบบเลย (ไม่มีรูปให้ alias) — ยังไม่แก้ ทิ้งไว้เป็น backlog ต้องหารูปใหม่ผ่านการตรวจสอบก่อน

// เพิ่ม 2026-09-01 รอบ 3 (alias เพิ่มเติมจากรอบหารูปใหม่ครบ — ทุก target เป็น key ที่มี pool จริงอยู่แล้ว)
KEYWORD_IMAGE_POOLS["coccidiosis-layer-hen"] = [...KEYWORD_IMAGE_POOLS["layer-chicken-diseases"]];
KEYWORD_IMAGE_POOLS["dairy"] = [...KEYWORD_IMAGE_POOLS["dairy-cow"]];
KEYWORD_IMAGE_POOLS["dairy-thai-friesian"] = [...KEYWORD_IMAGE_POOLS["dairy-cow"]];
KEYWORD_IMAGE_POOLS["eggchicken"] = [...KEYWORD_IMAGE_POOLS["layer-chicken"]];
KEYWORD_IMAGE_POOLS["giant-freshwater-prawn"] = [...KEYWORD_IMAGE_POOLS["giant-river-prawn"]];
KEYWORD_IMAGE_POOLS["layer-hen"] = [...KEYWORD_IMAGE_POOLS["layer-chicken-diseases"]];
KEYWORD_IMAGE_POOLS["layer-highline-leghorn"] = [...KEYWORD_IMAGE_POOLS["layer-chicken"]];
KEYWORD_IMAGE_POOLS["layer-ib"] = [...KEYWORD_IMAGE_POOLS["layer-chicken-diseases"]];
KEYWORD_IMAGE_POOLS["monosex-vs-mixed-prawn"] = [...KEYWORD_IMAGE_POOLS["giant-river-prawn"]];
KEYWORD_IMAGE_POOLS["oilpalm"] = [...KEYWORD_IMAGE_POOLS["oil-palm"]];
KEYWORD_IMAGE_POOLS["palm-trees"] = [...KEYWORD_IMAGE_POOLS["oil-palm"]];
KEYWORD_IMAGE_POOLS["thai-friesian"] = [...KEYWORD_IMAGE_POOLS["dairy-cow"]];
KEYWORD_IMAGE_POOLS["vannamei-biofloc"] = [...KEYWORD_IMAGE_POOLS["white-shrimp"]];
KEYWORD_IMAGE_POOLS["vegetable-blight"] = [...KEYWORD_IMAGE_POOLS["leaf-blight"]];
KEYWORD_IMAGE_POOLS["water-spinach"] = [...KEYWORD_IMAGE_POOLS["morning-glory"]];

// เพิ่ม 2026-09-12 (batch 50 บทความใหม่ — alias ราคาถูก ใช้ pool ที่ curate ไว้แล้วจริงเท่านั้น ไม่ใช้ URL ใหม่)
KEYWORD_IMAGE_POOLS["black-soldier-fly"] = [...KEYWORD_IMAGE_POOLS["bsf-larvae"]];
KEYWORD_IMAGE_POOLS["fish-rice"] = [...KEYWORD_IMAGE_POOLS["rice-fish-duck"]];
KEYWORD_IMAGE_POOLS["soil-testing"] = [...KEYWORD_IMAGE_POOLS["soil-test-ph"]];
KEYWORD_IMAGE_POOLS["drone"] = [...KEYWORD_IMAGE_POOLS["agri-drone"]];
KEYWORD_IMAGE_POOLS["poultry"] = [...KEYWORD_IMAGE_POOLS["native-chicken"], ...KEYWORD_IMAGE_POOLS["layer-chicken"]];
KEYWORD_IMAGE_POOLS["avian-influenza"] = [...KEYWORD_IMAGE_POOLS["layer-chicken-diseases"]];
// chili-thrips: ข้าม — ตรวจ care-thrips แล้วพบว่าทุกรูปเป็นเพลี้ยอ่อน (aphids) ไม่ใช่เพลี้ยไฟ (thrips) เลย
// (caption Pexels ยืนยันชัดว่า "aphids" ทุกรูป) ใช้แทนกันไม่ได้ตรงตามเนื้อหาบทความเพลี้ยไฟ จึงไม่เพิ่ม alias นี้

// เพิ่ม pool 2026-09-18 (wave19 cover dedup — pool ของ 4 หมวดนี้ถูกใช้จนหมดจริง (0 รูปว่างใน market /
// agri-news-law-standards / soil-water-fertilizer) ทำให้ 26 บทความ wave19 ได้ cover ซ้ำกับบทความเดิม.
// ทุก URL: Pexels-verified HTTP 200, ไม่ซ้ำกับ URL อื่นในไฟล์นี้, ตรวจ DB แล้วไม่ซ้ำ coverImage/content ของบทความใดในไซต์,
// และเปิดดูภาพจริงทีละรูปแล้วว่าตรงเนื้อหาบทความ — key = slug เต็ม จึงผูกรูปกับบทความเดียวไม่ปนหมวดอื่น)
KEYWORD_IMAGE_POOLS["agri-news-law-standards-district-livestock-office-role"] = ["https://images.pexels.com/photos/30927777/pexels-photo-30927777.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // สัตวแพทย์ตรวจโคนมในโรงเรือน
KEYWORD_IMAGE_POOLS["agri-news-law-standards-district-vs-subdistrict-agri-office"] = ["https://images.pexels.com/photos/6667676/pexels-photo-6667676.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // เจ้าหน้าที่กรอกแบบฟอร์มบนคลิปบอร์ด
KEYWORD_IMAGE_POOLS["agri-news-law-standards-el-nino-la-nina-crop-planning"] = ["https://images.pexels.com/photos/11506881/pexels-photo-11506881.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // แปลงนาแห้งแตกระแหงจากภัยแล้ง
KEYWORD_IMAGE_POOLS["agri-news-law-standards-young-smart-farmer-apply"] = ["https://images.pexels.com/photos/5622492/pexels-photo-5622492.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // เกษตรกรรุ่นใหม่ใช้แท็บเล็ตในแปลง
KEYWORD_IMAGE_POOLS["agri-news-law-standards-rice-pledging-vs-income-guarantee"] = ["https://images.pexels.com/photos/11196880/pexels-photo-11196880.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // ชาวนาบรรจุข้าวเปลือกใส่กระสอบ
KEYWORD_IMAGE_POOLS["agri-news-law-standards-paraquat-glyphosate-status"] = ["https://images.pexels.com/photos/11017266/pexels-photo-11017266.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // เกษตรกรสะพายถังพ่นสารในแปลงผัก
KEYWORD_IMAGE_POOLS["agri-news-law-standards-local-permit-livestock-farm"] = ["https://images.pexels.com/photos/8815843/pexels-photo-8815843.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // เซ็นเอกสารคำขออนุญาตในสำนักงาน
KEYWORD_IMAGE_POOLS["agri-news-law-standards-farmland-tenancy-law"] = ["https://images.pexels.com/photos/8962683/pexels-photo-8962683.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // อ่านสัญญาเช่าที่ดินบนแฟ้มเอกสาร
KEYWORD_IMAGE_POOLS["market-cold-chain-fresh-produce-delivery"] = ["https://images.pexels.com/photos/27099094/pexels-photo-27099094.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // แถวรถห้องเย็นจอดรอขนส่ง
KEYWORD_IMAGE_POOLS["market-check-paddy-price-today"] = ["https://images.pexels.com/photos/25758217/pexels-photo-25758217.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // ชาวนายืนข้างกองกระสอบข้าวเปลือกกลางนา
KEYWORD_IMAGE_POOLS["market-check-rubber-price-today"] = ["https://images.pexels.com/photos/9450008/pexels-photo-9450008.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // กรีดยางพารามีถ้วยรองน้ำยาง
KEYWORD_IMAGE_POOLS["market-check-oil-palm-price-today"] = ["https://images.pexels.com/photos/10269226/pexels-photo-10269226.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // ภาพมุมสูงสวนปาล์มน้ำมัน
KEYWORD_IMAGE_POOLS["market-check-pig-price-today"] = ["https://images.pexels.com/photos/110815/pexels-photo-110815.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // สุกรขุนสองตัวในคอก
KEYWORD_IMAGE_POOLS["market-check-egg-price-today"] = ["https://images.pexels.com/photos/37718536/pexels-photo-37718536.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // แผงไข่ไก่วางซ้อนในตลาด
KEYWORD_IMAGE_POOLS["market-check-durian-price-today"] = ["https://images.pexels.com/photos/12695566/pexels-photo-12695566.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // ทุเรียนวางเรียงขายในตลาด
KEYWORD_IMAGE_POOLS["market-label-requirements-processed-produce"] = ["https://images.pexels.com/photos/30666808/pexels-photo-30666808.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // ขวดแยม/ผักดองติดฉลากสินค้าแปรรูป
KEYWORD_IMAGE_POOLS["soil-water-fertilizer-check-dam-small-farm"] = ["https://images.pexels.com/photos/17844123/pexels-photo-17844123.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // ฝายน้ำล้นกั้นลำน้ำขนาดเล็ก
KEYWORD_IMAGE_POOLS["soil-water-fertilizer-fake-fertilizer-check"] = ["https://images.pexels.com/photos/4956961/pexels-photo-4956961.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // แบกกระสอบปุ๋ยขึ้นรถบรรทุกหน้าร้าน
KEYWORD_IMAGE_POOLS["soil-water-fertilizer-azolla-rice-paddy-urea-saving"] = ["https://images.pexels.com/photos/35702549/pexels-photo-35702549.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // นาข้าวเขียวพร้อมคูส่งน้ำ
KEYWORD_IMAGE_POOLS["plants-rice-yield-per-rai-kg"] = ["https://images.pexels.com/photos/11788868/pexels-photo-11788868.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // มือชาวนาแตะรวงข้าวสุกในนา
KEYWORD_IMAGE_POOLS["plants-crops-after-rice-harvest"] = ["https://images.pexels.com/photos/35072278/pexels-photo-35072278.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // มือถือรวงข้าวเหนือแปลงตอซังหลังเกี่ยว
KEYWORD_IMAGE_POOLS["plants-rice-seed-class-certified"] = ["https://images.pexels.com/photos/12026170/pexels-photo-12026170.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // มือถือรวงข้าวแก่เต็มเมล็ด
KEYWORD_IMAGE_POOLS["animals-cattle-daily-forage-intake"] = ["https://images.pexels.com/photos/5216141/pexels-photo-5216141.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // โคกินหญ้าแห้งที่ซองอาหารในโรงเรือน
KEYWORD_IMAGE_POOLS["animals-sow-gestation-breeding-age"] = ["https://images.pexels.com/photos/29738145/pexels-photo-29738145.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // ลูกสุกรดูดนมแม่พันธุ์ในคอกคลอด
KEYWORD_IMAGE_POOLS["animals-layer-chicken-space-per-bird"] = ["https://images.pexels.com/photos/38669272/pexels-photo-38669272.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // ไก่ไข่ในกรงตับแถวยาวในโรงเรือน
KEYWORD_IMAGE_POOLS["cost-profit-burnt-cane-price-deduction"] = ["https://images.pexels.com/photos/35778504/pexels-photo-35778504.jpeg?auto=compress&cs=tinysrgb&w=1400"]; // คนงานลำเลียงอ้อยขึ้นรถพ่วง

export function matchKeywordPool(slug: string): string[] | undefined {
  // Match on hyphen-delimited slug segments, not raw substring — a raw .includes() let short
  // generic keys like "rice" false-match inside unrelated words ("...selling-price-calculator"),
  // same class of bug as "fish" matching inside "fisheries". Slugs are always kebab-case, so
  // requiring the key's own words to appear as a contiguous run of whole segments is safe and
  // doesn't change matches for the existing multi-word narrow keys (they're already whole words).
  const parts = slug.split("-");
  let bestKey: string | undefined;
  for (const key of Object.keys(KEYWORD_IMAGE_POOLS)) {
    const keyParts = key.split("-");
    let found = false;
    for (let i = 0; i + keyParts.length <= parts.length; i++) {
      if (keyParts.every((kp, j) => parts[i + j] === kp)) { found = true; break; }
    }
    if (found && (!bestKey || key.length > bestKey.length)) bestKey = key;
  }
  return bestKey ? KEYWORD_IMAGE_POOLS[bestKey] : undefined;
}

// cost-profit slugs are matrix-generated (cost-profit-cost-845) and carry no crop/animal name —
// only the title does (e.g. "ต้นทุนเลี้ยงปลานิล"). Matched separately from KEYWORD_IMAGE_POOLS,
// gated to catSlug === "cost-profit" only, to avoid title-substring collisions bleeding into other categories.
export const COST_PROFIT_TITLE_POOLS: Record<string, string[]> = {
  "ข้าวโพด": ["https://images.pexels.com/photos/6680152/pexels-photo-6680152.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/5454206/pexels-photo-5454206.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/6680154/pexels-photo-6680154.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/10221674/pexels-photo-10221674.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "ข้าว": ["https://images.pexels.com/photos/5214465/pexels-photo-5214465.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36663339/pexels-photo-36663339.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32200256/pexels-photo-32200256.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/35707025/pexels-photo-35707025.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "เกษตรผสมผสาน": ["https://images.pexels.com/photos/11798036/pexels-photo-11798036.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/12464355/pexels-photo-12464355.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/19851433/pexels-photo-19851433.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37384648/pexels-photo-37384648.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "มันสำปะหลัง": ["https://images.pexels.com/photos/35109272/pexels-photo-35109272.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36846177/pexels-photo-36846177.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/15897036/pexels-photo-15897036.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7543161/pexels-photo-7543161.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "อ้อย": ["https://images.pexels.com/photos/9622985/pexels-photo-9622985.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/11942833/pexels-photo-11942833.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/27869189/pexels-photo-27869189.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/9622982/pexels-photo-9622982.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "ทุเรียน": ["https://images.pexels.com/photos/37385943/pexels-photo-37385943.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/17910529/pexels-photo-17910529.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/18068868/pexels-photo-18068868.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/17909867/pexels-photo-17909867.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "มะม่วง": ["https://images.pexels.com/photos/28903096/pexels-photo-28903096.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/11760088/pexels-photo-11760088.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/20987903/pexels-photo-20987903.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36503371/pexels-photo-36503371.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28903100/pexels-photo-28903100.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28903094/pexels-photo-28903094.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "ผักสลัด": ["https://images.pexels.com/photos/37113938/pexels-photo-37113938.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37371168/pexels-photo-37371168.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/15069693/pexels-photo-15069693.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/8018733/pexels-photo-8018733.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/89267/pexels-photo-89267.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/11679733/pexels-photo-11679733.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36510008/pexels-photo-36510008.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "พริก": ["https://images.pexels.com/photos/16532190/pexels-photo-16532190.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/10607852/pexels-photo-10607852.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28704671/pexels-photo-28704671.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/10607851/pexels-photo-10607851.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "มะนาว": ["https://images.pexels.com/photos/34204205/pexels-photo-34204205.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/35445969/pexels-photo-35445969.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/35702580/pexels-photo-35702580.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37752146/pexels-photo-37752146.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "เห็ดนางฟ้า": ["https://images.pexels.com/photos/31333813/pexels-photo-31333813.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/35992234/pexels-photo-35992234.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/31333814/pexels-photo-31333814.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/31243424/pexels-photo-31243424.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "ไก่ไข่": ["https://images.pexels.com/photos/37126259/pexels-photo-37126259.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/4911791/pexels-photo-4911791.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/4911710/pexels-photo-4911710.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/4200087/pexels-photo-4200087.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "ไก่บ้าน": ["https://images.pexels.com/photos/34278173/pexels-photo-34278173.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/11891477/pexels-photo-11891477.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/34795500/pexels-photo-34795500.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/12938033/pexels-photo-12938033.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "หมูขุน": ["https://images.pexels.com/photos/27167732/pexels-photo-27167732.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/2252541/pexels-photo-2252541.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/4956944/pexels-photo-4956944.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/15457826/pexels-photo-15457826.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "วัวเนื้อ": ["https://images.pexels.com/photos/10673160/pexels-photo-10673160.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28962577/pexels-photo-28962577.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/7573234/pexels-photo-7573234.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/31158202/pexels-photo-31158202.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "แพะ": ["https://images.pexels.com/photos/34075170/pexels-photo-34075170.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/914300/pexels-photo-914300.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/28812843/pexels-photo-28812843.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/30032529/pexels-photo-30032529.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "ปลาดุก": ["https://images.pexels.com/photos/166633/pexels-photo-166633.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/19040476/pexels-photo-19040476.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32243195/pexels-photo-32243195.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/37714627/pexels-photo-37714627.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "ปลานิล": ["https://images.pexels.com/photos/31636077/pexels-photo-31636077.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/8352786/pexels-photo-8352786.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32262894/pexels-photo-32262894.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/36967886/pexels-photo-36967886.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "กบ": ["https://images.pexels.com/photos/12393834/pexels-photo-12393834.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/5798329/pexels-photo-5798329.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/38316937/pexels-photo-38316937.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/30443282/pexels-photo-30443282.jpeg?auto=compress&cs=tinysrgb&w=1400"],
  "สวนผลไม้": ["https://images.pexels.com/photos/3040712/pexels-photo-3040712.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/9891168/pexels-photo-9891168.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/31885070/pexels-photo-31885070.jpeg?auto=compress&cs=tinysrgb&w=1400", "https://images.pexels.com/photos/32343728/pexels-photo-32343728.jpeg?auto=compress&cs=tinysrgb&w=1400"],
};

export function matchTitlePool(title: string): string[] | undefined {
  let bestKey: string | undefined;
  for (const key of Object.keys(COST_PROFIT_TITLE_POOLS)) {
    if (title.includes(key) && (!bestKey || key.length > bestKey.length)) bestKey = key;
  }
  return bestKey ? COST_PROFIT_TITLE_POOLS[bestKey] : undefined;
}

/** เลือกรูปจาก pool เฉพาะพันธุ์ก่อน (ถ้า slug ตรง) ไม่งั้น fallback ไป pool ของหมวด โดยข้ามรูปที่ถูกใช้แล้วในหมวดเดียวกัน (กันซ้ำ) */
export async function coverFor(
  db: ReturnType<typeof createClient>,
  catSlug: string | undefined,
  slug: string,
  usedThisRun: Set<string>,
  title: string = "",
): Promise<string> {
  const narrowPool = matchKeywordPool(slug) || (catSlug === "cost-profit" ? matchTitlePool(title) : undefined);
  const catPool = catSlug ? CAT_IMAGE_POOLS[catSlug] : undefined;
  if ((!narrowPool || narrowPool.length === 0) && (!catPool || catPool.length === 0)) return "";

  const usedRows = await db.execute({
    sql: `SELECT a.coverImage FROM Article a LEFT JOIN ArticleCategory c ON a.categoryId=c.id
          WHERE c.slug=? AND a.coverImage IS NOT NULL AND a.coverImage<>'' AND a.slug<>?`,
    args: [catSlug, slug],
  });
  const usedUrls = new Set<string>();
  for (const r of usedRows.rows) {
    const u = String(r.coverImage || "");
    if (u) usedUrls.add(u);
  }

  // Narrow per-topic pools (matched by keyword/title) are the topically-correct choice and must
  // be tried FIRST, on their own — not merged into one combined array with the much larger
  // category pool and picked by a single hash%length, which used to dilute a 4-image narrow pool
  // down to an ~8% chance of ever being picked against a ~40-entry category pool (this is the
  // root cause of covers like a citrus photo landing on a durian article, reported 2026-08-30).
  // Only once the narrow pool's own candidates are truly exhausted do we fall through to the
  // category-wide pool as a supplemental source.
  function pickFrom(pool: string[] | undefined): { url: string; exhausted: boolean } | undefined {
    if (!pool || pool.length === 0) return undefined;
    const available = pool.filter((entry) => {
      const url = toCoverUrl(entry);
      return !usedUrls.has(url) && !usedThisRun.has(url);
    });
    const notUsedThisRun = pool.filter((entry) => !usedThisRun.has(toCoverUrl(entry)));
    const candidates = available.length > 0 ? available : notUsedThisRun.length > 0 ? notUsedThisRun : pool;
    let hash = 0;
    for (const ch of slug) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const entry = candidates[hash % candidates.length];
    return { url: toCoverUrl(entry), exhausted: available.length === 0 };
  }

  // When a narrow pool exists, stay inside it even once exhausted (reusing a topically-correct
  // image — a DUPLICATE risk, but still on-topic) rather than falling through to the category
  // pool, which would be topically correct-looking but wrong-topic and blocked by the topical-pool
  // gate below anyway. Only articles with NO narrow pool at all use the category pool for covers.
  const narrowPick = pickFrom(narrowPool);
  const pick = narrowPick || pickFrom(catPool);
  if (!pick) return "";
  if (narrowPick?.exhausted) {
    console.warn(
      `[coverFor] narrow pool exhausted for slug="${slug}" cat="${catSlug}" — reusing narrow-pool image, DUPLICATE risk`,
    );
  }
  usedThisRun.add(pick.url);
  return pick.url;
}

/**
 * เหมือน coverFor() (narrow keyword/title pool ก่อน แล้ว fallback ไป pool ของหมวด) แต่คืนรูปได้หลายรูป
 * สำหรับแทรกในเนื้อหาบทความ — ไม่กันซ้ำข้ามบทความทั้งไซต์เหมือน coverFor() (cover ถูกวางเรียงกันบนหน้า
 * listing grid ทำให้ต้องกันซ้ำเข้ม แต่รูปในเนื้อหาถูกเห็นทีละรูปลึกในบทความ ยอมรับการใช้รูปซ้ำข้ามบทความได้
 * โดยไม่ต้อง query DB เพิ่ม) กันซ้ำเฉพาะภายในผลลัพธ์ของบทความเดียวกันเอง และไม่คืน coverUrl ของบทความนั้น
 */
export function contentImagesFor(
  catSlug: string | undefined,
  slug: string,
  title: string,
  coverUrl: string,
  count: number,
): string[] {
  const narrowPool = matchKeywordPool(slug) || (catSlug === "cost-profit" ? matchTitlePool(title) : undefined);
  const catPool = catSlug ? CAT_IMAGE_POOLS[catSlug] : undefined;
  if ((!narrowPool || narrowPool.length === 0) && (!catPool || catPool.length === 0)) return [];
  if (count <= 0) return [];

  // Same "narrow pool must come first, not diluted into the combined array" fix as coverFor():
  // dedupe narrow and category pools separately, then take narrow entries before any category
  // entries, so a topical pool (e.g. "durian") is never crowded out by the much larger generic
  // category pool when picking in-body illustration images.
  function dedupe(pool: string[] | undefined, exclude: Set<string>): string[] {
    if (!pool) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of pool) {
      const url = toCoverUrl(entry);
      if (url === coverUrl || exclude.has(url) || seen.has(url)) continue;
      seen.add(url);
      out.push(url);
    }
    return out;
  }
  function rotate(arr: string[], hash: number): string[] {
    if (arr.length === 0) return arr;
    const start = hash % arr.length;
    return arr.map((_, i) => arr[(start + i) % arr.length]);
  }

  const hash = hashSlug(slug);
  const uniqueNarrow = dedupe(narrowPool, new Set());
  // Narrow pools (e.g. "farmer-registration", "rice-growing") often hold only 2-4 curated images —
  // fewer than the 3-6 content-image slots a single article requests, and a 1-image pool can be
  // fully excluded here when coverFor() already used its only entry as the cover. Never top up the
  // shortfall from the category pool in either case: that would silently mix in an off-topic photo,
  // which the topical-pool gate above then correctly blocks the whole publish for. Key this off
  // whether a narrow pool applies at all (not whether any candidates survived dedup) — cap to what's
  // left, down to 0 — same "insert fewer than requested" degradation as insertContentImages().
  if (narrowPool && narrowPool.length > 0) return rotate(uniqueNarrow, hash).slice(0, count);
  // No topical pool matched this slug/title at all — category pool images are generic (same
  // handful reused across every article in the category), not actually on-topic. Owner instruction
  // 2026-09-01: don't pepper the article with 3-6 unrelated stock photos in that case, show at
  // most 1 (still lets the article have some illustration rather than none).
  const uniqueCat = dedupe(catPool, new Set());
  const ordered = rotate(uniqueCat, hash);
  return ordered.slice(0, Math.min(1, count));
}

function escapeHtmlAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function contentImgAltText(headingText: string): string {
  const clean = headingText.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  return clean ? `ภาพประกอบ ${clean}` : "ภาพประกอบบทความ";
}

function contentImgTag(url: string, headingText: string): string {
  const alt = escapeHtmlAttr(contentImgAltText(headingText));
  return `<img src="${url}" alt="${alt}" loading="lazy" class="my-8 aspect-[16/9] w-full rounded-2xl object-cover" />`;
}

/**
 * แทรกรูปประกอบไว้หลัง </h2> ปิดของหัวข้อย่อยต้น ๆ ของบทความ กระจายให้ห่างกันเท่า ๆ กัน
 * ตาม WRITING_GUIDE.md โครงสร้าง body จบด้วย <h2>สรุป</h2> แล้ว <h2>แหล่งข้อมูลอ้างอิง</h2> เสมอ —
 * 2 หัวข้อท้ายสุดนี้ห้ามแทรกรูปที่/หลังจุดนี้เด็ดขาด ถ้าหัวข้อย่อยต้น ๆ (ไม่นับ 2 หัวข้อท้าย) มีน้อยกว่าจำนวน
 * รูปที่ขอ ให้แทรกเท่าที่มีที่ (ลงได้ถึง 0) แทนที่จะกองรูปซ้อนกันที่จุดเดียว
 */
export function insertContentImages(html: string, images: string[]): string {
  if (!images || images.length === 0) return html;

  const h2Regex = /<h2[^>]*>([\s\S]*?)<\/h2>/gi;
  const sections: { headingText: string; closeEnd: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = h2Regex.exec(html))) {
    sections.push({ headingText: m[1], closeEnd: m.index + m[0].length });
  }

  // 2 หัวข้อท้ายสุดคือ "สรุป" และ "แหล่งข้อมูลอ้างอิง" เสมอ — ห้ามแทรกที่/หลังจุดนี้
  const eligible = sections.slice(0, Math.max(0, sections.length - 2));
  if (eligible.length === 0) return html;

  const n = Math.min(images.length, eligible.length);
  if (n === 0) return html;

  const inserts: { closeEnd: number; tag: string }[] = [];
  for (let i = 0; i < n; i++) {
    const idx = Math.floor((i * eligible.length) / n);
    inserts.push({ closeEnd: eligible[idx].closeEnd, tag: contentImgTag(images[i], eligible[idx].headingText) });
  }

  let out = html;
  for (let i = inserts.length - 1; i >= 0; i--) {
    out = out.slice(0, inserts[i].closeEnd) + inserts[i].tag + out.slice(inserts[i].closeEnd);
  }
  return out;
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("usage: publish-batch.mts <payload.json> [--queue P1|P2|P3]");
  const queueAt = process.argv.indexOf("--queue");
  const queue = queueAt > -1 ? process.argv[queueAt + 1] : undefined;
  if (queueAt > -1 && !/^P[123]$/.test(queue ?? "")) throw new Error("--queue needs P1, P2 or P3");
  const env = loadEnv();
  const url = env.TURSO_DATABASE_URL;
  if (!url) throw new Error("TURSO_DATABASE_URL missing (run: npx vercel env pull .env.vercel --environment=production)");
  const db = createClient({ url, authToken: env.TURSO_AUTH_TOKEN });

  const items = JSON.parse(readFileSync(file, "utf8")) as any[];
  const published: string[] = [];
  const failed: { slug: string; errors: string[] }[] = [];
  const usedThisRun = new Set<string>();

  for (const a of items) {
    const slug: string = a.slug;
    try {
      const row = (await db.execute({ sql: "SELECT a.id,a.title,a.articleType,a.productsJson,c.slug catSlug FROM Article a LEFT JOIN ArticleCategory c ON a.categoryId=c.id WHERE a.slug=?", args: [slug] })).rows[0];
      if (!row) { failed.push({ slug, errors: ["slug not found in DB"] }); continue; }
      const title = String(row.title);
      const articleType = a.articleType || String(row.articleType || "howto");
      const coverImage = (a.coverImage && String(a.coverImage).trim()) ||
        (await coverFor(db, row.catSlug as string | undefined, slug, usedThisRun, title));
      const rawHtml: string = a.html || "";
      // แทรกรูปประกอบเนื้อหา 3-6 รูป (deterministic ตาม slug) — เฉพาะบทความใหม่ที่ publish จากนี้ไป
      // ไม่แตะบทความเก่าที่ publish ไปแล้ว (ไม่มี backfill)
      const contentImageCount = 3 + (hashSlug(slug) % 4);
      const contentImages = contentImagesFor(row.catSlug as string | undefined, slug, title, coverImage, contentImageCount);
      const html = insertContentImages(rawHtml, contentImages);

      // Hard gate: cover/content images must come from the topical pool when one is defined for this
      // slug/title — never a generic category photo (root cause of e.g. a citrus cover on a durian
      // article, found+fixed sitewide 2026-08-30). Fail the publish rather than write a mismatch.
      const narrowPool = matchKeywordPool(slug) || (row.catSlug === "cost-profit" ? matchTitlePool(title) : undefined);
      if (narrowPool && narrowPool.length > 0) {
        const narrowUrls = new Set(narrowPool.map(toCoverUrl));
        const imgMismatches: string[] = [];
        // coverVerified: the cover was opened and checked against the topic by a person or agent
        // (used when every pool photo is already another article's cover). Body images stay gated.
        if (coverImage && !a.coverVerified && !narrowUrls.has(coverImage)) imgMismatches.push(`cover image not from topical pool: ${coverImage}`);
        for (const u of contentImages) if (u && !narrowUrls.has(u)) imgMismatches.push(`content image not from topical pool: ${u}`);
        if (imgMismatches.length > 0) { failed.push({ slug, errors: imgMismatches }); continue; }
      }

      const faqs = (a.faqs || []).filter((f: any) => f?.q?.trim() && f?.a?.trim());
      const analysisBlocks = htmlToAnalysisBlocks(html);

      const v = validateArticle({ title, slug, metaDescription: a.metaDescription || "", blocks: analysisBlocks, faqs, articleType });
      if (!v.ok) { failed.push({ slug, errors: v.errors }); continue; }

      const content = ensureHeadingIds(html);
      const excerpt = (a.excerpt?.trim()) || blocksPlainText(analysisBlocks).slice(0, 150);
      const now = isoTz();

      if (queue) {
        const res = await db.execute({
          sql: `UPDATE Article SET content=?, rawHtml=?, format='html', articleType=?, blocksJson='[]',
                seoTitle=?, metaDescription=?, focusKeyword=?, excerpt=?, coverImage=?, faqJson=?,
                phase=?, priority=?, updatedAt=? WHERE slug=? AND status='draft'`,
          args: [content, html, articleType, a.seoTitle || title, a.metaDescription, a.focusKeyword || "",
                 excerpt, coverImage, JSON.stringify(faqs), QUEUE_PHASE, queue, now, slug],
        });
        if (res.rowsAffected === 1) published.push(slug);
        else failed.push({ slug, errors: ["not a draft, left unchanged"] });
        continue;
      }

      await db.execute({
        sql: `UPDATE Article SET content=?, rawHtml=?, format='html', articleType=?, blocksJson='[]',
              seoTitle=?, metaDescription=?, focusKeyword=?, excerpt=?, coverImage=?, faqJson=?,
              status='published', publishedAt=COALESCE(publishedAt, ?), contentUpdatedAt=?, updatedAt=? WHERE slug=?`,
        args: [content, html, articleType, a.seoTitle || title, a.metaDescription, a.focusKeyword || "",
               excerpt, coverImage, JSON.stringify(faqs), now, now, now, slug],
      });
      published.push(slug);

      // Reverse index: only published articles should appear in a Product's relatedArticlesJson
      // (mirrors scripts/backfill-article-product-assignments.mjs's own rule).
      let curatedShopeeIds: string[] = [];
      try {
        curatedShopeeIds = JSON.parse(String(row.productsJson || "[]"));
      } catch {
        curatedShopeeIds = [];
      }
      for (const shopeeId of curatedShopeeIds) {
        const prod = (await db.execute({ sql: "SELECT id, relatedArticlesJson FROM Product WHERE shopeeId=?", args: [shopeeId] })).rows[0];
        if (!prod) continue;
        let slugs: string[] = [];
        try {
          slugs = JSON.parse(String(prod.relatedArticlesJson || "[]"));
        } catch {
          slugs = [];
        }
        if (!slugs.includes(slug)) {
          slugs = [...slugs, slug].slice(0, 6);
          await db.execute({
            sql: "UPDATE Product SET relatedArticlesJson=? WHERE id=?",
            args: [JSON.stringify(slugs), String(prod.id)],
          });
        }
      }
    } catch (e: any) {
      failed.push({ slug, errors: [String(e?.message || e)] });
    }
  }

  console.log(JSON.stringify({ queued: Boolean(queue), published: published.length, failed: failed.length, publishedSlugs: published, failures: failed }, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) main();

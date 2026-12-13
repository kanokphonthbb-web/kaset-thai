// ─────────────────────────────────────────────────────────────
// Contextual product recommendations — rule-based, no external API.
//
// Why this exists: Product.keywords in the catalog are mostly the *article
// topics* a product was imported for ("ตั้งราคาสินค้าเกษตร", "บัญชีฟาร์ม Google
// Sheets"), not what the product actually is, and Product.category is the
// article category it was sourced under. Substring matching on those fields
// surfaced gold/jewellery scales and network-cable label printers on
// /tools/farm-record. This module classifies each product by its NAME into a
// small set of product types, then scores types against a placement context.
//
// Rules:
//  - Only real catalog products are returned; nothing is ever padded in.
//  - A product with no recognised type, or a type the context does not list,
//    is never shown for that context. Empty result → caller hides the section.
//  - Crop/animal-specific products (seeds, fertiliser sets, books, feed) are
//    only shown when the context mentions the same crop/animal.
//  - Source data is never modified; display names are derived at render time.
// ─────────────────────────────────────────────────────────────
import type { Product } from "@/lib/products";
import { productDisplayTitleOverride } from "@/lib/productDisplayTitles";

export type ProductTypeId =
  | "seed"
  | "mushroom-spawn"
  | "fertilizer"
  | "biocontrol"
  | "seedling-supply"
  | "drip"
  | "sprinkler"
  | "pipe-fitting"
  | "pump"
  | "submersible-pump"
  | "hand-pump"
  | "water-hose"
  | "growing-media"
  | "grass-cutter"
  | "pruning-tool"
  | "flood-barrier"
  | "flood-bag"
  | "solar"
  | "water-timer"
  | "sprayer"
  | "drone-part"
  | "greenhouse-cover"
  | "mulch"
  | "hand-tool"
  | "soil-meter"
  | "produce-scale"
  | "account-book"
  | "plot-label"
  | "planner-board"
  | "measuring-tool"
  | "product-label"
  | "packaging"
  | "animal-feed"
  | "feeder"
  | "drinker"
  | "egg-handling"
  | "animal-housing"
  | "farm-sanitation"
  | "aeration"
  | "fishing-gear"
  | "water-test"
  | "hydroponic"
  | "pond"
  | "pest-trap"
  | "farm-ppe"
  | "food-dryer"
  | "seed-drill"
  | "shredder"
  | "farm-camera"
  | "beekeeping"
  | "water-tank"
  | "book";

type ProductTypeRule = {
  id: ProductTypeId;
  /** Short Thai noun phrase shown as the card's type chip. */
  label: string;
  /** One-line reason; describes what the product type is used for, never performance. */
  reason: string;
  /** Matched against the cleaned product name. */
  include: RegExp;
  /** Name patterns that disqualify this type even when `include` matches. */
  exclude?: RegExp;
  /** Type is specific to a crop/animal; require a shared subject with the context. */
  subjectSpecific?: boolean;
  /** Generic points to check on the listing before buying; never product claims. */
  checkBeforeBuy?: readonly string[];
};

// Order matters: the first matching rule is the product's primary type, so the
// more specific rules sit above the broader ones they overlap with.
const TYPE_RULES: readonly ProductTypeRule[] = [
  {
    id: "flood-barrier",
    label: "ถุงกั้นน้ำท่วม",
    reason: "วางกั้นแนวประตูหรือทางน้ำเข้าเพื่อชะลอน้ำเข้าบ้าน โรงเก็บ หรือคอกสัตว์",
    include: /ถุงทราย|กระสอบทราย|ไม่ต้องใส่ทราย|ไม่จ[ำํ]เป็นต้องใส่ทราย|ปราศจากทราย|ขยาย(?:ตัว)?(?:ได้เอง|อัตโนมัติ)|ดูดซับน้ำ|แผงกั้นน้ำ|กั้นน้ำท่วม|อุปสรรค|flood\s*barrier|barrier/iu,
    checkBeforeBuy: ["ขนาดถุงและจำนวนที่ต้องใช้ตามความกว้างประตูหรือแนวที่จะกั้น", "เวลาแช่น้ำก่อนใช้และใช้ซ้ำได้หรือไม่ตามที่ร้านระบุ", "ความสูงหลังขยายตัวเทียบกับระดับน้ำที่คาดไว้"],
  },
  {
    id: "flood-bag",
    label: "ถุงใหญ่เก็บของหนีน้ำ",
    reason: "ใช้ห่อหรือคลุมของใหญ่ เช่น ที่นอน ตู้ หรือรถจักรยานยนต์ ระหว่างย้ายของหนีน้ำ",
    include: /(?:ถุง|ผ้าคลุม).*(?:มอไซ|มอเตอ|ตู้เย็น|ตู้|เตียง|ที่นอน|โซฟา|คลุมของ|ใบใหญ่)|ถุงหนีน้ำ|jumbo\s*plastic\s*bag/iu,
    exclude: /ผัก|ผลไม้|ซิป/u,
    checkBeforeBuy: ["ขนาดถุงเทียบกับของที่จะใส่ (ฟุตของเตียง ขนาดตู้ หรือรถ)", "ความหนาของพลาสติกตามที่ร้านระบุ", "จำนวนใบต่อแพ็ก"],
  },
  {
    id: "drone-part",
    label: "อะไหล่โดรนเกษตร",
    reason: "อุปกรณ์เสริมสำหรับผู้ใช้โดรนพ่นสารหรือหว่านปุ๋ย",
    include: /อะไหล่โดรน|โดรน.*(?:สายชาร์จ|ใบพัด|แบตเตอรี่|หัวฉีด|มอเตอร์|ถังน้ำยา|ตู้ชาร์จ)|(?:สายชาร์จ|ใบพัด|แบตเตอรี่|หัวฉีด|มอเตอร์|ตู้ชาร์จ).*โดรน/u,
  },
  // Machines whose names also contain seed/feed/glove words; must sit above
  // seed, animal-feed, hand-tool and pest-trap.
  {
    id: "food-dryer",
    label: "เครื่องอบแห้ง",
    reason: "ใช้อบผลไม้ สมุนไพร หรือผลผลิตแปรรูปให้แห้งก่อนบรรจุขาย",
    include: /เครื่องอบ(?:ผลไม้|แห้ง|อาหาร|สมุนไพร|ลมร้อน)|อบผลไม้แห้ง|food\s*dehydrat|ตู้อบ(?:แห้ง|ผลไม้|พลังงานแสงอาทิตย์|โซลา)/iu,
    exclude: /ขนม(?:หมา|แมว)|อาหารสุนัข|อาหารแมว/u,
    checkBeforeBuy: ["จำนวนชั้นและขนาดถาดเทียบกับปริมาณที่จะอบต่อรอบ", "วัตต์และช่วงอุณหภูมิที่ตั้งได้ตามที่ร้านระบุ", "ถาดถอดล้างได้หรือไม่"],
  },
  {
    id: "seed-drill",
    label: "เครื่องหยอดเมล็ด",
    reason: "ใช้หยอดเมล็ดเป็นหลุมให้ระยะสม่ำเสมอ ลดการก้มหยอดทีละหลุม",
    include: /เครื่องหยอด(?:เมล็ด|ข้าว)|ครื่องหยอด|รถหยอด|หยอดเมล็ดพันธ|ทุ้งหยอด|ที่หยอดเมล็ด/u,
    exclude: /หยอดปุ๋ย|พ่นยา/u,
    checkBeforeBuy: ["ขนาดรู/จานหยอดเหมาะกับเมล็ดที่จะปลูก (ข้าวโพด ถั่ว ข้าว)", "ปรับจำนวนเมล็ดต่อหลุมได้หรือไม่", "แบบมือถือหรือแบบรถเข็นตามขนาดแปลง"],
  },
  {
    id: "shredder",
    label: "เครื่องย่อยกิ่งไม้",
    reason: "ใช้ย่อยกิ่งไม้และเศษพืชเป็นวัสดุคลุมดินหรือทำปุ๋ยหมักแทนการเผา",
    include: /เครื่องย่อย(?:กิ่ง|ใบ|เศษ|ขนาดเล็ก)|ย่อยกิ่งไม้|เครื่องสับย่อย|เครื่องบดกิ่ง|เครื่องสับกิ่ง|wood\s*chipper|shredder/iu,
    checkBeforeBuy: ["ขนาดกิ่งสูงสุดที่ย่อยได้ (นิ้ว/ซม.) ตามที่ร้านระบุ", "ใช้เครื่องยนต์เบนซินหรือมอเตอร์ไฟฟ้า", "สวมแว่นและถุงมือ และห้ามดันกิ่งด้วยมือเข้าใกล้ใบมีด"],
  },
  {
    id: "farm-camera",
    label: "กล้องวงจรปิดฟาร์ม",
    reason: "ใช้ดูคอกสัตว์ โรงเรือน หรือแปลงจากมือถือ และเก็บภาพย้อนหลังเมื่อของหาย",
    include: /กล้องวงจรปิด|กล้องวงจร|กล้องไร้สาย|ip\s*camera|cctv|กล้องดักถ่าย|camera\s*trap/iu,
    exclude: /ขาตั้งกล้อง|หัวหนีบ|เสื้อ|กล้องแอบ|กล้องจิ๋ว|ซ่อน/u,
    checkBeforeBuy: ["ใช้ WiFi ซิม 4G หรือสาย และสัญญาณถึงจุดติดตั้งหรือไม่", "ไฟเลี้ยงจากปลั๊ก โซลาร์ หรือแบตเตอรี่", "กันน้ำสำหรับติดกลางแจ้ง และเก็บภาพในการ์ดหรือคลาวด์"],
  },
  {
    id: "beekeeping",
    label: "อุปกรณ์เลี้ยงผึ้ง",
    reason: "อุปกรณ์ป้องกันตัวและดูแลรังระหว่างตรวจรังหรือเก็บน้ำผึ้ง",
    include: /เลี้ยงผึ้ง|ถุงมือ(?:คนเลี้ยง)?ผึ้ง|ผึ้งถุงมือ|ชุดกันผึ้ง|หมวกกันผึ้ง|กล่อง(?:รัง|เลี้ยง)ผึ้ง|คอนผึ้ง|ดักด้วงผึ้ง|ด้วงดักผึ้ง|เครื่องสลัดน้ำผึ้ง|เครื่องปั่นน้ำผึ้ง|ที่พ่นควันผึ้ง|beekeep/iu,
    exclude: /น้ำผึ้งแท้|น้ำผึ้ง\s*\d+\s*(?:ml|มล|กรัม|g)\b/iu,
    checkBeforeBuy: ["ขนาดถุงมือหรือชุดพอดีตัวและข้อมือรัดแน่น", "ใช้กับผึ้งชนิดที่เลี้ยง (โพรง พันธุ์ ชันโรง) ได้ตามที่ร้านระบุ"],
  },
  {
    id: "water-tank",
    label: "ถังเก็บน้ำ",
    reason: "ใช้สำรองน้ำฝนหรือน้ำบาดาลไว้รดแปลงและให้สัตว์ช่วงขาดน้ำ",
    include: /ถังเก็บน้ำ|แท็งก์น้ำ|แทงค์น้ำ|ถังน้ำ\s*\d{3,}\s*ลิตร|water\s*tank/iu,
    exclude: /พ่นยา|ถังพ่น|ถังน้ำยา|ไฮโดร/u,
    checkBeforeBuy: ["ความจุ (ลิตร) เทียบกับน้ำที่ใช้ต่อวัน", "วัสดุ PE สแตนเลส หรือไฟเบอร์ และทนแดดหรือไม่", "ขนาดรูเข้า-ออก และค่าจัดส่งถึงหน้าบ้าน"],
  },
  {
    id: "account-book",
    label: "สมุดบัญชีฟาร์ม",
    reason: "ใช้จดรายรับ-รายจ่ายและต้นทุนแต่ละรอบการผลิตแบบกระดาษ",
    include: /สมุดบัญชี|สมุดรายรับ|รายรับ\s*-?\s*รายจ่าย|account\s*book|cash\s*book|สมุดบันทึก|สมุดจด/iu,
    exclude: /บัญชีวัด|สมุดบัญชีวัด|พฤกษ์พงไพร/u,
  },
  {
    id: "plot-label",
    label: "ป้ายแปลง/ป้ายชื่อพืช",
    reason: "ใช้ปักระบุพันธุ์ วันปลูก หรือรอบปลูกในแปลงและถาดเพาะ",
    include: /ป้ายชื่อ(?:พืช|ต้นไม้)|ป้ายต้นไม้|ป้ายแปลง|ป้ายปัก|ป้ายพืช|ป้าย\s*ที|ป้ายตัวที/u,
  },
  {
    id: "planner-board",
    label: "บอร์ดวางแผนงาน",
    reason: "ใช้วางแผนงานรายสัปดาห์และนัดหมายงานฟาร์มให้เห็นพร้อมกัน",
    include: /ไวท์บอร์ด|บอร์ดวางแผน|whiteboard/iu,
  },
  {
    id: "produce-scale",
    label: "เครื่องชั่งผลผลิต",
    reason: "ใช้ชั่งผลผลิต อาหารสัตว์ หรือปุ๋ย เพื่อจดน้ำหนักจริงลงบันทึก",
    include: /เครื่องชั่ง|เครื่อชั่ง|ตาชั่ง|ตราชั่ง|กิโลชั่ง|ชั่งน้ำหนัก|ชั่งแขวน/u,
    // Jewellery/gem scales (0.01 g) and POS bundles are not farm scales.
    exclude: /ทอง|เพชร|พลอย|เครื่องประดับ|0\.01|ทศนิยม\s*2|pos\b|loyverse|ชั่งตัว|ชั่งคน|ร่างกาย|ไขมัน|ตะกร้า|ถาดผลไม้|ขวด/iu,
  },
  {
    id: "product-label",
    label: "ฉลาก/สติกเกอร์สินค้า",
    reason: "ใช้ติดชื่อ ราคา หรือวันที่บนถุงผลผลิตก่อนวางขาย",
    include: /ฉลากสินค้า|สติ๊?กเกอร์(?:ติด)?(?:สินค้า|ราคา|ฉลาก)|ฉลากราคา|เครื่องพิมพ์ฉลาก|เครื่องตีราคา|ป้ายราคา|เครื่องยิงป้าย/u,
    exclude: /สายเคเบิล|เครือข่าย|ไฟเบอร์|ฉลากยา|ใบปะหน้า|เสื้อ|วัว\/เนื้อ/u,
  },
  {
    id: "packaging",
    label: "บรรจุภัณฑ์ผลผลิต",
    reason: "ใช้แพ็กผักผลไม้หรือไข่เพื่อขายและขนส่ง",
    include: /ถุงใส่ผัก|ถุงผัก|กล่องใส่ผลไม้|กล่องผลไม้|ถุงซิป|ถุงร้อน|ตะกร้าผลไม้|ลังผลไม้|ถาดใส่ผลไม้|ถุงห่อผลไม้|ถุงห่อ|เครื่องซีล|ซีลถุง|ปิดผนึกถุง|ถุงสูญญากาศ|ถุงซีล|ลัง\s*พลาสติก|ลังพลาสติก|เข่งผลไม้|กล่องพลาสติกใส.*(?:ผัก|ผลไม้)/u,
  },
  {
    id: "egg-handling",
    label: "แผงไข่/อุปกรณ์ฟักไข่",
    reason: "ใช้เก็บ คัด และขนส่งไข่ หรือฟักไข่ในฟาร์มขนาดเล็ก",
    include: /แผงไข่|แผงใส่ไข่|ถาดไข่|ถาดใส่ไข่|ตู้ฟัก|เครื่องฟัก|รังไข่|รังวางไข่|ไฟส่องไข่/u,
    exclude: /บำรุง|สตรี|ผู้หญิง|อาหารเสริม|ฮอร์โมน/u,
  },
  {
    id: "feeder",
    label: "รางอาหารสัตว์",
    reason: "ช่วยให้สัตว์กินอาหารเป็นที่ ลดอาหารหกเรี่ยราด",
    include: /รางอาหาร|ถ้วย(?:ใส่)?อาหาร|ถ้วย(?:ใส่)?น้ำ.*ไก่|ถังอาหาร(?:ไก่|สัตว์|นก|เป็ด)|ที่ให้อาหาร|กระบะอาหาร|ถาดอาหาร(?:ไก่|สัตว์)/u,
    exclude: /สุนัข|แมว|หมา|สัตว์เลี้ยง|แฮมสเตอร์/u,
  },
  {
    id: "drinker",
    label: "ที่ให้น้ำสัตว์",
    reason: "ให้น้ำสะอาดแก่สัตว์ได้ต่อเนื่องและล้างทำความสะอาดง่าย",
    include: /ที่ให้น้ำ|นิปเปิ้?ล|กระติกน้ำ(?:ไก่|นก)|ถังน้ำ(?:ไก่|นก)|ขวดน้ำ(?:ไก่|นก)|จุ๊บน้ำ/u,
    exclude: /สุนัข|แมว|หมา|สัตว์เลี้ยง|แฮมสเตอร์|ต้นไม้|รดน้ำ/u,
  },
  {
    id: "farm-sanitation",
    label: "น้ำยาทำความสะอาดโรงเรือน",
    reason: "ใช้ในแผนทำความสะอาดโรงเรือนตามที่ฉลากระบุ",
    include: /น้ำยาฆ่าเชื้อ|ฆ่าเชื้อโรงเรือน|ยาฆ่าเชื้อ(?:โรงเรือน|ฟาร์ม)|น้ำยาฆ่าเชื่อ|น้ำยาพ่นคอก|ทำความสะอาดคอก|นํ้ายาทําความสะอาดคอก|ผลิตภัณฑ์ฆ่าเชื้อ|น้ำยาล้างกรง/u,
  },
  {
    id: "animal-housing",
    label: "กรง/อุปกรณ์โรงเรือนสัตว์",
    reason: "อุปกรณ์จัดที่อยู่และแยกกลุ่มสัตว์ในโรงเรือน",
    include: /กรงตับ|กรงไก่|กรงเลี้ยง|กรงนกกระทา|เล้าไก่|คอกสัตว์|ตาข่ายล้อมไก่|โรงเรือน(?:ไก่|นก|เป็ด|สัตว์)|ไฟกก|หลอดกก/u,
    exclude: /สุนัข|แมว|หมา|แฮมสเตอร์|สัตว์เลี้ยง|เพาะปลูก|ปลูกพืช|ปลูกผัก/u,
  },
  {
    id: "animal-feed",
    label: "อาหารสัตว์",
    reason: "อาหารสำเร็จรูปสำหรับชนิดสัตว์ที่กำลังเลี้ยง ตรวจสูตรและช่วงอายุบนถุงก่อนใช้",
    include: /อาหาร(?:ไก่|หมู|สุกร|ปลา|กุ้ง|กบ|เป็ด|วัว|โค|แพะ|นกกระทา|หอย|สัตว์|ปู|ห่าน)|หัวอาหาร|อาหารเม็ด(?:ปลา|ไก่|กุ้ง)/u,
    exclude: /สุนัข|แมว|หมา|สัตว์เลี้ยง|แฮมสเตอร์|ปลาสวยงาม|ปลาทอง|ปลากัด|อาหารเสริมเห็ด|ท่อนพันธุ์|พันธุ์หญ้า|เมล็ดพันธุ์|คลุมหน้าดิน|ฟาง/u,
    subjectSpecific: true,
  },
  {
    id: "aeration",
    label: "ปั๊มลม/ให้อากาศในบ่อ",
    reason: "เพิ่มออกซิเจนในบ่อหรือถังเลี้ยงสัตว์น้ำ",
    checkBeforeBuy: ["กำลังลมหรือขนาดบ่อ/ถังที่รองรับตามที่ร้านระบุ", "ใช้ไฟบ้าน แบตเตอรี่สำรอง หรือไฟ DC", "จำนวนหัวทรายหรือสายลมที่ให้มา"],
    include: /ปั๊มลม|ปั้มลม|ปั๊มออกซิเจน|ปั้มออกซิเจน|ปั๊มเพิ่มออกซิเจน|เพิ่มออกซิเจน|ออกซิเจนตู้ปลา|ออกซิเจนบ่อ|หัวทราย|เครื่องตีน้ำ|ใบพัดตีน้ำ|ให้อากาศ/u,
  },
  {
    id: "water-test",
    label: "ชุดตรวจคุณภาพน้ำ",
    reason: "ใช้ตรวจค่าน้ำเบื้องต้นก่อนปรับการจัดการบ่อหรือสารละลาย",
    checkBeforeBuy: ["ค่าที่วัดได้ (pH TDS EC ออกซิเจน) ตรงกับที่ต้องการติดตาม", "ต้องคาลิเบรตหรือเปลี่ยนน้ำยาบ่อยแค่ไหน"],
    include: /ชุดตรวจ(?:น้ำ|คุณภาพน้ำ|แอมโมเนีย|ไนไตรท์|ออกซิเจน)|ชุดทดสอบ(?:น้ำ|แอมโมเนีย)|แถบทดสอบ|ชุดแถบ|tds|ec\s*meter|ปากกาวัด|เครื่องวัด(?:ค่า)?\s*(?:ph|พีเอช).*น้ำ/iu,
    exclude: /วัดดิน|เครื่องวัดดิน|ดิน\s*ec|ec\s*ดิน|soil/iu,
  },
  {
    id: "pond",
    label: "บ่อผ้าใบ/กระชัง",
    reason: "ใช้เป็นบ่อหรือกระชังเลี้ยงสัตว์น้ำในพื้นที่จำกัด แยกกักหรืออนุบาลได้",
    include: /บ่อผ้าใบ|กระชัง|ผ้าใบปูบ่อ|พลาสติกปูบ่อ|ตาข่าย.*(?:เลี้ยง\s*)?(?:กุ้ง|ปลาดุก|กบ)/u,
    exclude: /ตกปลา|ภาพวาด|โปสเตอร์|ดักปลา/u,
  },
  {
    id: "fishing-gear",
    label: "สวิง/อุปกรณ์จับสัตว์น้ำ",
    reason: "ใช้ตัก คัดขนาด หรือย้ายสัตว์น้ำในบ่อ",
    include: /สวิง|อวน|แห(?:\s|$|จับ)|ไซดัก|ลอบดัก|ตาข่ายจับ|มุ้งดักปลา|ตาข่ายดักปลา/u,
    exclude: /ปลูกผัก|ไม้เลื้อย|ค้าง|ล้อมไก่|ตกปลา|เหยื่อ|แมลง|นก|กันแดด|ผลไม้/u,
  },
  {
    id: "soil-meter",
    label: "เครื่องวัดดิน",
    reason: "ใช้ตรวจความชื้นหรือค่า pH ดินเบื้องต้นก่อนตัดสินใจใส่ปุ๋ยหรือรดน้ำ",
    checkBeforeBuy: ["วัดค่าอะไรได้บ้าง (pH ความชื้น แสง) ตามที่ร้านระบุ", "ใช้ถ่านหรือไม่ต้องใช้ไฟ", "ค่าที่ได้เป็นค่าประมาณ ควรเทียบกับผลตรวจดินจากหน่วยงานเมื่อต้องตัดสินใจใหญ่"],
    include: /เครื่องวัด(?:ดิน|ค่าดิน|ความชื้นดิน|ค่า\s*ph\s*ดิน|ph|พีเอช|คุณภาพดิน)|วัด(?:ค่า)?ดิน|ph\s*tester|วัดค่า\s*ph|soil\s*(?:meter|tester)|ph\s*meter|เซ็นเซอร์ความชื้นดิน/iu,
  },
  {
    id: "water-timer",
    label: "ตัวตั้งเวลารดน้ำ",
    reason: "ตั้งรอบเปิด-ปิดน้ำอัตโนมัติ ลดการลืมรดน้ำ",
    checkBeforeBuy: ["ขนาดเกลียวหรือข้อต่อเข้ากับก๊อก/ท่อที่มี", "ใช้ถ่าน ไฟบ้าน หรือโซลาร์", "แรงดันน้ำขั้นต่ำที่วาล์วต้องการ"],
    include: /ตั้งเวลารดน้ำ|ตั้งเวลา(?:เปิด|ปิด)?น้ำ|ไทม์เมอร์รดน้ำ|timer.*(?:รดน้ำ|water)|วาล์วตั้งเวลา/iu,
  },
  {
    id: "drip",
    label: "อุปกรณ์น้ำหยด",
    reason: "ส่งน้ำตรงโคนต้น ประหยัดน้ำกว่าการรดทั่วแปลง",
    include: /น้ำหยด|หัวหยด|เทปน้ำหยด|ท่อหยด|dripper|drip/iu,
    exclude: /เมล็ด|น้ำปลา|เครื่องสำอาง|ดรอปเปอร์/u,
    checkBeforeBuy: ["ขนาดท่อเมนและข้อต่อ (มม./นิ้ว) ให้เข้ากับระบบเดิม", "อัตราน้ำต่อหัวหรือระยะห่างรูหยด", "ควรมีกรองน้ำก่อนเข้าระบบ เพราะรูหยดอุดตันง่าย"],
  },
  {
    id: "sprinkler",
    label: "สปริงเกลอร์/หัวพ่นหมอก",
    reason: "กระจายน้ำเป็นวงหรือละอองสำหรับแปลงผัก สนาม และโรงเรือน",
    checkBeforeBuy: ["ขนาดเกลียวหรือท่อที่ต่อ", "รัศมีกระจายน้ำและแรงดันที่ต้องใช้", "จำนวนหัวที่ปั๊มเดิมจ่ายน้ำได้พร้อมกัน"],
    include: /สปริงเกลอร์|สปริงเกอร์|สปริงเกิล|หัวพ่นหมอก|พ่นหมอก|มินิสปริง|sprinkler/iu,
  },
  {
    id: "solar",
    label: "อุปกรณ์โซลาร์เซลล์",
    reason: "ใช้ไฟจากแสงอาทิตย์กับปั๊มหรืออุปกรณ์ในแปลงที่ไฟฟ้าเข้าไม่ถึง",
    checkBeforeBuy: ["วัตต์ของปั๊มเทียบกับวัตต์แผงที่ต้องใช้", "แรงดันไฟ DC (12V/24V/48V…) ให้ตรงกันทั้งชุด", "ส่งสูงและปริมาณน้ำต่อชั่วโมงตามที่ร้านระบุ", "มีกล่องควบคุมหรือแผงมาในชุดหรือไม่"],
    include: /โซล่าเซลล์|โซลาร์เซลล์|โซล่าร์|โซลาร์|แผงโซล|solar|พลังงานแสงอาทิตย์/iu,
    exclude: /ไฟถนน|โคมไฟ|ไฟสนาม|ไฟประดับ/u,
  },
  {
    id: "hand-pump",
    label: "ปั๊มมือ/อะไหล่ปั๊มชัก",
    reason: "ใช้สูบน้ำบ่อตื้นด้วยแรงคน หรือเปลี่ยนอะไหล่ปั๊มชักเดิมที่สึก",
    include: /ปั๊มชัก|ปั้มชัก|ปั๊มมือ|ปั้มมือ|ปั๊มบ่อด้วยตนเอง|ปั๊มโยก|ปั้มโยก/u,
    checkBeforeBuy: ["รุ่นหรือขนาดปั๊มชักเดิม เพื่อให้อะไหล่ใส่ได้", "ความลึกน้ำในบ่อที่ปั๊มมือดูดถึงตามที่ร้านระบุ"],
  },
  {
    id: "submersible-pump",
    label: "ปั๊มจุ่ม/ไดโว่",
    reason: "จุ่มลงน้ำเพื่อสูบระบายน้ำขังหรือสูบน้ำจากบ่อขึ้นมาใช้",
    include: /ปั๊มจุ่ม|ปั้มจุ่ม|ไดโว่|ปั๊มแช่|ปั้มแช่|ซับเมิร์ส|ซับเมอร์ส|submersible|ปั๊มน้ำท่วม|ปั๊มระบายน้ำ|ปั๊มน้ำเสีย|ปั๊มดูดโคลน/iu,
    checkBeforeBuy: ["ขนาดท่อออก (นิ้ว) ให้ตรงกับสายที่จะต่อ", "วัตต์และไฟที่ใช้ (220V หรือ DC)", "ใช้กับน้ำสะอาดหรือน้ำมีตะกอน/โคลนได้", "ส่งสูงสูงสุดและปริมาณน้ำต่อชั่วโมงตามที่ร้านระบุ"],
  },
  {
    id: "pump",
    label: "ปั๊มน้ำ",
    reason: "สูบน้ำเข้าระบบรดน้ำหรือย้ายน้ำระหว่างบ่อ",
    include: /ปั๊มน้ำ|ปั้มน้ำ|ปั๊มหอยโข่ง|ปั้มหอยโข่ง|ปั๊มเจ็ท|ปั๊มอัตโนมัติ|ปั๊มสารละลาย|ปั๊มบาดาล|ปั๊มเพิ่มแรงดัน|ปั๊มไดอะแฟรม|ปั๊มชนเครื่อง|ปั๊มเครื่องยนต์/iu,
    exclude: /เครื่องพ่นยา|พ่นยาเกษตร|ถังพ่นยา|ซีลปั๊ม|เพลาปั๊ม|คอนโทรลปั๊ม|ตัวควบคุมปั๊ม/u,
    checkBeforeBuy: ["ขนาดท่อดูด/ท่อส่ง (นิ้ว)", "วัตต์หรือแรงม้า และไฟที่ใช้", "ระยะดูดลึกและส่งสูงเทียบกับจุดที่จะใช้", "ใช้กับน้ำสะอาดหรือน้ำมีตะกอนได้"],
  },
  {
    id: "sprayer",
    label: "เครื่องพ่น/ถังพ่น",
    reason: "ใช้พ่นปุ๋ยน้ำหรือสารตามฉลากให้ทั่วทรงพุ่ม",
    include: /เครื่องพ่น|ถังพ่น|ถังฉีด|หัวฉีดพ่น|หัวพ่นยา|หัวฉีดยา|ท่อพ่นยา|สายฉีดยา|สายพ่นยา|ก้านพ่นยา|ด้ามพ่นยา|กระบอกพ่นยา|สายฉีดพ่น|พ่นละออง|เครื่องหว่าน|ฟ็อกกี้|ฟอกกี้|foggy|sprayer|พ่นยาแบต/iu,
    exclude: /สายชาร์จ|ที่ชาร์จ/u,
    checkBeforeBuy: ["ความจุถังและน้ำหนักเมื่อเติมเต็มสำหรับสะพาย", "ระบบแรงดัน: โยกมือ แบตเตอรี่ หรือเครื่องยนต์", "หัวฉีดและก้านพ่นที่ให้มา และหาอะไหล่ได้หรือไม่", "ใส่ถุงมือ หน้ากาก และอ่านฉลากสารทุกครั้งที่พ่น"],
  },
  {
    id: "water-hose",
    label: "สายยาง/สายส่งน้ำ",
    reason: "ใช้ส่งน้ำจากปั๊มหรือก๊อกไปยังแปลง หรือต่อปั๊มระบายน้ำออกนอกพื้นที่",
    include: /สายส่งน้ำ|สายผ้าใบ|สายผ้าร่ม|สายดูด(?:น้ำ)?|สายพีวีซี|สาย\s*pvc|สายยาง|ม้วนสาย|สายน้ำ(?:\s|$|เกษตร)|ท่อส่งน้ำ|ท่ออ่อน|สายรดน้ำ|ท่อ\s*pe.*ม้วน/iu,
    exclude: /น้ำมัน|กาลักน้ำ|ฉีดยา|พ่นยา|สะพาย|ชาร์จ/u,
    checkBeforeBuy: ["ขนาดเส้นผ่านศูนย์กลาง (นิ้ว/มม.) ให้ตรงกับปากปั๊มหรือข้อต่อ", "ความยาวต่อม้วน", "รับแรงดันได้แค่ไหน และใช้ดูดหรือใช้ส่งน้ำ"],
  },
  {
    id: "pipe-fitting",
    label: "ท่อและข้อต่อระบบน้ำ",
    reason: "ใช้ต่อแนวท่อเมนและท่อแยกของระบบน้ำในแปลง",
    checkBeforeBuy: ["ขนาดท่อ (มม./นิ้ว) และชนิดท่อ PE หรือ PVC ให้ตรงกัน", "แบบสวมอัด เกลียว หรือทากาว"],
    include: /ท่อ\s*pe|ท่อพีอี|ท่อ\s*pvc|ท่อพีวีซี|ข้อต่อ|ต่อตรง|วาล์ว|ท่อเกษตร|ท่อ\s*ldpe|มินิวาล์ว|บอลวาล์ว|กรองน้ำเกษตร|กรองเกษตร|ไส้กรองตะแกรง/iu,
  },
  {
    id: "greenhouse-cover",
    label: "วัสดุโรงเรือนปลูกพืช",
    reason: "ใช้คลุมหรือพรางแสงโรงเรือนและกันแมลงเข้าแปลง",
    checkBeforeBuy: ["เปอร์เซ็นต์พรางแสงหรือขนาดตาข่าย (mesh) ให้เหมาะกับพืช", "ความกว้าง x ความยาวต่อม้วนเทียบกับโครงโรงเรือน"],
    include: /ซาแรน|สแลน|พลาสติกคลุมโรงเรือน|พลาสติกโรงเรือน|มุ้งกันแมลง|ตาข่ายกันแมลง|ผ้าพรางแสง|โรงเรือนปลูก|โรงเรือนสำเร็จรูป|กรีนเฮาส์|greenhouse/iu,
  },
  {
    id: "mulch",
    label: "วัสดุคลุมดิน",
    reason: "คลุมหน้าดินลดวัชพืชและการระเหยของน้ำ",
    include: /พลาสติกคลุม(?:ดิน|แปลง)|ผ้าคลุม(?:ดิน|วัชพืช)|คลุมวัชพืช|วัสดุคลุมดิน|ผ้าคลุมหญ้า|คลุมหน้าดิน/u,
  },
  {
    id: "hydroponic",
    label: "ชุดปลูกผักไฮโดรโปนิกส์",
    reason: "ชุดรางหรือกล่องปลูกผักไร้ดิน สำหรับพื้นที่จำกัดหรือในโรงเรือน",
    include: /ไฮโดรโปนิกส์|ไฮโดรโปนิค|hydroponic|รางปลูกผัก|กล่องปลูกผัก|กระบะปลูกผัก|ผักน้ำนิ่ง|กล่องปลูกไฮโดร/iu,
  },
  {
    id: "pest-trap",
    label: "กับดักแมลง",
    reason: "ใช้ติดตามและดักแมลงศัตรูพืชแบบไม่ใช้สาร",
    include: /กับดักแมลง|กาวดักแมลง|กับดักกาว|แผ่นกาวเหนียว|กาวเหนียวดัก|ดักแมลงวันทอง|กับดักด้วง|ฟีโรโมน|แผ่นกาวดัก/u,
    exclude: /หนู/u,
  },
  {
    id: "farm-ppe",
    label: "อุปกรณ์ป้องกันขณะทำงาน",
    reason: "ป้องกันมือ เท้า และผิวหนังระหว่างพ่นสารหรือทำงานในแปลง",
    include: /รองเท้าบูท|บูทยาง|บูทกันน้ำ|บูทนา|ชุดกันสารเคมี|หน้ากากกันสาร|หน้ากากป้องกันสาร|แว่นตานิรภัย/u,
    exclude: /แฟชั่น|สุภาพสตรี|ผู้หญิง/u,
  },
  {
    id: "grass-cutter",
    label: "เครื่องตัดหญ้า/อะไหล่",
    reason: "ใช้ตัดหญ้าและวัชพืชระหว่างแถวปลูกหรือรอบแปลง",
    include: /ตัดหญ้า|ใบบังหญ้า|lawn\s*mower|เล็มหญ้า|ใบมีดวงเดือน/iu,
    exclude: /กรรไกร/u,
    checkBeforeBuy: ["รุ่นเครื่องและขนาดแกน/เกลียวที่อะไหล่ใส่ได้", "ใบมีดหรือเอ็นเหมาะกับหญ้าอ่อนหรือวัชพืชแข็ง", "สวมแว่นและรองเท้าหุ้มส้นขณะตัด"],
  },
  {
    id: "pruning-tool",
    label: "กรรไกร/เลื่อยตัดแต่งกิ่ง",
    reason: "ใช้ตัดแต่งกิ่ง ทรงพุ่ม และเก็บผลไม้",
    include: /กรรไกรตัดกิ่ง|กรรไกรแต่งกิ่ง|กรรไกรตัดแต่ง|เลื่อยตัดกิ่ง|เลื่อยกิ่ง|ตัดแต่งกิ่ง|คีมตัดกิ่ง|กรรไกร(?:ตัด|แต่ง|ทำสวน|ทําสวน|เก็บผลไม้|สวน|ดอกไม้|ไม้ผล)|pruning/iu,
    exclude: /ปกเสื้อ|โรงสี|ทำคลอด|ทําคลอด|ตัดเหล็ก|สังกะสี/u,
    checkBeforeBuy: ["ขนาดกิ่งที่ตัดได้ (มม.) ตามที่ร้านระบุ", "ด้ามสั้นหรือด้ามยาวตามความสูงของต้น", "เช็ดใบมีดหลังใช้ เพื่อลดการแพร่เชื้อระหว่างต้น"],
  },
  {
    id: "growing-media",
    label: "ดินปลูก/วัสดุปลูก",
    reason: "ดินผสมพร้อมใช้สำหรับปลูกลงกระถาง ถุง หรือกระบะ",
    include: /ดินปลูก|ดินพร้อมปลูก|ดินผสม|ดินแคคตัส|ดินหมัก|ดินถุง|ดินปรุง|วัสดุปลูก|ดิน\s*420|ดินใบก้ามปู/u,
    exclude: /เครื่องวัด|วัดดิน/u,
    checkBeforeBuy: ["เหมาะกับพืชแบบไหน (ไม้อวบน้ำ ผัก ไม้ดอก)", "น้ำหนักหรือปริมาตรต่อถุง", "ส่วนผสมหลักตามที่ร้านระบุ และมีปุ๋ยผสมอยู่แล้วหรือไม่"],
  },
  {
    id: "seedling-supply",
    label: "อุปกรณ์เพาะกล้า",
    reason: "ใช้เพาะเมล็ดและอนุบาลกล้าก่อนย้ายลงแปลง",
    checkBeforeBuy: ["จำนวนหลุมหรือขนาดถาด/ถุงต่อแพ็ก", "เนื้อพลาสติกใช้ซ้ำได้หรือใช้ครั้งเดียว"],
    include: /ถาดเพาะ|ถาดปลูก|ถาดไดโซะ|เพาะต้นอ่อน|ถุงเพาะ|ถุงดำ|กระถาง|พีทมอส|พีชมอส|วัสดุเพาะ|ขุยมะพร้าว|กาบมะพร้าว|แกลบ|ดินเพาะ|เพอร์ไลท์|เวอร์มิคูไลท์/u,
  },
  {
    id: "hand-tool",
    label: "เครื่องมือทำสวน",
    reason: "เครื่องมือมือสำหรับเตรียมดิน พรวน ตัดแต่ง และเก็บเกี่ยว",
    checkBeforeBuy: ["วัสดุใบมีดและด้ามตามที่ร้านระบุ", "ขนาดและน้ำหนักเหมาะกับงานและแรงมือ"],
    include: /จอบ|เสียม|พลั่ว|คันขุด|ช้อนพรวน|ส้อมพรวน|พรวนดิน|กรรไกรตัดกิ่ง|กรรไกรแต่งกิ่ง|เลื่อยตัดกิ่ง|คราด|มีดตัดยาง|มีดกรีด|ถุงมือ(?:ทำสวน|ทำงาน|เกษตร)?|กรรไกร(?:ตัด|แต่ง|ทำสวน|ทําสวน|เก็บผลไม้)|ที่สอยผลไม้|สอยผลไม้|เคียว|ตัดแต่งกิ่ง|มีดตัดผลไม้|มีดตัดกล้วย/u,
    exclude: /ปกเสื้อ|โรงสี|ทำคลอด|ทําคลอด/u,
  },
  {
    id: "measuring-tool",
    label: "อุปกรณ์วัดระยะ/พื้นที่",
    reason: "ใช้วัดระยะปลูกและขนาดแปลงให้ตรงกับที่คำนวณ",
    include: /ตลับเมตร|เทปวัด|สายวัด(?:ที่ดิน|ระยะ)|ล้อวัดระยะ|เครื่องวัดระยะ|วัดพื้นที่|เทปวัดที่/u,
  },
  {
    id: "biocontrol",
    label: "ชีวภัณฑ์",
    reason: "ทางเลือกชีวภัณฑ์ที่มีทะเบียน ใช้ตามอัตราบนฉลากเท่านั้น",
    include: /บาซิลลัส|ไตรโคเดอร์มา|บิวเวอเรีย|เมตาไรเซียม|ชีวภัณฑ์|bacillus|trichoderma/iu,
  },
  {
    id: "mushroom-spawn",
    label: "ก้อนเชื้อเห็ด",
    reason: "ก้อนเชื้อพร้อมเปิดดอกสำหรับเริ่มเพาะเห็ด",
    include: /ก้อนเชื้อ|เชื้อเห็ด|ก้อนเห็ด|หัวเชื้อเห็ด|ชุดเพาะเห็ด|ตะกร้าเพาะเห็ด/u,
    subjectSpecific: true,
  },
  {
    id: "fertilizer",
    label: "ปุ๋ย/ธาตุอาหารพืช",
    reason: "ปัจจัยการผลิตด้านธาตุอาหาร ตรวจสูตรและอัตราใช้บนฉลากก่อนซื้อ",
    checkBeforeBuy: ["สูตรหรือธาตุอาหารบนฉลากตรงกับระยะของพืช", "เลขทะเบียนปุ๋ยบนฉลาก", "อัตราใช้ตามฉลาก ไม่ใส่เกิน"],
    include: /ปุ๋ย|ฮิวมิค|ฮิวมิก|แม่ปุ๋ย|ธาตุอาหาร|มูลไส้เดือน|ขี้ไส้เดือน|มูลวัว|ขี้วัว|โดโลไมท์|ปูนขาว|ยิปซัม|ร็อคฟอสเฟต/u,
    exclude: /ข้าวสาร|ข้าวหอมมะลิออ|ปลูกเอง\s*บรรจุ|ตะกร้าใส่ปุ๋ย|กระปุกใส่ปุ๋ย|ที่ใส่ปุ๋ย|อุปกรณ์ปลูก|เครื่องหยอด/u,
    subjectSpecific: true,
  },
  {
    id: "seed",
    label: "เมล็ดพันธุ์/ต้นพันธุ์",
    reason: "เมล็ดหรือต้นพันธุ์ของพืชที่กำลังวางแผนปลูก ตรวจวันบรรจุและอัตรางอกบนซอง",
    checkBeforeBuy: ["ชื่อพันธุ์และฤดูปลูกที่เหมาะ", "วันบรรจุหรือวันหมดอายุบนซอง", "จำนวนเมล็ดหรือน้ำหนักต่อซอง"],
    include: /เมล็ดพันธุ์|เมล็ด|ต้นพันธุ์|กิ่งพันธุ์|กิ่งตอน|กิ่งทาบ|ทาบกิ่ง|ชำกิ่ง|ต้นกล้า|หน่อพันธุ์|เหง้าพันธุ์|ท่อนพันธุ์|หัวพันธุ์|ลูกเพาะ|พันธุ์/u,
    exclude: /ถาด|กระถาง|ไดโซะ|เครื่องพ่น|ไข่เชื้อ|ลูกไก่|ลูกปลา|ลูกกุ้ง|พ่อแม่พันธุ์|ลูกสุกร|ลูกหมู|ลูกเป็ด/u,
    subjectSpecific: true,
  },
  {
    id: "book",
    label: "หนังสือ/คู่มือเกษตร",
    reason: "คู่มืออ่านประกอบสำหรับหัวข้อเดียวกับที่กำลังศึกษา",
    include: /หนังสือ|คู่มือ/u,
    subjectSpecific: true,
  },
];

// Names that are never farm products regardless of other words in them.
const NON_FARM =
  /ชั่งทอง|เครื่องชั่งทอง|เครื่อชั่งทอง|ชั่งเพชร|เครื่องประดับ|สายเคเบิล|เครือข่าย|ไฟเบอร์|loyverse|\bpos\b|เสื้อยืด|เสื้อผ้า|อาหารสุนัข|อาหารแมว|สุนัข|แมว|แฮมสเตอร์|สัตว์เลี้ยง|เครื่องสำอาง|บัญชีวัด|โมเดล|ฟิกเกอร์|โปสเตอร์|ภาพวาด|touch\s*detective/iu;

// Subjects (crops/animals) used for subject-specific types. Longer, more
// specific names first so "ไก่ไข่" is recognised before "ไก่".
const SUBJECTS: readonly string[] = [
  "ข้าวหอมมะลิ", "ข้าวเหนียว", "ข้าวโพดหวาน", "ข้าวโพดเลี้ยงสัตว์", "ข้าวโพด", "ข้าว",
  "มันสำปะหลัง", "อ้อย", "ยางพารา", "ปาล์ม", "ถั่วเหลือง", "ถั่วลิสง", "ถั่วเขียว", "ถั่วฝักยาว",
  "ทุเรียน", "มังคุด", "เงาะ", "ลำไย", "ลิ้นจี่", "มะม่วง", "มะพร้าว", "มะนาว", "ส้มโอ", "ส้ม",
  "กล้วย", "มะละกอ", "สับปะรด", "แตงโม", "เมล่อน", "แคนตาลูป", "แตงกวา", "ฟักทอง", "มะเขือเทศ",
  "มะเขือ", "พริก", "กะเพรา", "โหระพา", "ผักบุ้ง", "คะน้า", "กวางตุ้ง", "ผักกาด", "ผักสลัด", "สลัด",
  "ผักชี", "ต้นหอม", "กระเทียม", "หอมแดง", "ขิง", "ตะไคร้", "กระชาย", "อะโวคาโด", "กาแฟ",
  "โกโก้", "มะขาม", "ฝรั่ง", "ชมพู่", "สตรอเบอร์รี่", "องุ่น", "กัญชง", "หน่อไม้", "ไผ่",
  "เห็ดนางฟ้า", "เห็ดฟาง", "เห็ดนางรม", "เห็ด",
  "ไก่ไข่", "ไก่เนื้อ", "ไก่บ้าน", "ไก่ชน", "ไก่", "เป็ด", "ห่าน", "นกกระทา", "สุกร", "หมู",
  "วัวนม", "โคนม", "วัวเนื้อ", "โคเนื้อ", "วัว", "แพะ", "แกะ", "กระบือ", "ควาย",
  "ปลานิล", "ปลาดุก", "ปลาทับทิม", "ปลาหมอ", "ปลาช่อน", "ปลา", "กุ้งขาว", "กุ้งก้ามกราม", "กุ้ง",
  "กบ", "หอยขม", "หอยโข่ง", "หอย", "ปูนา", "ปูม้า", "จิ้งหรีด", "ผึ้ง", "ไส้เดือน",
];

// "บลู" so "ปลูกบลูเบอร์รี่" does not read as "กบ".
const FALSE_SUBJECT_WORDS = /ปลาย|ไมโคร|ข้าวของ|กบฏ|หอยทาก|ผักบุ้งจีนใบไผ่|บลู/gu;

const ANIMAL_KEYS = new Set([
  "ไก่", "เป็ด", "ห่าน", "นกกระทา", "หมู", "วัว", "แพะ", "แกะ", "ควาย", "ปลา", "กุ้ง", "กบ", "หอย",
  "ปูนา", "ปูม้า", "จิ้งหรีด", "ผึ้ง", "ไส้เดือน",
]);

// Animal subjects collapse to a family so "อาหารไก่ไข่" counts for a "ไก่" context.
const SUBJECT_FAMILY: Readonly<Record<string, string>> = {
  ไก่ไข่: "ไก่", ไก่เนื้อ: "ไก่", ไก่บ้าน: "ไก่", ไก่ชน: "ไก่",
  สุกร: "หมู", วัวนม: "วัว", โคนม: "วัว", วัวเนื้อ: "วัว", โคเนื้อ: "วัว", โค: "วัว",
  กระบือ: "ควาย", ปลานิล: "ปลา", ปลาดุก: "ปลา", ปลาทับทิม: "ปลา", ปลาหมอ: "ปลา", ปลาช่อน: "ปลา",
  กุ้งขาว: "กุ้ง", กุ้งก้ามกราม: "กุ้ง", หอยขม: "หอย", หอยโข่ง: "หอย",
  ข้าวหอมมะลิ: "ข้าว", ข้าวเหนียว: "ข้าว", ข้าวโพดหวาน: "ข้าวโพด", ข้าวโพดเลี้ยงสัตว์: "ข้าวโพด",
  เห็ดนางฟ้า: "เห็ด", เห็ดฟาง: "เห็ด", เห็ดนางรม: "เห็ด", ผักสลัด: "สลัด",
  เมล่อน: "เมล่อน", แคนตาลูป: "เมล่อน",
};

/** Extracts crop/animal subjects from free text, longest match first, no overlaps. */
export function extractSubjects(text: string): string[] {
  // Strip common words that merely contain a subject ("ปลาย" ⊃ "ปลา", "ไมโคร" ⊃ "โค").
  let rest = text.replace(FALSE_SUBJECT_WORDS, " ");
  const found: string[] = [];
  for (const subject of SUBJECTS) {
    if (rest.includes(subject)) {
      found.push(subject);
      rest = rest.split(subject).join(" ");
    }
  }
  return found;
}

function subjectKeys(subjects: string[]): Set<string> {
  const keys = new Set<string>();
  for (const s of subjects) {
    keys.add(s);
    keys.add(SUBJECT_FAMILY[s] ?? s);
  }
  return keys;
}

/** True for listings that are never farm products (gold scales, network cable, pet food…). */
export function isNonFarmProduct(product: Pick<Product, "name">): boolean {
  return NON_FARM.test(product.name) || LIVE_ANIMAL.test(product.name);
}

// Live animals and hatching eggs are never recommended (shipping welfare and
// quality cannot be judged from a listing).
const LIVE_ANIMAL = /ไข่เชื้อ|ไข่เชืิ้อ|ไข่ฟัก|ไข่มีเชื้อ|สัตว์มีชีวิต|ตัวเป็นๆ|ลูกไก่\s*(?:มีชีวิต|พันธุ์)/u;

export type ClassifiedProduct = { type: ProductTypeId; rule: ProductTypeRule } | null;

/** Classifies a product by its name. Returns null for non-farm or unrecognised products. */
export function classifyProduct(product: Pick<Product, "name">): ClassifiedProduct {
  const name = product.name;
  if (NON_FARM.test(name) || LIVE_ANIMAL.test(name)) return null;
  for (const rule of TYPE_RULES) {
    if (rule.include.test(name) && !rule.exclude?.test(name)) return { type: rule.id, rule };
  }
  return null;
}

// ─── Contexts ────────────────────────────────────────────────

export type RecommendationContext = {
  /** Product types in priority order (first = most relevant). */
  types: readonly ProductTypeId[];
  /** Crop/animal subjects the page is about; gates subject-specific types. */
  subjects?: readonly string[];
};

const FARM_BUSINESS: ProductTypeId[] = ["account-book", "produce-scale", "planner-board", "plot-label"];
const WATER: ProductTypeId[] = ["drip", "sprinkler", "pipe-fitting", "water-hose", "pump", "water-timer", "solar"];
const FLOOD: ProductTypeId[] = ["submersible-pump", "water-hose", "flood-barrier", "flood-bag"];
const POULTRY: ProductTypeId[] = ["feeder", "drinker", "egg-handling", "animal-housing", "animal-feed", "farm-sanitation", "produce-scale"];
const LIVESTOCK: ProductTypeId[] = ["feeder", "drinker", "animal-feed", "animal-housing", "farm-sanitation", "produce-scale"];
const AQUA: ProductTypeId[] = ["aeration", "water-test", "pond", "fishing-gear", "animal-feed", "submersible-pump", "produce-scale"];
const PLANTING: ProductTypeId[] = ["seed", "seedling-supply", "growing-media", "fertilizer", "plot-label", "hand-tool", "drip", "mulch", "soil-meter"];

/**
 * Tool slug (or placement key) → context. Keys match app/tools/<slug>.
 * Tools have no crop/animal subject, so subject-specific types (seed,
 * fertilizer, animal-feed, book, mushroom-spawn) are left out here: they only
 * appear on article pages that name the crop or animal. Shared lists such as
 * PLANTING may still contain them; they are simply skipped without subjects.
 */
export const TOOL_CONTEXTS: Readonly<Record<string, RecommendationContext>> = {
  "farm-record": { types: ["account-book", "plot-label", "produce-scale", "planner-board"] },
  "plant-cost": { types: ["seedling-supply", "growing-media", "measuring-tool", "drip", "account-book"] },
  "animal-cost": { types: ["feeder", "drinker", "produce-scale", "account-book"] },
  "farm-break-even-calculator": { types: FARM_BUSINESS },
  "farm-income-calculator": { types: FARM_BUSINESS },
  "minimum-selling-price": { types: ["produce-scale", "product-label", "packaging", "account-book"] },
  "egg-farm-profit-calculator": { types: ["egg-handling", "feeder", "drinker", "animal-housing", "animal-feed"], subjects: ["ไก่ไข่"] },
  "fcr-calculator": { types: ["produce-scale", "feeder", "drinker", "account-book"] },
  "livestock-feed-cost-calculator": { types: ["feeder", "produce-scale", "drinker"] },
  "crop-yield-calculator": { types: ["produce-scale", "seedling-supply", "drip"] },
  "fertilizer-calculator": { types: ["produce-scale", "soil-meter", "sprayer"] },
  "fertilizer-cost-comparison": { types: ["produce-scale", "soil-meter", "sprayer"] },
  "irrigation-calculator": { types: WATER },
  "pump-size-calculator": { types: ["pump", "submersible-pump", "pipe-fitting", "water-hose", "solar", "drip", "sprinkler"] },
  "solar-pump-calculator": { types: ["solar", "pump", "pipe-fitting", "water-hose", "water-timer"] },
  "land-area-converter": { types: ["measuring-tool", "plot-label"] },
  "plant-spacing-calculator": { types: ["measuring-tool", "plot-label", "seedling-supply", "drip"] },
  "seed-rate-calculator": { types: ["seedling-supply", "produce-scale", "measuring-tool"] },
  "gap-readiness-check": { types: ["account-book", "plot-label", "farm-sanitation", "hand-tool", "pruning-tool", "produce-scale"] },
  "farm-planner:plants": { types: PLANTING },
  "farm-planner:animals": { types: LIVESTOCK },
  "farm-planner:fishery": { types: AQUA },
  "farm-planner:mixed-farming": { types: ["account-book", "drip", "feeder", "seedling-supply", "aeration", "plot-label"] },
  "starter-kits": { types: PLANTING },
};

// Homepage showcase: broadly useful equipment, one card per type.
export const HOME_CONTEXT: RecommendationContext = {
  types: ["drip", "sprinkler", "sprayer", "seedling-supply", "pruning-tool", "produce-scale", "hand-tool", "feeder", "aeration", "soil-meter", "account-book"],
};

// Article topic signals → product types. Checked against title + focus keyword
// + subcategory; every matching rule contributes, earlier matches rank higher.
const TOPIC_RULES: ReadonlyArray<{ test: RegExp; types: readonly ProductTypeId[] }> = [
  { test: /น้ำท่วม|ระบายน้ำ|น้ำขัง|น้ำหลาก|อุทกภัย|หนีน้ำ/u, types: FLOOD },
  { test: /ไก่ไข่|ไข่ไก่|นกกระทา|เป็ดไข่/u, types: POULTRY },
  { test: /ไก่(?!ไข่)|เป็ด|ห่าน/u, types: ["feeder", "drinker", "animal-housing", "animal-feed", "farm-sanitation"] },
  { test: /หมู|สุกร|วัว|โค(?:เนื้อ|นม|ขุน)|แพะ|แกะ|กระบือ|ควาย|ปศุสัตว์/u, types: LIVESTOCK },
  { test: /กุ้ง|ปลา|กบ|หอย|ปู(?:นา|ม้า|ทะเล)|บ่อ(?!ย|ไส้เดือน)|ประมง|สัตว์น้ำ/u, types: AQUA },
  { test: /หญ้าเนเปียร์|อัดฟาง|หญ้าแห้ง|อัดเม็ด|ผสมอาหารสัตว์|อาหารหยาบ|หญ้าหมัก/u, types: LIVESTOCK },
  { test: /ผึ้ง|ชันโรง/u, types: ["beekeeping"] },
  // Product-led topics: the article's own machine or kit ranks first.
  { test: /แปรรูป|อบแห้ง|ตู้อบ|เครื่องอบ|ตากแห้ง|กล้วยตาก|กล้วยฉาบ|ข้าวเกรียบ|ผลไม้แห้ง|น้ำมันมะพร้าว|\bvco\b/iu, types: ["food-dryer", "packaging", "product-label", "produce-scale"] },
  { test: /หยอดเมล็ด|เครื่องหยอด|รถหยอด|นาหยอด/u, types: ["seed-drill", "seedling-supply"] },
  { test: /ย่อยกิ่ง|ย่อยเศษ|สับย่อย|เศษกิ่ง|ใบไม้แห้ง|ไม่เผา|ลดการเผา/u, types: ["shredder", "pruning-tool", "grass-cutter"] },
  { test: /กล้องวงจรปิด|กล้อง(?:ดู|ติด|เฝ้า)|cctv|ลักขโมย|ขโมย/iu, types: ["farm-camera", "solar"] },
  { test: /ถังเก็บน้ำ|กักเก็บน้ำ|เก็บน้ำฝน|น้ำฝน|สระเก็บน้ำ|ขุดสระ|สำรองน้ำ/u, types: ["water-tank", "pump", "water-hose", "pipe-fitting"] },
  { test: /เครื่องชั่ง|ชั่งน้ำหนัก|ตาชั่ง|คัด(?:แยก)?ขนาด|คัดผลไม้|คัดเกรด/u, types: ["produce-scale", "packaging", "account-book"] },
  { test: /เครื่องวัด|\bec\b|\btds\b|คลอโรฟิลล์|spad|ความชื้นดิน/iu, types: ["soil-meter", "water-test"] },
  { test: /อากาศหนาว|หน้าหนาว|ฤดูหนาว|น้ำค้างแข็ง|แม่คะนิ้ง|ลมหนาว/u, types: ["greenhouse-cover", "mulch"] },
  { test: /อินเวอร์เตอร์|แบตเตอรี่|แสงอาทิตย์|พลังงานทดแทน/u, types: ["solar"] },
  { test: /qr\s*code|คิวอาร์|ตรวจสอบย้อนกลับ|ย้อนกลับได้/iu, types: ["product-label", "account-book"] },
  { test: /ตารางวา|กี่งาน|ไร่ละ|วัดพื้นที่|คำนวณพื้นที่|ระยะปลูก/u, types: ["measuring-tool", "plot-label"] },
  { test: /ผลผลิตต่อไร่|ได้กี่ตัน|ได้กี่กิโล|ผลผลิตเฉลี่ย|ประเมินผลผลิต|ผลผลิตตกต่ำ/u, types: ["produce-scale", "account-book"] },
  { test: /เกษตรผสมผสาน|ผสมผสาน|โคก\s*หนอง\s*นา|ทฤษฎีใหม่|วนเกษตร|ฟาร์มวันหยุด|ตารางงาน|แรงงานฟาร์ม|วางผัง|แผนผัง/u, types: ["account-book", "planner-board", "drip", "seedling-supply", "hand-tool", "plot-label"] },
  { test: /ให้น้ำอัตโนมัติ|ระบบให้น้ำ|การให้น้ำ/u, types: WATER },
  // Specific water topics first so the article's own product type leads.
  { test: /โซลาร์|โซล่า/u, types: ["solar", "pump", "submersible-pump", "water-hose"] },
  { test: /ปั๊ม|ปั้ม|สูบน้ำ/u, types: ["pump", "submersible-pump", "water-hose", "pipe-fitting"] },
  { test: /ตั้งเวลา|ไทม์เมอร์|timer|รดน้ำอัตโนมัติ|วาล์ว.*อัตโนมัติ/iu, types: ["water-timer", "sprinkler", "drip", "pipe-fitting"] },
  { test: /สปริงเกลอร์|สปริงเกอร์|มินิสปริง/u, types: ["sprinkler", "pipe-fitting", "water-timer", "pump"] },
  { test: /น้ำหยด|สปริงเกลอร์|พ่นหมอก|ระบบน้ำ|ระบบรดน้ำ|รดน้ำ|ชลประทาน|ท่อ\s*pe|ปั๊ม|ปั้ม|บาดาล/iu, types: WATER },
  { test: /ภัยแล้ง|สูบน้ำ|ดึงน้ำ|น้ำบาดาล|บ่อบาดาล/u, types: ["pump", "submersible-pump", "water-hose", "hand-pump"] },
  { test: /โรงเรือน(?!ไก่|สัตว์|หมู|สุกร)|กรีนเฮาส์|ซาแรน|สแลน|มุ้งกันแมลง/u, types: ["greenhouse-cover", "drip", "sprinkler", "water-timer", "hydroponic", "pest-trap"] },
  { test: /ไฮโดร|ปลูกผักไร้ดิน/u, types: ["hydroponic", "water-test", "seedling-supply"] },
  { test: /โดรน/u, types: ["drone-part", "sprayer"] },
  { test: /พ่นยา|พ่นปุ๋ย|ฉีดพ่น|พ่นทางใบ|เครื่องพ่น|ถังพ่น|พ่นสาร/u, types: ["sprayer", "farm-ppe", "fertilizer"] },
  { test: /ดินปลูก|วัสดุปลูก|ปลูกในกระถาง|ปลูกลงกระถาง|ไม้กระถาง|ปลูกผักในถุง|แคคตัส|ไม้อวบน้ำ/u, types: ["growing-media", "seedling-supply"] },
  { test: /น้ำหมัก|\bem\b|อีเอ็ม|ชีวภาพ|ชีวภัณฑ์/iu, types: ["fertilizer", "biocontrol", "sprayer"] },
  { test: /ธาตุ(?:รอง|เสริม)|โบรอน|สังกะสี|แมกนีเซียม|แคลเซียม|ซิลิกา|เถ้าแกลบ|ขาดธาตุ/u, types: ["fertilizer", "soil-meter", "sprayer"] },
  { test: /ปุ๋ย|ธาตุอาหาร|ดิน|ค่า\s*ph|พีเอช/iu, types: ["soil-meter", "fertilizer", "hand-tool", "mulch"] },
  { test: /ตัดแต่งกิ่ง|ตัดกิ่ง|แต่งกิ่ง|ทรงพุ่ม|ตัดแต่งทรง|เก็บเกี่ยวผลไม้/u, types: ["pruning-tool", "hand-tool"] },
  { test: /ตัดหญ้า|กำจัดวัชพืช|วัชพืช/u, types: ["grass-cutter", "mulch", "hand-tool", "farm-ppe"] },
  { test: /คลุมดิน/u, types: ["mulch", "hand-tool"] },
  { test: /หว่านปุ๋ย|หว่านเมล็ด|นาหว่าน/u, types: ["sprayer"] },
  { test: /เพาะกล้า|เพาะเมล็ด|ปลูก|เมล็ดพันธุ์|กิ่งพันธุ์/u, types: PLANTING },
  { test: /เห็ด/u, types: ["mushroom-spawn", "sprinkler", "water-timer"] },
  { test: /บัญชี|รายรับ|รายจ่าย|ต้นทุน|กำไร|จุดคุ้มทุน|บันทึก/u, types: FARM_BUSINESS },
  { test: /ราคาขาย|ขายผลผลิต|ตลาด|แพ็ก|บรรจุ|ฉลาก|แบรนด์/u, types: ["product-label", "packaging", "produce-scale"] },
  { test: /gap|มาตรฐาน|ออร์แกนิก|อินทรีย์/iu, types: ["account-book", "plot-label", "farm-sanitation"] },
  { test: /โรค|แมลง|ศัตรูพืช|เชื้อรา/u, types: ["pest-trap", "biocontrol", "sprayer", "farm-ppe"] },
  // Named pests/diseases. Never bare "ไร" (matches ไร่).
  { test: /เพลี้ย|หนอน(?!แมลงวัน)|ไร(?:แดง|ขาว|สี่ขา)|ราแป้ง|ราดำ|ราสนิม|แอนแทรคโนส|ใบไหม้|ใบด่าง|ใบจุด|รากเน่า|โคนเน่า|ผลเน่า|ยางไหล|ไวรัส|ไตรโคเดอร์มา|บิวเวอเรีย|เมตาไรเซียม|บาซิลลัส/u, types: ["pest-trap", "biocontrol", "sprayer", "farm-ppe"] },
];

// Plant-care fallback: an article that names a crop but matched no topic rule
// still gets general crop-care gear (subject-gated types filter by that crop).
const PLANT_CARE: ProductTypeId[] = ["fertilizer", "pruning-tool", "hand-tool", "sprayer", "soil-meter", "seed"];
// Market, policy and news pages name crops without any buying intent.
const NO_CARE_INTENT = /ขาย|ราคา|ส่งออก|ส่งจีน|ตลาด|ประกัน|มาตรการ|ชดเชย|สัญญา|โรงงาน|สหกรณ์|นโยบาย|วงเงิน|ทะเบียน|ใบอนุญาต|ข่าว|ภาษี|สินเชื่อ|แคดเมียม|สารตกค้าง/u;

/** Builds an article context from its text. Returns null when no topic is recognised. */
export function articleContext(text: string): RecommendationContext | null {
  const types: ProductTypeId[] = [];
  const clean = text.replace(FALSE_SUBJECT_WORDS, " ");
  for (const rule of TOPIC_RULES) {
    if (!rule.test.test(clean)) continue;
    for (const t of rule.types) if (!types.includes(t)) types.push(t);
  }
  const subjects = extractSubjects(text);
  if (types.length === 0) {
    if (NO_CARE_INTENT.test(clean) || !subjects.some((s) => !ANIMAL_KEYS.has(s))) return null;
    types.push(...PLANT_CARE);
  }
  return { types, subjects };
}

// ─── Scoring ─────────────────────────────────────────────────

export type Recommendation = {
  product: Product;
  type: ProductTypeId;
  typeLabel: string;
  reason: string;
  checkBeforeBuy: readonly string[];
  score: number;
};

/**
 * Scores every product against the context and returns at most `max`
 * relevant products, at most `perType` per product type, best first.
 * Deterministic: ties keep catalog order.
 */
export function recommendProducts(
  products: readonly Product[],
  context: RecommendationContext,
  opts: { max?: number; perType?: number; excludeIds?: Iterable<string> } = {},
): Recommendation[] {
  const max = Math.max(0, opts.max ?? 4);
  const perType = Math.max(1, opts.perType ?? 2);
  const exclude = new Set(opts.excludeIds ?? []);
  const contextKeys = subjectKeys([...(context.subjects ?? [])]);
  const typeCount = context.types.length;

  const scored: Recommendation[] = [];
  products.forEach((product) => {
    if (product.status !== "active" || exclude.has(product.id)) return;
    const classified = classifyProduct(product);
    if (!classified) return;
    const rank = context.types.indexOf(classified.type);
    if (rank < 0) return;

    const productSubjects = extractSubjects(product.name);
    const productKeys = subjectKeys(productSubjects);
    const shared = [...productKeys].filter((k) => contextKeys.has(k)).length;

    if (classified.rule.subjectSpecific) {
      // Seeds/fertiliser sets/feed/books for a different crop or animal are irrelevant.
      if (shared === 0) return;
    } else {
      // Equipment branded for another animal (e.g. a bird feeder on a pig page) is skipped.
      const productAnimals = [...productKeys].filter((k) => ANIMAL_KEYS.has(k));
      const contextAnimals = [...contextKeys].filter((k) => ANIMAL_KEYS.has(k));
      if (productAnimals.length > 0 && contextAnimals.length > 0 && shared === 0) return;
    }

    const score = (typeCount - rank) * 10 + shared * 4 - nameNoise(product.name);
    scored.push({
      product,
      type: classified.type,
      typeLabel: classified.rule.label,
      reason: classified.rule.reason,
      checkBeforeBuy: classified.rule.checkBeforeBuy ?? [],
      score,
    });
  });

  // Stable sort keeps catalog order for equal scores.
  scored.sort((a, b) => b.score - a.score);

  const perTypeUsed = new Map<ProductTypeId, number>();
  const seenNames = new Set<string>();
  const result: Recommendation[] = [];
  for (const rec of scored) {
    if (result.length >= max) break;
    const used = perTypeUsed.get(rec.type) ?? 0;
    if (used >= perType) continue;
    const nameKey = productCardName(rec.product).slice(0, 24);
    if (seenNames.has(nameKey)) continue; // near-identical listings from different shops
    perTypeUsed.set(rec.type, used + 1);
    seenNames.add(nameKey);
    result.push(rec);
  }
  return result;
}

// Small penalty for spammy marketplace titles so cleaner listings rank first.
function nameNoise(name: string): number {
  let noise = 0;
  if (name.length > 110) noise += 2;
  if (/[!！]{2,}|🔥|ส่งฟรี|พร้อมส่ง|ราคาถูก|ขายดี|ถูกที่สุด/u.test(name)) noise += 2;
  return noise;
}

// ─── Display ─────────────────────────────────────────────────

const CARD_NAME_MAX = 60;

/**
 * Readable card title derived from the raw marketplace name: strips emoji,
 * bracketed promo text and sales filler, drops repeated words, and cuts at a
 * word boundary. The stored product name is not changed.
 */
export function productCardName(
  product: Pick<Product, "name"> & { shopeeId?: string | null },
  maxLength = CARD_NAME_MAX,
): string {
  const override = productDisplayTitleOverride(product);
  if (override) return override;
  const cleaned = product.name
    .replace(/[\p{Extended_Pictographic}️​]/gu, " ")
    .replace(/[\[(【][^\])】]*(?:ซื้อ|แถม|เเถม|ลด|ส่ง|โปร|ราคา)[^\])】]*[\])】]/giu, " ")
    .replace(/(?:พร้อมส่ง|ส่งฟรี|ส่งไว|ของแท้|ราคาถูก(?:ที่สุด)?|ถูกที่สุด|ขายดี|สินค้าขายดี(?:ในประเทศ)?|สไตล์ชีวิต|สินค้าใหม่|ใหม่ล่าสุด|มีหน้าร้าน|รับประกัน\S*|ใช้ง่ายสต๊อกแน่น)/gu, " ")
    .replace(/[#*_|]+/g, " ")
    .replace(/[!！]+/g, " ")
    .replace(/\s*-\s*(?=-)/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const seen = new Set<string>();
  const words = cleaned.split(" ").filter((word) => {
    const key = word.toLocaleLowerCase("th-TH");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const text = words.join(" ").replace(/^[-–,\s]+|[-–,\s]+$/g, "") || product.name.trim();
  if (text.length <= maxLength) return text;
  const slice = text.slice(0, maxLength - 1);
  const lastSpace = slice.lastIndexOf(" ");
  if (lastSpace >= Math.floor(maxLength * 0.55)) return `${slice.slice(0, lastSpace).trimEnd()}…`;
  return `${cutAtWordBoundary(text, maxLength - 1).trimEnd()}…`;
}

// Thai has few spaces; cut on a dictionary word boundary so the ellipsis never
// splits a syllable from its vowel or tone marks.
function cutAtWordBoundary(text: string, limit: number): string {
  let end = 0;
  try {
    const segmenter = new Intl.Segmenter("th", { granularity: "word" });
    for (const { index, segment } of segmenter.segment(text)) {
      if (index + segment.length > limit) break;
      end = index + segment.length;
    }
  } catch {
    end = 0;
  }
  if (end >= Math.floor(limit * 0.55)) return text.slice(0, end);
  // Fallback: never end on a combining mark.
  let cut = limit;
  while (cut > 0 && /\p{M}/u.test(text[cut] ?? "")) cut -= 1;
  return text.slice(0, cut);
}

// ─── Article placement ───────────────────────────────────────

/**
 * Per-article product picks set by an admin. Entries are Shopee product IDs;
 * a leading "-" excludes that product from the automatic matches instead.
 * Example: ["40157757589", "-25576750371"].
 */
export function parseArticleProductPicks(raw: unknown): { include: string[]; exclude: Set<string> } {
  const include: string[] = [];
  const exclude = new Set<string>();
  if (!Array.isArray(raw)) return { include, exclude };
  for (const entry of raw) {
    const value = String(entry ?? "").trim();
    if (/^-\d+$/.test(value)) exclude.add(value.slice(1));
    else if (/^\d+$/.test(value) && !include.includes(value)) include.push(value);
  }
  return { include, exclude };
}

/** Recommendation shape for a product an admin picked by hand. */
export function curatedRecommendation(product: Product): Recommendation {
  const classified = classifyProduct(product);
  return {
    product,
    type: classified?.type ?? ("curated" as ProductTypeId),
    typeLabel: classified?.rule.label ?? "",
    reason: classified?.rule.reason ?? "",
    checkBeforeBuy: classified?.rule.checkBeforeBuy ?? [],
    score: 0,
  };
}

export const ARTICLE_RECS_MIN = 2;
export const ARTICLE_RECS_MAX = 4;

/**
 * Rule-based products for an article: 2–4 items, one per product type first,
 * two per type only when the topic has a single fitting type. Returns [] when
 * fewer than two products genuinely fit, so the block is hidden instead of
 * padded. Excluded Shopee IDs and already-shown products are skipped.
 */
export function articleRecommendations(
  products: readonly Product[],
  context: RecommendationContext | null,
  opts: { exclude?: ReadonlySet<string>; already?: readonly Recommendation[] } = {},
): Recommendation[] {
  const already = opts.already ?? [];
  const room = ARTICLE_RECS_MAX - already.length;
  if (!context || room <= 0) return [];
  const pool = opts.exclude?.size
    ? products.filter((p) => !p.shopeeId || !opts.exclude?.has(p.shopeeId))
    : products;
  const excludeIds = already.map((r) => r.product.id);
  let recs = recommendProducts(pool, context, { max: room, perType: 1, excludeIds });
  if (already.length + recs.length < ARTICLE_RECS_MIN) {
    recs = recommendProducts(pool, context, { max: room, perType: 2, excludeIds });
  }
  if (already.length + recs.length < ARTICLE_RECS_MIN) return [];
  return recs;
}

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
};

// Order matters: the first matching rule is the product's primary type, so the
// more specific rules sit above the broader ones they overlap with.
const TYPE_RULES: readonly ProductTypeRule[] = [
  {
    id: "drone-part",
    label: "อะไหล่โดรนเกษตร",
    reason: "อุปกรณ์เสริมสำหรับผู้ใช้โดรนพ่นสารหรือหว่านปุ๋ย",
    include: /อะไหล่โดรน|โดรน.*(?:สายชาร์จ|ใบพัด|แบตเตอรี่|หัวฉีด|มอเตอร์|ถังน้ำยา|ตู้ชาร์จ)|(?:สายชาร์จ|ใบพัด|แบตเตอรี่|หัวฉีด|มอเตอร์|ตู้ชาร์จ).*โดรน/u,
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
    include: /รางอาหาร|ถังอาหาร(?:ไก่|สัตว์|นก|เป็ด)|ที่ให้อาหาร|กระบะอาหาร|ถาดอาหาร(?:ไก่|สัตว์)/u,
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
    include: /ปั๊มลม|ปั้มลม|ปั๊มออกซิเจน|ปั้มออกซิเจน|หัวทราย|เครื่องตีน้ำ|ใบพัดตีน้ำ|ให้อากาศ/u,
  },
  {
    id: "water-test",
    label: "ชุดตรวจคุณภาพน้ำ",
    reason: "ใช้ตรวจค่าน้ำเบื้องต้นก่อนปรับการจัดการบ่อหรือสารละลาย",
    include: /ชุดตรวจ(?:น้ำ|คุณภาพน้ำ|แอมโมเนีย|ไนไตรท์|ออกซิเจน)|ชุดทดสอบ(?:น้ำ|แอมโมเนีย)|แถบทดสอบ|ชุดแถบ|tds|ec\s*meter|ปากกาวัด|เครื่องวัด(?:ค่า)?\s*(?:ph|พีเอช).*น้ำ/iu,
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
    include: /เครื่องวัด(?:ดิน|ค่าดิน|ความชื้นดิน|ค่า\s*ph\s*ดิน|ph|พีเอช)|วัดค่า\s*ph|soil\s*(?:meter|tester)|ph\s*meter|เซ็นเซอร์ความชื้นดิน/iu,
  },
  {
    id: "water-timer",
    label: "ตัวตั้งเวลารดน้ำ",
    reason: "ตั้งรอบเปิด-ปิดน้ำอัตโนมัติ ลดการลืมรดน้ำ",
    include: /ตั้งเวลารดน้ำ|ตั้งเวลา(?:เปิด|ปิด)?น้ำ|ไทม์เมอร์รดน้ำ|timer.*(?:รดน้ำ|water)|วาล์วตั้งเวลา/iu,
  },
  {
    id: "drip",
    label: "อุปกรณ์น้ำหยด",
    reason: "ส่งน้ำตรงโคนต้น ประหยัดน้ำกว่าการรดทั่วแปลง",
    include: /น้ำหยด|หัวหยด|เทปน้ำหยด|ท่อหยด|dripper|drip/iu,
  },
  {
    id: "sprinkler",
    label: "สปริงเกลอร์/หัวพ่นหมอก",
    reason: "กระจายน้ำเป็นวงหรือละอองสำหรับแปลงผัก สนาม และโรงเรือน",
    include: /สปริงเกลอร์|สปริงเกอร์|สปริงเกิล|หัวพ่นหมอก|พ่นหมอก|มินิสปริง|sprinkler/iu,
  },
  {
    id: "solar",
    label: "อุปกรณ์โซลาร์เซลล์",
    reason: "ใช้ไฟจากแสงอาทิตย์กับปั๊มหรืออุปกรณ์ในแปลงที่ไฟฟ้าเข้าไม่ถึง",
    include: /โซล่าเซลล์|โซลาร์เซลล์|โซล่าร์|แผงโซล|solar/iu,
    exclude: /ไฟถนน|โคมไฟ|ไฟสนาม|ไฟประดับ/u,
  },
  {
    id: "pump",
    label: "ปั๊มน้ำ",
    reason: "สูบน้ำเข้าระบบรดน้ำหรือย้ายน้ำระหว่างบ่อ",
    include: /ปั๊มน้ำ|ปั้มน้ำ|ปั๊มจุ่ม|ปั้มจุ่ม|ไดโว่|ปั๊มแช่|ปั๊มหอยโข่ง|ซับเมิร์ส|submersible/iu,
  },
  {
    id: "pipe-fitting",
    label: "ท่อและข้อต่อระบบน้ำ",
    reason: "ใช้ต่อแนวท่อเมนและท่อแยกของระบบน้ำในแปลง",
    include: /ท่อ\s*pe|ท่อพีอี|ท่อ\s*pvc|ท่อพีวีซี|ข้อต่อ|วาล์ว|สายยาง|ท่อเกษตร|ท่อ\s*ldpe|มินิวาล์ว|บอลวาล์ว|กรองน้ำเกษตร|กรองเกษตร|ไส้กรองตะแกรง/iu,
  },
  {
    id: "sprayer",
    label: "เครื่องพ่น/ถังพ่น",
    reason: "ใช้พ่นปุ๋ยน้ำหรือสารตามฉลากให้ทั่วทรงพุ่ม",
    include: /เครื่องพ่น|ถังพ่น|ถังฉีด|หัวฉีดพ่น|หัวพ่นยา|ฟ็อกกี้|ฟอกกี้|foggy|sprayer|พ่นยาแบต/iu,
    exclude: /สายชาร์จ|ที่ชาร์จ/u,
  },
  {
    id: "greenhouse-cover",
    label: "วัสดุโรงเรือนปลูกพืช",
    reason: "ใช้คลุมหรือพรางแสงโรงเรือนและกันแมลงเข้าแปลง",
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
    id: "seedling-supply",
    label: "อุปกรณ์เพาะกล้า",
    reason: "ใช้เพาะเมล็ดและอนุบาลกล้าก่อนย้ายลงแปลง",
    include: /ถาดเพาะ|ถุงเพาะ|ถุงดำ|กระถาง|พีทมอส|พีชมอส|วัสดุเพาะ|ขุยมะพร้าว|กาบมะพร้าว|แกลบ|ดินเพาะ|เพอร์ไลท์|เวอร์มิคูไลท์/u,
  },
  {
    id: "hand-tool",
    label: "เครื่องมือทำสวน",
    reason: "เครื่องมือมือสำหรับเตรียมดิน พรวน ตัดแต่ง และเก็บเกี่ยว",
    include: /จอบ|เสียม|พลั่ว|ช้อนพรวน|ส้อมพรวน|พรวนดิน|กรรไกรตัดกิ่ง|กรรไกรแต่งกิ่ง|เลื่อยตัดกิ่ง|คราด|มีดตัดยาง|มีดกรีด|ถุงมือ(?:ทำสวน|ทำงาน|เกษตร)?|กรรไกร(?:ตัด|แต่ง|ทำสวน|ทําสวน|เก็บผลไม้)|ที่สอยผลไม้|สอยผลไม้|เคียว|ตัดแต่งกิ่ง|มีดตัดผลไม้|มีดตัดกล้วย/u,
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
    include: /ปุ๋ย|ฮิวมิค|ฮิวมิก|แม่ปุ๋ย|ธาตุอาหาร|มูลไส้เดือน|ขี้ไส้เดือน|มูลวัว|ขี้วัว|โดโลไมท์|ปูนขาว|ยิปซัม|ร็อคฟอสเฟต/u,
    exclude: /ข้าวสาร|ข้าวหอมมะลิออ|ปลูกเอง\s*บรรจุ/u,
    subjectSpecific: true,
  },
  {
    id: "seed",
    label: "เมล็ดพันธุ์/ต้นพันธุ์",
    reason: "เมล็ดหรือต้นพันธุ์ของพืชที่กำลังวางแผนปลูก ตรวจวันบรรจุและอัตรางอกบนซอง",
    include: /เมล็ดพันธุ์|เมล็ด|ต้นพันธุ์|กิ่งพันธุ์|กิ่งตอน|กิ่งทาบ|ทาบกิ่ง|ชำกิ่ง|ต้นกล้า|หน่อพันธุ์|เหง้าพันธุ์|ท่อนพันธุ์|หัวพันธุ์|ลูกเพาะ|พันธุ์/u,
    exclude: /ไข่เชื้อ|ลูกไก่|ลูกปลา|ลูกกุ้ง|พ่อแม่พันธุ์|ลูกสุกร|ลูกหมู|ลูกเป็ด/u,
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

const FALSE_SUBJECT_WORDS = /ปลาย|ไมโคร|ข้าวของ|กบฏ|หอยทาก|ผักบุ้งจีนใบไผ่/gu;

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
const WATER: ProductTypeId[] = ["drip", "sprinkler", "pipe-fitting", "pump", "water-timer", "solar"];
const POULTRY: ProductTypeId[] = ["feeder", "drinker", "egg-handling", "animal-housing", "animal-feed", "farm-sanitation", "produce-scale"];
const LIVESTOCK: ProductTypeId[] = ["feeder", "drinker", "animal-feed", "animal-housing", "farm-sanitation", "produce-scale"];
const AQUA: ProductTypeId[] = ["aeration", "water-test", "pond", "fishing-gear", "animal-feed", "pump", "produce-scale"];
const PLANTING: ProductTypeId[] = ["seed", "seedling-supply", "fertilizer", "plot-label", "hand-tool", "drip", "mulch", "soil-meter"];

/**
 * Tool slug (or placement key) → context. Keys match app/tools/<slug>.
 * Tools have no crop/animal subject, so subject-specific types (seed,
 * fertilizer, animal-feed, book, mushroom-spawn) are left out here: they only
 * appear on article pages that name the crop or animal. Shared lists such as
 * PLANTING may still contain them; they are simply skipped without subjects.
 */
export const TOOL_CONTEXTS: Readonly<Record<string, RecommendationContext>> = {
  "farm-record": { types: ["account-book", "plot-label", "produce-scale", "planner-board"] },
  "plant-cost": { types: ["seedling-supply", "measuring-tool", "drip", "account-book"] },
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
  "pump-size-calculator": { types: ["pump", "pipe-fitting", "solar", "drip", "sprinkler"] },
  "solar-pump-calculator": { types: ["solar", "pump", "pipe-fitting", "water-timer"] },
  "land-area-converter": { types: ["measuring-tool", "plot-label"] },
  "plant-spacing-calculator": { types: ["measuring-tool", "plot-label", "seedling-supply", "drip"] },
  "seed-rate-calculator": { types: ["seedling-supply", "produce-scale", "measuring-tool"] },
  "gap-readiness-check": { types: ["account-book", "plot-label", "farm-sanitation", "hand-tool", "produce-scale"] },
  "farm-planner:plants": { types: PLANTING },
  "farm-planner:animals": { types: LIVESTOCK },
  "farm-planner:fishery": { types: AQUA },
  "farm-planner:mixed-farming": { types: ["account-book", "drip", "feeder", "seedling-supply", "aeration", "plot-label"] },
  "starter-kits": { types: PLANTING },
};

// Homepage showcase: broadly useful equipment, one card per type.
export const HOME_CONTEXT: RecommendationContext = {
  types: ["drip", "sprinkler", "sprayer", "seedling-supply", "produce-scale", "hand-tool", "feeder", "aeration", "soil-meter", "account-book"],
};

// Article topic signals → product types. Checked against title + focus keyword
// + subcategory; every matching rule contributes, earlier matches rank higher.
const TOPIC_RULES: ReadonlyArray<{ test: RegExp; types: readonly ProductTypeId[] }> = [
  { test: /ไก่ไข่|ไข่ไก่|นกกระทา|เป็ดไข่/u, types: POULTRY },
  { test: /ไก่(?!ไข่)|เป็ด|ห่าน/u, types: ["feeder", "drinker", "animal-housing", "animal-feed", "farm-sanitation"] },
  { test: /หมู|สุกร|วัว|โค(?:เนื้อ|นม|ขุน)|แพะ|แกะ|กระบือ|ควาย|ปศุสัตว์/u, types: LIVESTOCK },
  { test: /กุ้ง|ปลา|กบ|หอย|ปู(?:นา|ม้า|ทะเล)|บ่อ(?!ย)|ประมง|สัตว์น้ำ/u, types: AQUA },
  { test: /น้ำหยด|สปริงเกลอร์|พ่นหมอก|ระบบน้ำ|ระบบรดน้ำ|รดน้ำ|ชลประทาน|ท่อ\s*pe|ปั๊ม|ปั้ม|บาดาล/iu, types: WATER },
  { test: /โซลาร์|โซล่า/u, types: ["solar", "pump", "water-timer"] },
  { test: /โรงเรือน(?!ไก่|สัตว์|หมู|สุกร)|กรีนเฮาส์|ซาแรน|สแลน|มุ้งกันแมลง/u, types: ["greenhouse-cover", "drip", "sprinkler", "water-timer", "hydroponic", "pest-trap"] },
  { test: /ไฮโดร|ปลูกผักไร้ดิน/u, types: ["hydroponic", "water-test", "seedling-supply"] },
  { test: /โดรน/u, types: ["drone-part", "sprayer"] },
  { test: /พ่นยา|พ่นปุ๋ย|ฉีดพ่น|พ่นทางใบ|เครื่องพ่น|ถังพ่น|พ่นสาร/u, types: ["sprayer", "farm-ppe", "fertilizer"] },
  { test: /ปุ๋ย|ธาตุอาหาร|ดิน|ค่า\s*ph|พีเอช/iu, types: ["soil-meter", "fertilizer", "hand-tool", "mulch"] },
  { test: /วัชพืช|คลุมดิน/u, types: ["mulch", "hand-tool", "farm-ppe"] },
  { test: /เพาะกล้า|เพาะเมล็ด|ปลูก|เมล็ดพันธุ์|กิ่งพันธุ์/u, types: PLANTING },
  { test: /เห็ด/u, types: ["mushroom-spawn", "sprinkler", "water-timer"] },
  { test: /บัญชี|รายรับ|รายจ่าย|ต้นทุน|กำไร|จุดคุ้มทุน|บันทึก/u, types: FARM_BUSINESS },
  { test: /ราคาขาย|ขายผลผลิต|ตลาด|แพ็ก|บรรจุ|ฉลาก|แบรนด์/u, types: ["product-label", "packaging", "produce-scale"] },
  { test: /gap|มาตรฐาน|ออร์แกนิก|อินทรีย์/iu, types: ["account-book", "plot-label", "farm-sanitation"] },
  { test: /โรค|แมลง|ศัตรูพืช|เชื้อรา/u, types: ["pest-trap", "biocontrol", "sprayer", "farm-ppe"] },
];

/** Builds an article context from its text. Returns null when no topic is recognised. */
export function articleContext(text: string): RecommendationContext | null {
  const types: ProductTypeId[] = [];
  const clean = text.replace(FALSE_SUBJECT_WORDS, " ");
  for (const rule of TOPIC_RULES) {
    if (!rule.test.test(clean)) continue;
    for (const t of rule.types) if (!types.includes(t)) types.push(t);
  }
  if (types.length === 0) return null;
  return { types, subjects: extractSubjects(text) };
}

// ─── Scoring ─────────────────────────────────────────────────

export type Recommendation = {
  product: Product;
  type: ProductTypeId;
  typeLabel: string;
  reason: string;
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
export function productCardName(product: Pick<Product, "name">, maxLength = CARD_NAME_MAX): string {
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

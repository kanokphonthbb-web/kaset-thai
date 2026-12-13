// slug ของหน้า /prices/[product] — AgriProduct.slug ใน DB ยังเป็น null จึงกำหนดจากชื่อ NABC ที่นี่
// (ผูกด้วย nameTh ตรงตัว; สินค้าใหม่ที่ไม่อยู่ในแผนที่นี้จะไม่มีหน้ารายตัว ไม่เดา slug)
export const PRODUCT_SLUGS: Record<string, string> = {
  "กุ้งขาวแวนนาไม ขนาด 50 ตัว/กก.": "white-shrimp-50",
  "กุ้งขาวแวนนาไม ขนาด 60 ตัว/กก.": "white-shrimp-60",
  "กุ้งขาวแวนนาไม ขนาด 70 ตัว/กก.": "white-shrimp-70",
  "กุ้งขาวแวนนาไม ขนาด 80 ตัว/กก.": "white-shrimp-80",
  "ข้าวเปลือกเจ้าหอมมะลิ 105": "hom-mali-paddy-105",
  "ข้าวเปลือกเจ้าพันธุ์สุพรรณบุรี ความชื้น 15%": "suphanburi-paddy-15",
  "ข้าวเปลือกเจ้าพันธุ์สุพรรณบุรี ความชื้น 25%": "suphanburi-paddy-25",
  "ข้าวโพดเลี้ยงสัตว์ ความชื้น 14.5%": "feed-corn-14-5",
  "ข้าวโพดเลี้ยงสัตว์ ความชื้น 30%": "feed-corn-30",
  "ผลปาล์มน้ำมันทั้งทะลาย นน. > 15 กก. ขึ้นไป": "oil-palm-fruit-over-15kg",
  "ผลปาล์มน้ำมันทั้งทะลาย คละ": "oil-palm-fruit-mixed",
  "มะนาว ผลขนาดเล็ก": "lime-small",
  "มะนาว ผลขนาดกลาง": "lime-medium",
  "มะนาว ผลขนาดใหญ่": "lime-large",
  "มะนาว ผลขนาดใหญ่พิเศษ": "lime-extra-large",
  "มะพร้าวผลแห้ง ขนาดเล็ก": "dry-coconut-small",
  "มะพร้าวผลแห้ง ขนาดกลาง": "dry-coconut-medium",
  "มะพร้าวผลแห้ง ขนาดใหญ่": "dry-coconut-large",
  "มะพร้าวผลแห้ง ขนาดคละ": "dry-coconut-mixed",
  "มะพร้าวน้ำหอม": "aromatic-coconut",
  "มันฝรั่งโรงงาน": "industrial-potato",
  "หัวมันสำปะหลังสด (แป้ง 25%)": "cassava-starch-25",
  "หัวมันสำปะหลังสด (แป้ง 30%)": "cassava-starch-30",
  "หัวมันสำปะหลังสด คละ": "cassava-mixed",
  "น้ำยางพาราสด": "fresh-latex",
  "ยางพาราแผ่นดิบ ชั้น 3": "rss3-rubber-sheet",
  "สับปะรดปัตตาเวียส่งโรงงาน": "pineapple-factory",
  "สุกรพันธุ์ผสม น้ำหนัก 100 กก. ขึ้นไป": "hog-over-100kg",
  "ไก่รุ่นพันธุ์เนื้อ": "broiler-chicken",
  "ไข่ไก่ เบอร์ 3": "egg-no3",
  "ไข่ไก่ เบอร์ 4": "egg-no4",
  "ไข่ไก่สด": "egg-fresh",
};

export const slugForName = (nameTh: string): string | null => PRODUCT_SLUGS[nameTh] ?? null;
export const nameForSlug = (slug: string): string | null =>
  Object.entries(PRODUCT_SLUGS).find(([, s]) => s === slug)?.[0] ?? null;

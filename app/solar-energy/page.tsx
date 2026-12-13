import CategoryPage from "@/components/CategoryPage";
import { categoryMeta } from "@/lib/seo";

export const metadata = categoryMeta("solar-energy", "พลังงานแสงอาทิตย์", "โซลาร์เซลล์สำหรับบ้านและฟาร์ม ปั๊มน้ำโซลาร์เซลล์ อินเวอร์เตอร์ แบตเตอรี่ การติดตั้ง ดูแลรักษา และการประเมินความคุ้มค่า");

export default function Page() {
  return (
    <CategoryPage slug="solar-energy" icon="☀️" title="พลังงานแสงอาทิตย์"
      intro="โซลาร์เซลล์สำหรับบ้านและงานเกษตร ตั้งแต่เลือกแผง อินเวอร์เตอร์ แบตเตอรี่ ปั๊มน้ำโซลาร์ ไปจนถึงติดตั้ง ดูแลรักษา และคำนวณความคุ้มค่า"
      topics={["โซลาร์เซลล์ On-Grid Off-Grid Hybrid","แผงโซลาร์และเทคโนโลยีแผง","ปั๊มน้ำโซลาร์เซลล์","อินเวอร์เตอร์และแบตเตอรี่","ติดตั้งและดูแลรักษา","ราคา ความคุ้มค่า และข้อกำหนด"]} />
  );
}

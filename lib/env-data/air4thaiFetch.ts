// Air4Thai raw fetch (no Next APIs, no server-only) — ใช้ได้ทั้งใน Next และสคริปต์ tsx
// ใช้ node:https แทน fetch เพราะเซิร์ฟเวอร์ส่ง chain ผิด ต้องเติม intermediate เอง (ดู air4thaiCerts.ts)
import https from "node:https";
import tls from "node:tls";
import { LE_ROOT_YR_CROSS_PEM, LE_YR1_PEM } from "./air4thaiCerts";
import { parseAirStations, type AirStation } from "./air4thaiParse";

const AIR4THAI_URL = "https://air4thai.pcd.go.th/services/getNewAQI_JSON.php";
const TIMEOUT_MS = 15_000;
const MAX_BYTES = 5 * 1024 * 1024;

// Agent เฉพาะ host นี้: root ปกติของ Node + intermediate สาธารณะของ Let's Encrypt; verification ยังเปิดเต็ม
const air4thaiAgent = new https.Agent({
  ca: [...tls.rootCertificates, LE_YR1_PEM, LE_ROOT_YR_CROSS_PEM],
  keepAlive: false,
});

function getJson(url: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        agent: air4thaiAgent,
        headers: { "User-Agent": "Mozilla/5.0 (kasettakonthai.com)", Accept: "application/json" },
        timeout: TIMEOUT_MS,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`air4thai HTTP ${res.statusCode}`));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            req.destroy(new Error("air4thai response too large"));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch (e) {
            reject(e);
          }
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("air4thai timeout")));
    req.on("error", reject);
  });
}

/** ดึง + parse; throw เมื่อล้มเหลว เพื่อไม่ให้ cache เก็บผลว่าง */
export async function loadStations(): Promise<AirStation[]> {
  const stations = parseAirStations(await getJson(AIR4THAI_URL));
  if (stations.length === 0) throw new Error("air4thai: no stations");
  return stations;
}


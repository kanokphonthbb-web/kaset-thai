// ส่วนข้อมูลสิ่งแวดล้อมในหน้า /weather/[province]: PM2.5 (Air4Thai), ฝนวัดจริง, ระดับน้ำ, น้ำในเขื่อน (ThaiWater)
// server component — รับข้อมูลที่ดึงมาแล้วจากหน้า; ไม่มีข้อมูล = แสดง empty state ไม่แต่งตัวเลข
import { PM25_BANDS, type ProvinceAirView } from "@/lib/env-data/air4thaiParse";
import type { ProvinceEnv } from "@/lib/env-data/service";
import { REGION_LABEL_TH, type ProvinceLocation } from "@/lib/weather/locations";

const EMPTY = "ยังไม่มีข้อมูลจากแหล่งต้นทาง";

const dateFmt = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium" });
const dateTimeFmt = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  dateStyle: "medium",
  timeStyle: "short",
});

/** "YYYY-MM-DD" → วันที่ไทย */
function fmtDate(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00+07:00`);
  return Number.isNaN(d.getTime()) ? ymd : dateFmt.format(d);
}

/** "YYYY-MM-DD HH:mm" (เวลาไทย) → วันที่เวลาไทย */
function fmtDateTime(s: string | null): string | null {
  if (!s) return null;
  const d = new Date(`${s.replace(" ", "T")}:00+07:00`);
  if (Number.isNaN(d.getTime())) return s.length > 10 ? s : fmtDate(s);
  return `${dateTimeFmt.format(d)} น.`;
}

const BAND_STYLE: Record<number, string> = {
  1: "border-sky-400 bg-sky-50",
  2: "border-emerald-400 bg-emerald-50",
  3: "border-yellow-400 bg-yellow-50",
  4: "border-orange-400 bg-orange-50",
  5: "border-red-400 bg-red-50",
};

function Source({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 text-xs text-stone">{children}</p>;
}

function Unavailable() {
  return <p className="card mt-4 text-sm text-stone">{EMPTY}</p>;
}

export default function ProvinceEnvSections({
  province,
  air,
  env,
}: {
  province: ProvinceLocation;
  air: ProvinceAirView | null;
  env: ProvinceEnv | null;
}) {
  const regionLabel = REGION_LABEL_TH[province.region];
  const top = air?.stations[0] ?? null;
  const topBand = top?.pm25.colorId != null ? PM25_BANDS[top.pm25.colorId] : null;

  return (
    <div className="mt-12 space-y-12">
      {/* PM2.5 */}
      <div>
        <h2 className="font-display text-2xl font-bold leading-snug text-ink">คุณภาพอากาศ PM2.5 วันนี้</h2>
        {!air || !top ? (
          <Unavailable />
        ) : (
          <>
            <div
              className={`card mt-4 border-l-4 ${
                top.pm25.colorId != null ? BAND_STYLE[top.pm25.colorId] ?? "" : ""
              }`}
            >
              <p className="text-xs text-stone">
                {air.nearest
                  ? `สถานีตรวจวัดที่ใกล้ที่สุด (จังหวัด${province.nameTh}ไม่มีสถานีที่รายงานค่า PM2.5)`
                  : air.stations.length > 1
                    ? `สถานีที่วัดได้สูงสุดในจังหวัด${province.nameTh} (จาก ${air.stations.length} สถานี)`
                    : `สถานีตรวจวัดในจังหวัด${province.nameTh}`}
              </p>
              <p className="mt-1 text-3xl font-bold text-ink">
                {top.pm25.value} <span className="text-base font-semibold">µg/m³</span>
                {topBand && <span className="ml-3 text-lg font-semibold">{topBand.label}</span>}
              </p>
              <p className="mt-1 text-sm text-ink/90">
                {top.nameTh}
                {top.areaTh ? ` (${top.areaTh})` : ""}
                {air.nearest && air.distanceKm != null
                  ? ` — อยู่ห่างจากตัวเมือง${province.nameTh}ประมาณ ${air.distanceKm} กม.`
                  : ""}
              </p>
              {topBand && <p className="mt-3 text-sm text-ink">คำแนะนำสำหรับงานเกษตร: {topBand.tip}</p>}
            </div>

            {air.stations.length > 1 && (
              <div className="cc-table-wrap mt-4">
                <table>
                  <thead>
                    <tr>
                      <th>สถานี</th>
                      <th>PM2.5 (µg/m³)</th>
                      <th>PM10 (µg/m³)</th>
                      <th>ระดับ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {air.stations.map((s) => (
                      <tr key={s.id}>
                        <td className="font-medium text-ink">{s.nameTh}</td>
                        <td>{s.pm25.value ?? "–"}</td>
                        <td>{s.pm10.value ?? "–"}</td>
                        <td>{s.pm25.colorId != null ? PM25_BANDS[s.pm25.colorId]?.label ?? "–" : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Source>
              แหล่งข้อมูล:{" "}
              <a
                href="https://air4thai.pcd.go.th"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-ink underline decoration-dotted underline-offset-4"
              >
                {air.source}
              </a>
              {air.dataTime ? ` · ข้อมูลเมื่อ ${fmtDateTime(air.dataTime)}` : ""} · ระบบแคชประมาณ 3 ชั่วโมง
            </Source>
          </>
        )}
      </div>

      {/* ฝนวัดจริง */}
      <div>
        <h2 className="font-display text-2xl font-bold leading-snug text-ink">
          ฝนที่วัดได้จริง 24 ชม. (สถานีในจังหวัด)
        </h2>
        {!env?.rain ? (
          <Unavailable />
        ) : (
          <>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="card">
                <p className="text-xs text-stone">สถานีที่วัดได้สูงสุด</p>
                <p className="mt-1 text-2xl font-bold text-ink">{env.rain.data.maxMm.toFixed(1)} มม.</p>
              </div>
              <div className="card">
                <p className="text-xs text-stone">เฉลี่ยทุกสถานี</p>
                <p className="mt-1 text-2xl font-bold text-ink">{env.rain.data.avgMm.toFixed(1)} มม.</p>
              </div>
              <div className="card">
                <p className="text-xs text-stone">สถานีที่มีฝน</p>
                <p className="mt-1 text-2xl font-bold text-ink">
                  {env.rain.data.rainingCount} / {env.rain.data.stationCount}
                </p>
              </div>
            </div>
            {env.rain.data.top.length > 0 ? (
              <div className="cc-table-wrap mt-4">
                <table>
                  <thead>
                    <tr>
                      <th>สถานี</th>
                      <th>อำเภอ / ตำบล</th>
                      <th>ฝน 24 ชม.</th>
                      <th>หน่วยงาน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {env.rain.data.top.map((s, i) => (
                      <tr key={`${s.name}-${i}`}>
                        <td className="font-medium text-ink">{s.name}</td>
                        <td>
                          {[s.amphoe, s.tumbon && `ต.${s.tumbon}`].filter(Boolean).join(" / ") || "–"}
                        </td>
                        <td>{s.mm.toFixed(1)} มม.</td>
                        <td>{s.agency ?? "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-4 text-sm text-stone">ไม่มีสถานีที่วัดฝนได้ใน 24 ชั่วโมงที่ผ่านมา</p>
            )}
            <Source>
              แหล่งข้อมูล: คลังข้อมูลน้ำแห่งชาติ (ThaiWater / สสน.) · วันที่ข้อมูล {fmtDate(env.rain.sourceDate)}
              {env.rain.data.datetime ? ` · สถานีล่าสุดรายงาน ${fmtDateTime(env.rain.data.datetime)}` : ""} · อัปเดตวันละครั้ง
            </Source>
          </>
        )}
      </div>

      {/* ระดับน้ำ */}
      <div>
        <h2 className="font-display text-2xl font-bold leading-snug text-ink">ระดับน้ำ / สถานการณ์น้ำ</h2>
        {!env?.water ? (
          <Unavailable />
        ) : (
          <>
            {env.water.data.alerts.length === 0 ? (
              <p className="card mt-4 text-sm text-ink">
                จากสถานีวัดระดับน้ำ {env.water.data.stationCount} แห่งในจังหวัด{province.nameTh} ไม่พบสถานีที่ระดับน้ำมากหรือล้นตลิ่ง
              </p>
            ) : (
              <>
                <p className="mt-2 text-sm text-stone">
                  พบ {env.water.data.highCount} สถานีที่ระดับน้ำมากหรือล้นตลิ่ง (จากทั้งหมด {env.water.data.stationCount} สถานี)
                  แสดงสูงสุด {env.water.data.alerts.length} แห่ง
                </p>
                <div className="cc-table-wrap mt-4">
                  <table>
                    <thead>
                      <tr>
                        <th>สถานี</th>
                        <th>อำเภอ</th>
                        <th>ลุ่มน้ำ</th>
                        <th>ระดับน้ำ</th>
                        <th>สถานการณ์</th>
                      </tr>
                    </thead>
                    <tbody>
                      {env.water.data.alerts.map((a, i) => (
                        <tr key={`${a.name}-${i}`}>
                          <td className="font-medium text-ink">{a.name}</td>
                          <td>{a.amphoe ?? "–"}</td>
                          <td>{a.basin ?? "–"}</td>
                          <td>{a.storagePercent != null ? `${a.storagePercent.toFixed(0)}% ของความจุลำน้ำ` : "–"}</td>
                          <td className={a.situationLevel >= 5 ? "font-semibold text-coral" : "font-semibold text-ink"}>
                            {a.situationLevel >= 5 ? "ล้นตลิ่ง" : "น้ำมาก"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <Source>
              แหล่งข้อมูล: คลังข้อมูลน้ำแห่งชาติ (ThaiWater / สสน.) · วันที่ข้อมูล {fmtDate(env.water.sourceDate)}
              {env.water.data.datetime ? ` · สถานีล่าสุดรายงาน ${fmtDateTime(env.water.data.datetime)}` : ""} · อัปเดตวันละครั้ง
            </Source>
          </>
        )}
      </div>

      {/* เขื่อน */}
      <div>
        <h2 className="font-display text-2xl font-bold leading-snug text-ink">
          น้ำในเขื่อนใกล้คุณ ({regionLabel})
        </h2>
        {!env || env.dams.length === 0 ? (
          <Unavailable />
        ) : (
          <>
            <div className="cc-table-wrap mt-4">
              <table>
                <thead>
                  <tr>
                    <th>เขื่อน</th>
                    <th>% ความจุ</th>
                    <th>ปริมาณน้ำ (ล้าน ลบ.ม.)</th>
                    <th>ระบาย (ล้าน ลบ.ม.)</th>
                    <th>เทียบ 30 วัน</th>
                    <th>วันที่</th>
                  </tr>
                </thead>
                <tbody>
                  {env.dams.map((d) => {
                    const first = d.history[0];
                    const last = d.history[d.history.length - 1];
                    const delta = d.history.length >= 2 ? last.percent - first.percent : null;
                    return (
                      <tr key={d.id}>
                        <td className="font-medium text-ink">
                          เขื่อน{d.name}
                          <span className="block text-xs font-normal text-stone">
                            {d.provinceTh ? `จ.${d.provinceTh}` : ""}
                            {d.sameProvince ? " · ในจังหวัดนี้" : ""}
                          </span>
                        </td>
                        <td>{d.storagePercent != null ? `${d.storagePercent.toFixed(1)}%` : "–"}</td>
                        <td>{d.storageMcm != null ? d.storageMcm.toFixed(0) : "–"}</td>
                        <td>{d.releasedMcm != null ? d.releasedMcm.toFixed(2) : "–"}</td>
                        <td>
                          {delta != null
                            ? `${delta > 0 ? "+" : ""}${delta.toFixed(1)} จุด% (${fmtDate(first.date)}–${fmtDate(last.date)})`
                            : "–"}
                        </td>
                        <td>{fmtDate(d.date)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Source>
              แหล่งข้อมูล: คลังข้อมูลน้ำแห่งชาติ (ThaiWater / สสน.) รายงานเขื่อนขนาดใหญ่ · อัปเดตวันละครั้ง ·
              ช่อง “เทียบ 30 วัน” แสดงเมื่อระบบสะสมข้อมูลได้อย่างน้อย 2 วัน
            </Source>
          </>
        )}
      </div>
    </div>
  );
}

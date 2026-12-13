import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import { PROVINCES } from "../lib/weather/locations";
import { matchProvinceSlug, matchAirArea, haversineKm, nearestProvince } from "../lib/env-data/locationMatch";
import {
  parseAirStations,
  pickProvinceAir,
  aggregateAirByProvince,
  latestAirDate,
  numOrNull,
} from "../lib/env-data/air4thaiParse";
import { summarizeThaiwater, extractRows } from "../lib/env-data/thaiwater";

const FIX = path.resolve(__dirname, "fixtures/env");
const load = (n: string) => JSON.parse(readFileSync(path.join(FIX, n), "utf8"));

// ── locationMatch ──
test("matchProvinceSlug: all 77 nameTh map to their own slug", () => {
  assert.equal(PROVINCES.length, 77);
  for (const p of PROVINCES) assert.equal(matchProvinceSlug(p.nameTh), p.slug, p.nameTh);
});

test("matchProvinceSlug: prefixes, typos, Bangkok variants", () => {
  assert.equal(matchProvinceSlug("จ.ชุมพร"), "chumphon");
  assert.equal(matchProvinceSlug("จังหวัดเชียงใหม่"), "chiang-mai");
  assert.equal(matchProvinceSlug(" จ. เชียงใหม่ "), "chiang-mai");
  assert.equal(matchProvinceSlug("กรุงเทพฯ"), "bangkok");
  assert.equal(matchProvinceSlug("กรุงเทพ"), "bangkok");
  assert.equal(matchProvinceSlug("กรุงเทพมหานคร"), "bangkok");
  assert.equal(matchProvinceSlug("สวนลุมพินี เขตปทุมวัน"), "bangkok");
  assert.equal(matchProvinceSlug("แขวงคลองกุ่ม เขตบึงกุ่ม"), "bangkok");
  assert.equal(matchProvinceSlug("กาฬสินธ์ุ"), "kalasin");
  assert.equal(matchProvinceSlug("ประจวบคิรีขันธ์"), "prachuap-khiri-khan");
  assert.equal(matchProvinceSlug("พระนครศรีอยุธยา"), "ayutthaya");
  assert.equal(matchProvinceSlug("อยุธยา"), "ayutthaya");
  assert.equal(matchProvinceSlug("นครสวรรค์"), "nakhon-sawan");
});

test("matchProvinceSlug: unknown/empty → null (ไม่ใช่ชื่อไทยที่รู้จัก)", () => {
  assert.equal(matchProvinceSlug(""), null);
  assert.equal(matchProvinceSlug("สาธารณรัฐแห่งสหภาพเมียนมา"), null);
  assert.equal(matchProvinceSlug("จ."), null);
});

test("matchProvinceSlug: nikhahit+sara-aa variant normalizes to sara-am", () => {
  // สระอำ (ำ) ที่เขียนเป็นนิคหิต + สระอา ต้องถูกแปลงกลับก่อนจับคู่
  const bkkWithVariant = "กรุงเทพมหานคร".replace("ำ", "ํา");
  assert.equal(matchProvinceSlug(bkkWithVariant), "bangkok");
});

test("haversineKm / nearestProvince", () => {
  assert.ok(Math.abs(haversineKm(13.75, 100.5, 13.75, 100.5)) < 1e-9);
  const d = haversineKm(13.75, 100.5, 18.79, 98.98); // กรุงเทพ → เชียงใหม่ ~580 กม.
  assert.ok(d > 550 && d < 620, String(d));
  assert.equal(nearestProvince(18.8, 98.99)?.province.slug, "chiang-mai");
  assert.equal(nearestProvince(NaN, 100), null);
});

test("matchAirArea: last comma segment, whole string, nearest fallback", () => {
  assert.equal(matchAirArea("ต.ปากน้ำ อ.เมือง, กระบี่", 8.05, 98.9), "krabi");
  assert.equal(matchAirArea("สวนลุมพินี เขตปทุมวัน", 13.73, 100.54), "bangkok");
  assert.equal(matchAirArea("ที่ไหนสักแห่ง", 18.79, 98.98), "chiang-mai");
});

// ── air4thai ──
test("numOrNull: -1 / empty / negative → null", () => {
  assert.equal(numOrNull("-1"), null);
  assert.equal(numOrNull(""), null);
  assert.equal(numOrNull(undefined), null);
  assert.equal(numOrNull("-999"), null);
  assert.equal(numOrNull("abc"), null);
  assert.equal(numOrNull("22.1"), 22.1);
  assert.equal(numOrNull("0"), 0);
});

test("parseAirStations: fixture parse, -1 → null, province matching", () => {
  const stations = parseAirStations(load("air4thai-sample.json"));
  assert.equal(stations.length, 9);
  const sukhothai = stations.find((s) => s.areaTh.endsWith("สุโขทัย"))!;
  assert.equal(sukhothai.pm25.value, null);
  assert.equal(sukhothai.pm25.colorId, null);
  assert.equal(sukhothai.pm10.value, null);
  const krabi = stations.find((s) => s.areaTh.endsWith("กระบี่"))!;
  assert.equal(krabi.pm25.value, 5.8);
  assert.equal(krabi.pm25.colorId, 1);
  assert.equal(krabi.provinceSlug, "krabi");
  assert.equal(krabi.time, "2026-11-30 11:00");
  assert.equal(stations.find((s) => s.areaTh.endsWith("กาฬสินธ์ุ"))!.provinceSlug, "kalasin");
  assert.equal(stations.find((s) => s.areaTh.endsWith("ประจวบคิรีขันธ์"))!.provinceSlug, "prachuap-khiri-khan");
  assert.equal(stations.find((s) => s.areaTh.endsWith("จ.ชุมพร"))!.provinceSlug, "chumphon");
  assert.equal(stations.filter((s) => s.provinceSlug === "bangkok").length, 2);
});

test("parseAirStations: garbage input → []", () => {
  assert.deepEqual(parseAirStations(null), []);
  assert.deepEqual(parseAirStations({}), []);
  assert.deepEqual(parseAirStations({ stations: "x" }), []);
});

test("pickProvinceAir: in-province sorted desc; no data station skipped; nearest fallback", () => {
  const stations = parseAirStations(load("air4thai-sample.json"));
  const bkk = pickProvinceAir(stations, "bangkok")!;
  assert.equal(bkk.nearest, false);
  assert.equal(bkk.stations.length, 2);
  assert.ok(bkk.stations[0].pm25.value! >= bkk.stations[1].pm25.value!);
  assert.equal(bkk.source, "กรมควบคุมมลพิษ (Air4Thai)");

  // สุโขทัยมีสถานีเดียวแต่ PM2.5 = null → ใช้สถานีใกล้สุดที่มีค่า
  const sk = pickProvinceAir(stations, "sukhothai")!;
  assert.equal(sk.nearest, true);
  assert.ok(sk.distanceKm! > 0);
  assert.notEqual(sk.stations[0].provinceSlug, "sukhothai");
  assert.notEqual(sk.stations[0].pm25.value, null);

  assert.equal(pickProvinceAir([], "bangkok"), null);
  assert.equal(pickProvinceAir(stations, "no-such-province"), null);
});

test("aggregateAirByProvince / latestAirDate", () => {
  const stations = parseAirStations(load("air4thai-sample.json"));
  const agg = aggregateAirByProvince(stations);
  assert.equal(agg["bangkok"].stationCount, 2);
  assert.equal(agg["krabi"].maxPm25, 5.8);
  assert.equal(agg["sukhothai"], undefined);
  assert.equal(latestAirDate(stations), "2026-11-30");
});

// ── thaiwater ──
test("extractRows handles x.data.data, x.data and missing", () => {
  assert.deepEqual(extractRows({ data: { data: [{ a: 1 }] } }), [{ a: 1 }]);
  assert.deepEqual(extractRows({ data: [{ a: 2 }] }), [{ a: 2 }]);
  assert.deepEqual(extractRows(undefined), []);
  assert.deepEqual(extractRows({ data: { result: "x" } }), []);
});

test("summarizeThaiwater: dams compact with province/region", () => {
  const s = summarizeThaiwater(load("thaiwater-sample.json"));
  assert.equal(s.dams.length, 3);
  const lamPao = s.dams.find((d) => d.name === "ลำปาว")!;
  assert.equal(lamPao.provinceSlug, "kalasin");
  assert.equal(lamPao.region, "northeast");
  assert.equal(lamPao.date, "2026-11-30");
  assert.equal(typeof lamPao.storagePercent, "number");
});

test("summarizeThaiwater: rain grouping, invalid values dropped, top sorted", () => {
  const s = summarizeThaiwater(load("thaiwater-sample.json"));
  assert.equal(s.sourceDate, "2026-11-30");
  const sur = s.rainByProvince["surat-thani"];
  // 6 สถานีจริง; 5000 / -1 / null ถูกตัดทิ้ง
  assert.equal(sur.stationCount, 6);
  assert.equal(sur.maxMm, 285.5);
  assert.equal(sur.top.length, 5);
  for (let i = 1; i < sur.top.length; i++) assert.ok(sur.top[i - 1].mm >= sur.top[i].mm);
  assert.ok(!sur.top.some((t) => t.name.startsWith("สถานีเพี้ยน") || t.name.startsWith("สถานีติดลบ")));
  assert.ok(sur.rainingCount <= sur.stationCount);
  assert.ok(sur.avgMm > 0 && sur.avgMm <= sur.maxMm);
  assert.ok(s.rainByProvince["bangkok"]);
  assert.ok(s.rainByProvince["chiang-mai"]);
  // ประเทศอื่นไม่ถูกจับคู่เป็นจังหวัดไทย
  assert.equal(Object.keys(s.rainByProvince).length, 3);
});

test("summarizeThaiwater: water alerts only level 4-5, sorted by level then percent", () => {
  const s = summarizeThaiwater(load("thaiwater-sample.json"));
  const sp = s.waterByProvince["samut-prakan"];
  assert.equal(sp.stationCount, 4);
  assert.equal(sp.highCount, 4);
  assert.equal(sp.alerts.length, 4);
  assert.equal(sp.alerts[0].situationLevel, 5);
  for (let i = 1; i < sp.alerts.length; i++) {
    const a = sp.alerts[i - 1];
    const b = sp.alerts[i];
    assert.ok(a.situationLevel > b.situationLevel || (a.situationLevel === b.situationLevel && (a.storagePercent ?? 0) >= (b.storagePercent ?? 0)));
  }
  const cm = s.waterByProvince["chiang-mai"];
  assert.equal(cm.highCount, 2);
  assert.ok(cm.alerts.every((a) => a.situationLevel >= 4));
});

test("summarizeThaiwater: tolerates empty / odd input without throwing", () => {
  const s = summarizeThaiwater({});
  assert.deepEqual(s.dams, []);
  assert.deepEqual(s.rainByProvince, {});
  assert.deepEqual(s.waterByProvince, {});
  assert.match(s.sourceDate, /^\d{4}-\d{2}-\d{2}$/);
  // รูปแบบ x.data (ไม่มี data.data)
  const alt = summarizeThaiwater({
    rain: {
      data: [
        {
          rain_24h: "12.5",
          rainfall_datetime: "2026-11-30 10:00",
          geocode: { province_name: { th: "ตาก" } },
          station: { tele_station_name: { th: "ทดสอบ" } },
        },
      ],
    },
  });
  assert.equal(alt.rainByProvince["tak"].maxMm, 12.5);
});

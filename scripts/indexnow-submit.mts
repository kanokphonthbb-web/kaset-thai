// IndexNow: ส่ง URL ไป Bing/Yandex (api.indexnow.org). ใช้หลัง deploy เท่านั้น (ไฟล์ key ต้อง live ก่อน)
// usage: npx tsx scripts/indexnow-submit.mts [--live] [--limit N] [--since ISO]
import { readFileSync, readdirSync } from "node:fs";
const HOST = "kasettakonthai.com";
const key = readdirSync("public").find((f) => /^[0-9a-f]{32}\.txt$/.test(f))!.replace(".txt", "");
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : undefined; };
const xml = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
const since = arg("--since") ? Date.parse(arg("--since")!) : 0;
let urls: string[] = [];
for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
  const loc = m[1].match(/<loc>(.*?)<\/loc>/)?.[1]; const lm = m[1].match(/<lastmod>(.*?)<\/lastmod>/)?.[1];
  if (loc && (!since || !lm || Date.parse(lm) >= since)) urls.push(loc);
}
const lim = Number(arg("--limit") || 10000); urls = urls.slice(0, lim);
console.log("key", key, "urls", urls.length);
const live = await fetch(`https://${HOST}/${key}.txt`); console.log("keyfile", live.status);
if (!process.argv.includes("--live")) { console.log("DRY"); process.exit(0); }
if (live.status !== 200) { console.log("keyfile not live, stop"); process.exit(1); }
for (let i = 0; i < urls.length; i += 10000) {
  const r = await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key, keyLocation: `https://${HOST}/${key}.txt`, urlList: urls.slice(i, i + 10000) }) });
  console.log("batch", i, "http", r.status);
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classifyReferrer, normaliseReferrerHost, referrerHostOf, TRAFFIC_SOURCES } from "../lib/traffic/source.ts";

const own = "www.veximtrade.com";
const cases = [
  ["", "direct"], [null, "direct"], ["not a host!", "direct"],
  ["www.veximtrade.com", "internal"], ["veximtrade.com", "internal"], ["media.veximtrade.com", "internal"],
  ["localhost", "internal", "localhost:3000"],
  ["www.google.com", "google"], ["google.com.vn", "google"], ["www.google.co.uk", "google"],
  ["com.google.android.googlequicksearchbox", "google"],
  ["gemini.google.com", "ai"], ["chatgpt.com", "ai"], ["www.perplexity.ai", "ai"],
  ["mail.google.com", "email"], ["outlook.live.com", "email"],
  ["www.bing.com", "search"], ["duckduckgo.com", "search"], ["search.yahoo.co.jp", "search"], ["coccoc.com", "search"],
  ["l.facebook.com", "social"], ["m.facebook.com", "social"], ["zalo.me", "social"], ["www.linkedin.com", "social"],
  ["t.co", "social"], ["www.youtube.com", "social"],
  ["alibaba.com", "other"], ["notgoogle.com", "other"], ["google.evil.example", "other"],
];
for (const [host, want, ownHost = own] of cases) {
  assert.equal(classifyReferrer(host, ownHost), want, `${host} → ${want}`);
}
for (const [, want] of cases) assert.ok(TRAFFIC_SOURCES.includes(want));
assert.equal(normaliseReferrerHost("WWW.Google.COM."), "www.google.com");
assert.equal(referrerHostOf("https://www.google.com/search?q=cashew"), "www.google.com");
assert.equal(referrerHostOf(""), "");
assert.equal(referrerHostOf("garbage"), "");
assert.equal(referrerHostOf("android-app://com.google.android.googlequicksearchbox/"), "com.google.android.googlequicksearchbox");

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const migration = read("supabase/migrations/20270105_traffic_source.sql");
const schema = read("supabase/schema.sql");
for (const sql of [migration, schema]) {
  for (const s of TRAFFIC_SOURCES) assert.ok(sql.includes(`'${s}'`), `source ${s} allowed in SQL`);
  assert.match(sql, /record_traffic_source_view/);
  assert.match(sql, /revoke all on public\.vexim_site_traffic_source_daily from public, anon, authenticated/);
}
assert.match(migration, /grant execute on function public\.record_traffic_source_view\(uuid, text\) to service_role/);
assert.doesNotMatch(migration, /referrer text|ip text|ip_address/i, "chỉ lưu nhóm nguồn");

const supplierRoute = read("app/api/public/traffic/route.ts");
assert.match(supplierRoute, /recordSourceView\(page\.supplierId, classifyReferrer\(parsed\.ref, request\.headers\.get\("host"\)\)\)\.catch/);
const siteRoute = read("app/api/public/site-traffic/route.ts");
assert.match(siteRoute, /recordSourceView\(null, classifyReferrer\(ref, request\.headers\.get\("host"\)\)\)\.catch/);
for (const beacon of ["components/site-traffic-beacon.tsx", "components/supplier-traffic-beacon.tsx"]) {
  assert.match(read(beacon), /ref: sessionReferrerHost\(\)/, `${beacon} gửi tên miền nguồn`);
}
const source = read("lib/traffic/source.ts");
assert.match(source, /landing\.path === here \? String\(landing\.ref \?\? ""\) : location\.hostname/, "trang sau trong phiên là trong sàn");
assert.match(read("lib/supplier-portal/performance.ts"), /supplier_traffic_source_daily/);
assert.match(read("app/supplier/portal/traffic/page.tsx"), /<TrafficSources /);
assert.match(read("app/crm/traffic/page.tsx"), /<SourceCard /);
const i18n = read("lib/i18n/portal/traffic.ts");
for (const s of TRAFFIC_SOURCES) assert.equal((i18n.match(new RegExp(`\\n\\s+${s}: "`, "g")) ?? []).length >= 2, true, `nhãn ${s} vi/en`);

console.log("traffic source ok");

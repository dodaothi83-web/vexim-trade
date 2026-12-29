// node --experimental-strip-types --no-warnings scripts/check-pricing-page.mjs
// Trang bảng giá /pricing: hai ngôn ngữ khớp nhau và đúng bảng giá chủ sàn gửi 29/12/2026.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const { langPageRenderTarget } = await import("../lib/public/lang-page-route.ts");
const { PRICING_COPY: copy } = await import("../lib/i18n/pricing.ts");

assert.equal(langPageRenderTarget("/pricing", new URLSearchParams("lang=vi")), "/pricing/render/vi");
for (const lang of ["en", "vi"]) {
  const t = copy[lang];
  assert.deepEqual(t.services.map((s) => s.price), ["$480", lang === "vi" ? "Miễn phí" : "Free", "$79", "$399", "$199", "$299", "$299"]);
  assert.deepEqual(t.packages.map((p) => p.price), ["$480", "$780", "$1,480"]);
  assert.deepEqual(t.rows.map((r) => r.cells.map(Boolean)), [
    [true, true, true], [true, true, true], [true, true, true],
    [false, true, true], [false, false, true], [false, false, true], [false, false, true], [false, false, true],
  ]);
  // Chủ sàn chốt 29/12/2026: đi lại trong 100 km đã gồm, áp cho kiểm tra nhà máy và kiểm hàng.
  assert.equal(t.services.filter((s) => s.points.some((p) => p.includes("100 km"))).map((s) => s.id).join(), "factory,quality");
  assert.ok(t.travel.includes("100 km") && t.faq[0].a.includes("100 km"));
  assert.doesNotMatch(JSON.stringify(t), /[—–]/, "Không dùng gạch dài");
}
const shape = (v) => Array.isArray(v) ? v.map(shape) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
const noCells = (t) => shape({ ...t, rows: t.rows.map((r) => r.label) });
assert.deepEqual(noCells(copy.vi), noCells(copy.en), "Hai ngôn ngữ cùng cấu trúc");
for (const file of ["app/sitemap.ts", "components/public-header-controls.tsx", "components/platform-legal-strip.tsx", "lib/guides/buyer-pages.ts"])
  assert.match(read(file), /\/pricing/, `${file} dẫn tới bảng giá`);
console.log("✅ /pricing: hai ngôn ngữ, giá và phạm vi gói đúng bảng giá đã chốt.");

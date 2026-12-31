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
  assert.deepEqual(Object.fromEntries(t.services.map((s) => [s.id, s.price])), {
    sourcing: "$480", samples: lang === "vi" ? "Miễn phí" : "Free", factory: "$399", visit: "$199",
    negotiation: "$299", testing: "$79", production: "$299", quality: "$199",
  });
  assert.deepEqual(t.groups.flatMap((s) => s.ids), t.services.map((s) => s.id), "Mỗi dịch vụ nằm trong đúng một bước");
  assert.deepEqual(t.packages.map((p) => p.price), ["$480", "$780", "$1,480"]);
  assert.deepEqual(t.rows.map((r) => r.cells.map(Boolean)), [
    [true, true, true], [true, true, true], [true, true, true],
    [false, true, true], [false, false, true], [false, false, true], [false, false, true], [false, false, true],
  ]);
  // Chủ sàn chốt 29/12/2026: đi lại trong 100 km đã gồm, áp cho kiểm tra nhà máy và kiểm hàng.
  assert.equal(t.services.filter((s) => s.points.some((p) => p.includes("100 km"))).map((s) => s.id).join(), "factory,quality");
  assert.ok(t.travel.includes("100 km") && t.faq[0].a.includes("100 km"));
  // Cam kết của dịch vụ tìm nhà cung cấp, chủ sàn chốt 25/12 và giữ lại 29/12/2026.
  for (const term of lang === "vi" ? ["3 đến 5 nhà cung cấp", "7 ngày làm việc", "Hoàn toàn bộ"] : ["3 to 5 suppliers", "7 business days", "Full refund"])
    assert.ok(t.services[0].points.some((p) => p.includes(term)), `${lang}: thiếu "${term}"`);
  assert.doesNotMatch(JSON.stringify(t), /[—–]/, "Không dùng gạch dài");
}
const shape = (v) => Array.isArray(v) ? v.map(shape) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
const noCells = (t) => shape({ ...t, rows: t.rows.map((r) => r.label) });
assert.deepEqual(noCells(copy.vi), noCells(copy.en), "Hai ngôn ngữ cùng cấu trúc");
for (const file of ["app/sitemap.ts", "components/public-header-controls.tsx", "components/platform-legal-strip.tsx", "lib/guides/buyer-pages.ts"])
  assert.match(read(file), /\/pricing/, `${file} dẫn tới bảng giá`);
// Bảng giá mở trang mới từ form, để người mua không mất nội dung đang nhập.
assert.match(read("app/(public)/rfq/rfq-form.tsx"), /<Link href=\{managedFeesHref\(lang\)\}[^>]*target="_blank"/);
console.log("✅ /pricing: hai ngôn ngữ, giá và phạm vi gói đúng bảng giá đã chốt.");

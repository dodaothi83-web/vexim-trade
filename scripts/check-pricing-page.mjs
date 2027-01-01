// node --experimental-strip-types --no-warnings scripts/check-pricing-page.mjs
// Trang bảng giá /pricing: hai ngôn ngữ khớp nhau và đúng bảng giá chủ sàn gửi 29/12/2026.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const { langPageRenderTarget } = await import("../lib/public/lang-page-route.ts");
const { PRICING_COPY: copy } = await import("../lib/i18n/pricing.ts");

assert.equal(langPageRenderTarget("/pricing", new URLSearchParams("lang=vi")), "/pricing/render/vi");
for (const lang of ["en", "vi"]) {
  const t = copy[lang];
  assert.deepEqual(Object.fromEntries(t.services.map((s) => [s.id, s.price])), {
    factory: "$399", visit: "$199", negotiation: "$299", production: "$299",
    samples: lang === "vi" ? "Miễn phí" : "Free", testing: "$79", quality: "$199",
  });
  assert.deepEqual(t.groups.flatMap((s) => s.ids), t.services.map((s) => s.id), "Mỗi dịch vụ nằm trong đúng một nhóm");
  // Chủ sàn duyệt 01/01/2027: bốn gói, thêm gói $299 cho người đã có nhà cung cấp.
  const packs = Object.fromEntries(t.packages.map((p) => [p.id, p]));
  assert.deepEqual(t.packages.map((p) => [p.id, p.price]), [["choose", "$299"], ["find", "$480"], ["assess", "$780"], ["order", "$1,480"]]);
  assert.deepEqual(t.rows.map((r) => r.cells.map(Boolean)), [
    [true, true, true, true], [false, true, true, true], [true, true, true, true], [true, true, true, true],
    [true, true, true, true], [false, false, true, true],
    [false, false, false, true], [false, false, false, true], [false, false, false, true], [false, false, false, true],
  ]);
  // Mức tiết kiệm ghi trên gói phải đúng với giá mua lẻ.
  const usd = (v) => Number(v.replace(/[$,]/g, ""));
  const single = (...ids) => usd(packs.find.price) + ids.reduce((sum, id) => sum + usd(t.services.find((s) => s.id === id).price), 0);
  assert.ok(packs.assess.save.includes(`$${single("factory") - usd(packs.assess.price)} `));
  assert.ok(packs.order.save.includes(`$${single("factory", "negotiation", "production", "testing", "quality") - usd(packs.order.price)} `));
  // Mỗi nhu cầu dẫn tới một gói hoặc dịch vụ có thật, và mã không trùng nhau vì dùng làm neo trên trang.
  const ids = [...t.packages, ...t.services].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const need of t.needs) assert.ok(ids.includes(need.target), `${lang}: "${need.text}" không có đích`);
  // Chủ sàn chốt 29/12/2026: đi lại trong 100 km đã gồm, áp cho kiểm tra nhà máy và kiểm hàng.
  assert.equal(t.services.filter((s) => s.points.some((p) => p.includes("100 km"))).map((s) => s.id).join(), "factory,quality");
  assert.ok(t.travel.includes("100 km") && t.faq.some((f) => f.a.includes("100 km")));
  // Cam kết của dịch vụ tìm nhà cung cấp, chủ sàn chốt 25/12 và giữ lại 29/12/2026.
  for (const term of lang === "vi" ? ["3 đến 5 nhà cung cấp", "Giao danh sách trong 7 đến 10 ngày làm việc", "Hoàn toàn bộ phí nếu không tìm được ít nhất 2 nhà cung cấp", "không hoàn phí"] : ["3 to 5 suppliers", "within 7 to 10 business days", "Full refund if fewer than 2 suppliers", "no refund"])
    assert.ok(packs.find.points.some((p) => p.includes(term)), `${lang}: thiếu "${term}"`);
  assert.equal(t.selection.length, 4);
  assert.equal(t.steps.length, 4);
  assert.doesNotMatch(JSON.stringify(t), /[—–]/, "Không dùng gạch dài");
}
const shape = (v) => Array.isArray(v) ? v.map(shape) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
const noCells = (t) => shape({ ...t, rows: t.rows.map((r) => r.label) });
assert.deepEqual(noCells(copy.vi), noCells(copy.en), "Hai ngôn ngữ cùng cấu trúc");
for (const file of ["app/sitemap.ts", "components/public-header-controls.tsx", "components/platform-legal-strip.tsx", "lib/guides/buyer-pages.ts"])
  assert.match(read(file), /\/pricing/, `${file} dẫn tới bảng giá`);
// Bảng giá mở trang mới từ form, để người mua không mất nội dung đang nhập.
assert.match(read("app/(public)/rfq/rfq-form.tsx"), /<Link href=\{managedFeesHref\(lang\)\}[^>]*target="_blank"/);
// Nút xem báo cáo mẫu mở đúng tệp có trong public.
const sample = read("app/(public)/pricing/pricing-content.tsx").match(/SAMPLE_REPORT = "([^"]+)"/)?.[1];
assert.ok(sample && existsSync(new URL(`../public${sample}`, import.meta.url)), "Thiếu tệp báo cáo mẫu");
// Quy chế có mục mà bảng giá dẫn tới, và nêu các gói nhà cung cấp đang bán.
const { PLATFORM_RULES_COPY: rules } = await import("../lib/legal/platform-rules-copy.ts");
for (const lang of ["en", "vi"]) {
  assert.ok(rules[lang].sections.some((s) => s.id === "rules-conflicts"), `${lang}: Quy chế thiếu mục xung đột lợi ích`);
  assert.match(JSON.stringify(rules[lang].sections.find((s) => s.id === "rules-fees-and-reports")), /Basic.*Premium.*Pro/);
}
console.log("✅ /pricing: hai ngôn ngữ, giá và phạm vi gói đúng bảng giá đã chốt.");

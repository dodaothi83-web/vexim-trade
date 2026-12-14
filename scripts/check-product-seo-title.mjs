// node --experimental-strip-types --no-warnings scripts/check-product-seo-title.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { productSeoDescription, productSeoTitle, promoWordCount, seoProductName, SEO_DESCRIPTION_MAX } from "../lib/seo/product-title.ts";

const cases = [
  ["Premium Vietnam Natural Brown Cinnamon Sticks 40-45cm - High Quality Dried Cassia Bark Spices Vietseafarm", "Vietseafarm", "Natural Brown Cinnamon Sticks 40-45cm"],
  ["VF Vacuum Fried Mixed Fruit & Veggie Chips Wholesale - Premium Natural Dried Fruit & Vegetable Snack Kim Long OEM", "Kim Long", "VF Vacuum Fried Mixed Fruit & Veggie Chips"],
  ["Raw Cashew Kernels W320, AFI Standard, Binh Phuoc", "Any Co", "Raw Cashew Kernels W320, AFI Standard"],
  ["White Whole Cashew Kernels W180", "TINIMEX", "White Whole Cashew Kernels W180"],
  ["Vietseafarm Roasted Salted Cashew Nuts - Premium Vietnam Cashew", "Vietseafarm", "Roasted Salted Cashew Nuts"],
  ["Premium WW180 White Whole Cashew Nuts - Jumbo Size Organic High Quality", "Phalco", "WW180 White Whole Cashew Nuts"],
];
for (const [name, supplier, want] of cases) {
  assert.equal(seoProductName(name, supplier), want, name);
  const title = productSeoTitle(name, supplier);
  assert.equal(title, `${want} | Vietnam Supplier`);
  assert.ok(title.length <= 65, `${title} ≤ 65 ký tự`);
  assert.doesNotMatch(title, /premium|high quality|wholesale|\boem\b/i, "không còn từ quảng cáo");
}
// Chỉ có từ quảng cáo: không để tiêu đề rỗng.
assert.equal(seoProductName("Premium", "A"), "Premium");
// Tên dài một khối, không dấu ngăn: cắt theo từ, không cắt giữa chữ.
const long = seoProductName("Dried Soursop Slices Natural Sweet Sour Taste No Sugar Added Healthy Snack For Kids And Adults", null);
assert.ok(long.length <= 45 && !/\s$/.test(long) && "Dried Soursop Slices Natural Sweet Sour Taste No Sugar".startsWith(long), long);
// Không có chữ "Vietnam" lặp lại trong tên rút gọn.
assert.equal(seoProductName("Vietnamese Robusta Coffee Beans", null), "Robusta Coffee Beans");
assert.equal(promoWordCount("Premium High Quality Wholesale Vietnam Pepper"), 3);

const description = productSeoDescription({ name: cases[0][0], supplierName: "Vietseafarm", moq: "1 kg", location: "Dak Lak, Vietnam", siteName: "Vexim Trade" });
assert.equal(description, "Natural Brown Cinnamon Sticks 40-45cm - Dried Cassia Bark Spices from Vietseafarm. MOQ 1 kg. Made in Dak Lak, Vietnam. Request a quote on Vexim Trade.");
const crowded = productSeoDescription({ name: "Frozen Durian Monthong Whole Fruit Grade A Ri6 Musang King Style Sweet Creamy Flesh", supplierName: "Mekong Delta Agricultural Products Joint Stock Company", moq: "1 x 40ft reefer container per month", location: "Tien Giang, Vietnam", siteName: "Vexim Trade" });
assert.ok(crowded.length <= SEO_DESCRIPTION_MAX, crowded);
assert.match(crowded, /Request a quote on Vexim Trade\.$/, "lời mời gửi yêu cầu luôn còn");

const page = readFileSync(new URL("../app/(public)/products/[slug]/[productId]/page.tsx", import.meta.url), "utf8");
assert.match(page, /pageTitle\(productSeoTitle\(detail\.card\.name, detail\.card\.supplierName\), \{ brand: false \}\)/);
assert.match(page, /productSeoDescription\(\{/);
console.log("✅ Tiêu đề và mô tả trang sản phẩm: bỏ từ quảng cáo, tên công ty, xuất xứ lặp; ≤ 65 / 160 ký tự; không sửa tên sản phẩm.");

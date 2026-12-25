// node --experimental-strip-types --no-warnings scripts/check-plans-page.mjs
//
// Trang so sánh gói /for-suppliers/plans: hai ngôn ngữ, số liệu lấy từ bảng gói CRM (không chép tay),
// và mọi nơi nhà cung cấp chạm giới hạn gói đều có nút chữ dẫn tới trang.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const { langPageRenderPath, langPageRenderTarget, publicLangPageUrlFor } = await import("../lib/public/lang-page-route.ts");
const { PLANS_PAGE_COPY: copy } = await import("../lib/i18n/plans-page.ts");
const { isExcludedPlanFeature } = await import("../lib/supplier-plans.ts");

assert.equal(langPageRenderTarget("/for-suppliers/plans", new URLSearchParams("lang=vi")), "/for-suppliers/plans/render/vi");
assert.equal(langPageRenderTarget("/for-suppliers/plans", new URLSearchParams()), "/for-suppliers/plans/render/en");
assert.equal(langPageRenderPath("/for-suppliers/plans", "vi"), "/for-suppliers/plans/render/vi");
assert.equal(publicLangPageUrlFor("/for-suppliers/plans/render/vi"), "/for-suppliers/plans?lang=vi");

const shape = (v) => Array.isArray(v) ? v.map(shape) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
assert.deepEqual(shape(copy.vi), shape(copy.en), "Hai ngôn ngữ cùng cấu trúc");
assert.doesNotMatch(JSON.stringify(copy), /₫|\d{3}[.,]\d{3}/, "Giá không viết trong tệp chữ, đọc từ CRM");

const page = read("app/(public)/for-suppliers/plans/plans-content.tsx");
assert.match(page, /await loadPlanCatalog\(\)/, "Đọc bảng gói CRM; lỗi thì không lưu trang giá cũ");
assert.doesNotMatch(page, /readPlanCatalog|DEFAULT_PLAN_CATALOG|searchParams|cookies\(|getSession/);
assert.match(read("app/crm/plans/actions.ts"), /for \(const lang of LANG_PAGE_LANGS\) revalidatePath\(langPageRenderPath\("\/for-suppliers\/plans", lang\)\);/, "Lưu gói trong CRM làm mới trang");
for (const [, file] of page.matchAll(/@\/(public\/images\/plans\/[\w-]+\.webp)/g)) assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);

assert.equal(isExcludedPlanFeature("Không bao gồm (hiển thị trong cẩm nang ngành)"), true);
assert.equal(isExcludedPlanFeature("Không giới hạn số lượng sản phẩm"), false);

for (const file of ["components/supplier-portal/storefront-owner.tsx", "app/supplier/portal/services/service-cards.tsx", "components/products/aplus-editor.tsx",
  "app/supplier/portal/storefront/showcase-editor.tsx", "app/supplier/portal/products/product-storefront.tsx", "app/supplier/portal/board/page.tsx"])
  assert.match(read(file), /<ComparePlansLink /, `${file} có nút chữ so sánh gói`);
assert.match(read("app/(public)/for-suppliers/for-suppliers-content.tsx"), /\/for-suppliers\/plans\?lang=vi/);

console.log("✅ /for-suppliers/plans: hai ngôn ngữ, số liệu từ CRM, nút chữ ở đủ nơi.");

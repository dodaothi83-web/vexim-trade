// node --experimental-strip-types --no-warnings scripts/check-crm-edit-stays-live.mjs
//
// Nhân viên sửa nội dung sản phẩm do Vexim tạo thì sản phẩm vẫn hiển thị và giữ danh mục đã chốt.
// Trước đây lưu xong sản phẩm tự ẩn, phải tick lại "Sẵn sàng gửi người mua".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as tree from "../lib/categories/tree.ts";

const cat = (slug, published = true) => ({ id: slug, slug, name_i18n: { en: slug }, status: published ? "published" : "draft", is_published: published });
let categories, product, inferred, media, translation;
const store = {
  getProduct: async () => product,
  listCategories: async () => categories,
  getCategoryBySlug: async (slug) => categories.find((c) => c.slug === slug) ?? null,
  getSupplier: async () => ({ id: "s", requested_category_slugs: ["cinnamon", "star-anise"] }),
  listSupplierCategories: async () => [],
  listProductsBySupplier: async () => [product],
  listMedia: async () => [],
  updateSupplierProductIfState: async (_id, _sid, _expected, input) => (product = { ...product, ...input }),
};
const mocks = {
  "next/cache": { revalidatePath() {} },
  "@/lib/public/revalidate-public": { revalidatePublicCatalog() {}, revalidateProductEdit() {} },
  "@/lib/crm/badges": { refreshCrmBadges() {} },
  "@/lib/db": { getStore: () => store },
  "@/lib/auth/session": { guard: async () => null },
  "@/lib/auth/supplier-access": { productGate: async () => null, supplierGate: async () => null },
  "@/lib/product-attributes": { saveProductAttributes: (_c, _raw, previous = {}) => ({ ...previous }) },
  "@/lib/products/product-description": { sanitizeProductDescriptionForSave: (s) => s ?? "", sanitizeProductDescriptionHtml: (s) => s ?? "" },
  "@/lib/products/grade-pricing": { applyLeadTimeToSpecs: (s) => s },
  "@/lib/products/product-extras": { productExtrasFromPayload: () => ({}), productExtrasFromForm: () => ({}) },
  "@/lib/public/category-assignment": {
    assignProductCategory: () => categories.find((c) => c.slug === inferred) ?? null,
    assignSupplierCategories: () => ({ slugs: ["cinnamon"], ids: [] }),
  },
  "@/lib/public/display-name": { isPlaceholderDisplayName: () => false },
  "@/lib/categories/tree": tree,
  "@/lib/media/readiness": { productReadiness: () => ({ ready: media, message: "Cần ảnh." }) },
  "@/lib/ai/translate-content": { productTranslationState: () => ({ current: false }) },
  "@/lib/ai/product-translation-service": { ensureProductEnglishTranslation: async () => ({ status: translation }) },
};
const actions = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../app/actions.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: actions, console, Date, process, require: (key) => mocks[key] ?? {} });

function reset(patch = {}) {
  categories = [cat("cinnamon"), cat("star-anise")];
  inferred = "cinnamon"; media = true; translation = "translated";
  product = { id: "p", supplier_id: "s", name: "Quế điếu", spec: "20 cm", description: "Cũ", description_detail: null, specs: {},
    category: "cinnamon", reviewed_category_slug: "cinnamon", supplier_review_status: null, supplier_originated: false,
    ready_for_buyer: true, name_i18n: { en: "Cassia sticks" }, ...patch };
}
const save = (patch = {}) => actions.updateProductAction("p", { name: "Quế điếu", spec: "20 cm", description: "Cũ", supplier_id: "s",
  category: "cinnamon", ready_for_buyer: true, ...patch });

reset();
assert.equal((await save({ description: "Mới" })).message, "Đã lưu hồ sơ sản phẩm.", "Thông báo lưu ngắn gọn khi danh mục không đổi");

for (const change of [{ name: "Quế điếu loại A" }, { description: "Mới" }, { spec: "30 cm" }, { description_detail: "<p>Mới</p>" }]) {
  reset();
  const result = await save(change);
  assert.equal(result.ok, true, result.message);
  assert.equal(product.ready_for_buyer, true, `Sửa ${Object.keys(change)[0]} không ẩn sản phẩm`);
  assert.equal(product.reviewed_category_slug, "cinnamon", "Danh mục đã chốt còn nguyên");
}

reset(); inferred = "star-anise";
await save({ name: "Quế và hồi" });
assert.equal(product.category, "cinnamon", "Tên mới gợi ý ngành khác không tự đổi danh mục đã chốt");
assert.equal(product.ready_for_buyer, true);

reset(); inferred = null;
await save({ category: "star-anise" });
assert.equal(product.reviewed_category_slug, "star-anise", "Nhân viên chọn danh mục khác thì đổi theo");
assert.equal(product.ready_for_buyer, true);

reset();
await save({ description: "Mới", ready_for_buyer: false });
assert.equal(product.ready_for_buyer, false, "Nhân viên bỏ tick thì vẫn ẩn");

reset(); media = false;
assert.equal((await save({ description: "Mới" })).ok, false, "Thiếu ảnh vẫn bị chặn");
reset({ name_i18n: null }); translation = "failed";
assert.equal((await save({ description: "Mới" })).ok, false, "Chưa có bản tiếng Anh vẫn bị chặn");
reset(); categories[0] = cat("cinnamon", false);
assert.equal((await save({ description: "Mới" })).ok, false, "Danh mục ngừng xuất bản vẫn bị chặn");

reset({ reviewed_category_slug: null }); inferred = null;
await save({ name: "Hàng lạ", category: "" });
assert.equal(product.ready_for_buyer, false, "Không còn danh mục nào thì phải tắt");

// Sản phẩm từng mất danh mục đã chốt: tên chỉ khớp nhóm lớn, nhân viên đang chọn nhóm nhỏ thì chốt lại nhóm nhỏ.
reset({ reviewed_category_slug: null, category: "cassia", ready_for_buyer: false });
categories = [cat("cinnamon"), { ...cat("cassia"), parent_id: "cinnamon" }];
await save({ category: "cassia" });
assert.equal(product.reviewed_category_slug, "cassia", "Lưu lại thì chốt danh mục đang chọn");
assert.equal(product.ready_for_buyer, true, "Bật Sẵn sàng rồi lưu thì đăng được");
reset({ reviewed_category_slug: null, category: "cinnamon" });
categories = [cat("cinnamon"), { ...cat("cassia"), parent_id: "cinnamon" }];
await save();
assert.equal(product.reviewed_category_slug, null, "Không tự chốt vào nhóm lớn đã chia nhỏ");

reset({ supplier_originated: true, supplier_review_status: "pending", ready_for_buyer: false }); inferred = "star-anise";
await save({ name: "Khác", category: "star-anise", ready_for_buyer: true });
assert.equal(product.ready_for_buyer, false, "Form không đăng được sản phẩm nhà cung cấp đang chờ duyệt");
assert.equal(product.reviewed_category_slug, "cinnamon", "Form không đổi danh mục sản phẩm nhà cung cấp");

// Cảnh báo grade so với danh mục của bảng giá, và nút Lưu theo trạng thái máy chủ thật sự đã lưu.
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
assert.match(read("../app/crm/products/[slug]/edit/page.tsx"), /gradeOutsideCategory\(currentGrade, gradeCategory\)/);
assert.match(read("../components/product-form.tsx"), /\}, \[savedAt, savedReady\]\);/);

console.log("✅ CRM sửa nội dung: sản phẩm vẫn hiển thị, giữ danh mục đã chốt; các điều kiện công khai khác không đổi.");

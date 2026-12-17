// node --experimental-strip-types --no-warnings scripts/check-similar-offers.mjs
// "Similar offers from other suppliers": cùng mặt hàng, nhà cung cấp khác, ưu tiên cùng grade,
// mỗi nhà cung cấp một sản phẩm, theo đúng thứ tự xếp hạng danh mục; không dùng ảnh.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file, mocks) {
  const out = ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(out, { module, exports: module.exports, console, Date, Math, require: (id) => { assert.ok(id in mocks, `Unexpected ${id}`); return mocks[id]; } });
  return module.exports;
}
// Xếp hạng giả (thay cho compareMarketplaceProducts): một điểm số bất kỳ rồi id, đủ để kiểm tra thứ tự
// xếp hạng được giữ. Thứ tự thật không cộng điểm xác thực (12/2026), xem check-marketplace-ranking.
const ranking = { compareMarketplaceProducts: (a, b) => (b.verificationCount - a.verificationCount) || a.id.localeCompare(b.id) };
const lib = load('../lib/public/similar-offers.ts', { './ranking': ranking });

const card = (id, supplierId, grades, verificationCount = 1, extra = {}) => ({ id, supplierId, grade: grades[0] ?? null, grades, verificationCount, ...extra });
const current = card('p0', 's0', ['W320']);
const all = [
  current,
  card('p1', 's0', ['W320'], 3),                 // cùng nhà cung cấp: loại
  card('p2', 's1', ['W240'], 3),                 // khác grade, xác minh cao
  card('p3', 's2', ['w320 '], 1),                // cùng grade (khác hoa thường, khoảng trắng)
  card('p4', 's3', ['W320', 'W240'], 2),         // cùng grade, xác minh cao hơn p3
  card('p5', 's3', ['W320'], 1),                 // cùng nhà cung cấp với p4: chỉ lấy một
  card('p6', 's4', ['W450'], 0, { isDemo: true }), // sản phẩm mẫu: loại
  card('p7', 's5', [], 0),
];
const picked = lib.similarOffers(current, all, { limit: 4, window: 1 });
assert.equal(JSON.stringify(picked.map((p) => p.offer.id)), JSON.stringify(['p4', 'p3', 'p2', 'p7']), 'Cùng grade trước, rồi theo xếp hạng; một sản phẩm mỗi nhà cung cấp');
assert.equal(picked[0].sameGrade, 'W320');
assert.equal(picked[1].sameGrade, 'w320', 'Khớp grade không phân biệt hoa thường');
assert.equal(picked[2].sameGrade, null);
assert.ok(!picked.some((p) => p.offer.supplierId === 's0'), 'Không gợi ý sản phẩm của chính nhà cung cấp đang xem');
assert.ok(!picked.some((p) => p.offer.id === 'p6'), 'Không gợi ý sản phẩm mẫu');
assert.equal(lib.similarOffers(current, all, { limit: 2, window: 1 }).length, 2);
assert.equal(lib.similarOffers(current, [current, card('x', 's0', ['W320'])], { window: 1 }).length, 0, 'Chỉ có hàng của chính nhà cung cấp thì không có gợi ý');

const page = fs.readFileSync(new URL('../app/(public)/products/[slug]/[productId]/page.tsx', import.meta.url), 'utf8');
assert.match(page, /title=\{t\.similarOffers\}/);
assert.match(fs.readFileSync(new URL("../lib/i18n/product-page.ts", import.meta.url), "utf8"), /Similar offers from other suppliers/);
// Hai khối gợi ý là component riêng (tải sau phần chính, trong Suspense): vị trí trên trang là chỗ đặt component.
assert.ok(page.indexOf('<SimilarOffersSection ') > page.indexOf('product-description-heading'), 'Similar offers nằm cuối trang, sau phần mô tả (A+)');
assert.match(page, /\{similar\.length > 0 && <section id="similar-offers"/, 'Không có nhà cung cấp khác thì ẩn khối Similar offers');
assert.doesNotMatch(page, /relatedProducts|Related products/, 'Bỏ khối Related products dự phòng');
assert.match(page, /More from this supplier/);
assert.match(page, /\{moreFromSupplier\.length > 0 && <section id="more-from-supplier"/, 'Nhà cung cấp chỉ có một sản phẩm thì ẩn hẳn khối này');
assert.ok(page.indexOf('<MoreFromSupplierSection ') < page.indexOf('full-specifications-heading'), 'More from this supplier đứng trên Full specifications');
assert.match(page, /<Suspense fallback=\{null\}>\s*<MoreFromSupplierSection /, 'More from this supplier tải sau phần chính');
assert.match(page, /<Suspense fallback=\{null\}>\s*<SimilarOffersSection /, 'Similar offers tải sau phần chính');
assert.match(page, /listMoreFromSupplier\(card, slug, categoryProducts, \{ limit: 5 \}\)/, 'Tối đa 5 sản phẩm của cùng nhà cung cấp');
const catalog = fs.readFileSync(new URL('../lib/public/product-catalog.ts', import.meta.url), 'utf8');
assert.match(catalog, /item\.supplierId === current\.supplierId && item\.id !== current\.id/, 'Chỉ sản phẩm khác của cùng nhà cung cấp');
assert.doesNotMatch(page, /Same grade · |Compare reference price, MOQ|View all suppliers/, 'Bỏ dòng mô tả, nhãn grade và link View all suppliers');
assert.match(page, /<SimilarOffersRail/);
const rail = fs.readFileSync(new URL('../components/public/similar-offers-rail.tsx', import.meta.url), 'utf8');
assert.match(rail, /lg:w-\[calc\(\(100%-4rem\)\/5\)\]/, 'Máy tính: 5 thẻ mỗi lượt');
assert.match(rail, /i >= 4 && "hidden lg:block"/, 'Điện thoại giữ lưới cũ, tối đa 4 thẻ');
assert.match(rail, /hidden gap-2 lg:flex/, 'Nút trượt chỉ có trên máy tính');
console.log('✅ Similar offers: nhà cung cấp khác, ưu tiên cùng grade, một sản phẩm mỗi nhà cung cấp, giữ thứ tự xếp hạng, nằm cuối trang; More from this supplier đứng trên thông số.');

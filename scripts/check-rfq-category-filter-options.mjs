// Synthetic server-render checks only; no network or production data writes.
// node scripts/check-rfq-category-filter-options.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as jsx from 'react/jsx-runtime';

let categories = [], suppliers = [], listFailed = false, productContext = null, productChoices = [], choiceCalls = [];
const RfqForm = () => null;
let buyerSession = { uid: 'buyer-account', email: 'buyer@example.com' };
const mocks = {
  '@/lib/auth/buyer-session': { getBuyerSession: async () => buyerSession },
  'react/jsx-runtime': jsx,
  'next/navigation': { redirect: (url) => { throw new Error(`REDIRECT:${url}`); } },
  'next/link': { default: () => null },
  'lucide-react': { ShieldCheck: () => null },
  '@/components/brand/vexim-icons': { VeximLeadTimeIcon: () => null, VeximMessagesIcon: () => null, VeximPaymentIcon: () => null },
  './rfq-form': { RfqForm },
  '@/components/ui': { Breadcrumbs: () => null },
  '@/lib/db': { getStore: () => ({ getSupplier: async (id) => suppliers.find((s) => s.id === id) ?? null, listCategories: async ({ publishedOnly }) => {
    assert.equal(publishedOnly, true);
    if (listFailed) throw new Error('category read unavailable');
    return categories;
  } }) },
  '@/lib/products/grade-pricing': { standardGradesForCategory: (category) => category.standardGrades ?? [] },
  '@/lib/public/catalog': { listPublicSuppliers: async () => suppliers },
  '@/lib/public/product-catalog': { listCachedPublicSuppliers: async () => suppliers,
    listSupplierRfqProductChoices: async (id) => { choiceCalls.push(id); return productChoices; } },
  '@/lib/media/public-url': { publicMediaUrlAt: (path, width) => `/media/${path}?w=${width}` },
  '@/lib/supplier-portal/onboarding': { canInviteSupplier: async () => true },
};
// Tên nhà cung cấp hiện trên banner đi qua helper thật (module thuần, không import gì),
// để kiểm này bắt luôn việc banner rơi về tên pháp nhân viết hoa.
const supplierNameExports = {};
vm.runInNewContext(
  ts.transpileModule(readFileSync(new URL('../lib/public/supplier-name.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { exports: supplierNameExports, require: (key) => { throw Error(`Unexpected import in lib/public/supplier-name.ts: ${key}`); } },
);
mocks['@/lib/public/supplier-name'] = supplierNameExports;
// Thẻ ngữ cảnh sản phẩm: kiểm này chỉ cần biết trang có chuyển nguyên object xuống form.
mocks['@/lib/public/rfq-product-context'] = { loadRfqProductContext: async () => productContext };

// Trang đọc cột jsonb qua bộ chuẩn hoá dùng chung, nên biên dịch luôn module đó
// thật thay vì giả lập: kiểm này bao trọn cả hình dạng dữ liệu cũ.
const filterExports = {};
vm.runInNewContext(
  ts.transpileModule(readFileSync(new URL('../lib/category-filters.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { exports: filterExports, require: (key) => { throw Error(`Unexpected import in lib/category-filters.ts: ${key}`); } },
);
mocks['@/lib/category-filters'] = filterExports;
// Trang RFQ dựng tiêu đề qua helper thương hiệu dùng chung; biên dịch module thật
// để kiểm này bắt luôn việc tên thương hiệu bị ghép hai lần trong <title>.
const siteExports = {};
vm.runInNewContext(
  ts.transpileModule(readFileSync(new URL('../lib/site.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { exports: siteExports, process, require: (key) => { throw Error(`Unexpected import in lib/site.ts: ${key}`); } },
);
mocks['@/lib/site'] = siteExports;
mocks['@/lib/public/rfq-render-mode'] = { isPrebuiltRfqRender: () => false };
mocks['@/lib/i18n/rfq-form'] = await import('../lib/i18n/rfq-form.ts');
mocks['./rfq-metadata'] = { rfqMetadataFor: () => ({}) };
// "Đăng yêu cầu tương tự" (?similar=): kiểm này không truyền tham số đó, chỉ cần module có mặt.
mocks['@/lib/rfq/managed'] = { managedSourcingEnabled: () => false };
mocks['@/lib/rfq/similar-request'] = { similarRequestPrefill: () => null };
mocks['@/lib/rfq/demo'] = { demoRfqIds: async () => new Set(), showDemoEverywhere: () => false };
const exports = {};
const js = ts.transpileModule(readFileSync(new URL('../app/(public)/rfq/page.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(js, { exports, URLSearchParams, require: (key) => {
  if (!(key in mocks)) throw Error(`Unexpected import: ${key}`);
  return mocks[key];
} });
function findForm(node) {
  if (!React.isValidElement(node)) return null;
  if (node.type === RfqForm) return node.props;
  for (const child of React.Children.toArray(node.props.children)) {
    const found = findForm(child);
    if (found) return found;
  }
  return null;
}
const render = async (params = {}) => {
  const element = await exports.default({ searchParams: Promise.resolve(params) });
  const props = findForm(element);
  assert.ok(props, 'The RFQ form is rendered');
  return props;
};
const plain = (value) => JSON.parse(JSON.stringify(value));

categories = [
  { slug: 'cashew-kernels', name_i18n: { en: 'Cashew kernels' },
    filters: { grades: ['W180', 'W320'], certifications: ['HACCP', { value: 'Organic' }] }, standardGrades: ['W180', 'W320', 'W450'] },
  { slug: 'legacy-object', filters: { grades: ['Special', { value: 'Other grade' }], certifications: ['ISO', null, { value: 'BRC' }] } },
  { slug: 'current-array', filters: [{ key: 'grade', options: [{ value: '500 g/L', label: '500' }, { value: '550 g/L', label: '550' }] },
    { key: 'certifications', options: [{ value: 'HACCP', label: 'HACCP' }, { value: 'ISO', label: 'ISO' }] }] },
  { slug: 'broken-entry', filters: [null, 42, { key: 'grade', options: null }, { key: 'certifications', options: 'invalid' }] },
  { slug: 'null', filters: null },
  { slug: 'broken-object', filters: { grades: 'W320', certifications: [{ value: 1 }, {}, ''] } },
];
let props = await render({ category: 'cashew-kernels', product: 'Cashew', product_id: 'product-1', grade: 'W320' });
assert.deepEqual(plain(props.categorySpecs['cashew-kernels']), { grades: ['W180', 'W320', 'W450'], certs: ['HACCP', 'Organic'] },
  'Standard grades keep priority; object-shaped certifications remain usable');
assert.deepEqual(plain(props.categorySpecs['legacy-object']), { grades: ['Special', 'Other grade'], certs: ['ISO', 'BRC'] });
assert.deepEqual(plain(props.categorySpecs['current-array']), { grades: ['500 g/L', '550 g/L'], certs: ['HACCP', 'ISO'] });
for (const name of ['broken-entry', 'null', 'broken-object'])
  assert.deepEqual(plain(props.categorySpecs[name]), { grades: [], certs: [] }, `${name} should not crash the page`);
assert.equal(props.initialCategory, 'cashew-kernels');
assert.equal(props.initialProductId, 'product-1');
assert.equal(props.initialGrade, 'W320');
assert.equal(props.mode, 'quote');

suppliers = [{ id: 'supplier-1', name: 'Vendor', display_name: 'Public vendor' }];
await assert.rejects(() => render({ intent: 'question', suppliers: 'supplier-1', product_id: 'product-1' }), /REDIRECT:\/rfq/);
// Banner phải dùng tên ngắn, không bày tên pháp nhân viết hoa toàn bộ.
suppliers = [{ id: 'supplier-2', name: 'CÔNG TY TNHH CHẾ BIẾN HẠT ĐIỀU BÌNH PHƯỚC', trade_name: null, display_name: null }];
props = await render({ suppliers: 'supplier-2' });
assert.deepEqual(plain(props.initialSuppliers), [{ id: 'supplier-2', name: 'Chế Biến Hạt Điều Bình Phước' }],
  'Banner dùng tên ngắn đã hạ kiểu chữ, bỏ tiền tố loại hình doanh nghiệp');
suppliers = [{ id: 'supplier-3', name: 'CÔNG TY TNHH ABC', trade_name: 'ABC Nuts', display_name: null }];
props = await render({ suppliers: 'supplier-3' });
assert.deepEqual(plain(props.initialSuppliers), [{ id: 'supplier-3', name: 'ABC Nuts' }], 'Tên thương mại thắng tên pháp nhân');
suppliers = [{ id: 'supplier-1', name: 'Vendor', display_name: 'Public vendor' }];
await assert.rejects(() => render({ intent: 'question', suppliers: 'unlisted', product_id: 'product-1' }), /REDIRECT:\/rfq/);
// Thẻ ngữ cảnh sản phẩm được chuyển nguyên xuống form, không tự dựng lại ở client.
productContext = { id: 'product-1', name: 'Cashew Kernels W320', supplierName: 'Bình Phước Kernel Co.', checks: ['Documents checked'] };
await assert.rejects(() => render({ intent: 'question', category: 'cashew-kernels', suppliers: 'supplier-1', product_id: 'product-1' }), /REDIRECT:\/products\/cashew-kernels\/product-1\?ask=1/);
props = await render({ category: 'cashew-kernels', suppliers: 'supplier-1', product_id: 'product-1' });
assert.deepEqual(plain(props.contextProduct), productContext, 'Trang chuyển thẻ ngữ cảnh sản phẩm xuống form');
productContext = null;
props = await render({ category: 'cashew-kernels' });
assert.equal(props.contextProduct, null, 'Vào từ menu không có thẻ ngữ cảnh');

// RFQ từ trang nhà cung cấp: người mua chọn được sản phẩm của chính nhà cung cấp đó (không bắt buộc).
const linkHrefs = (node, out = []) => {
  if (!React.isValidElement(node)) return out;
  if (typeof node.props.href === 'string') out.push(node.props.href);
  for (const child of React.Children.toArray(node.props.children)) linkHrefs(child, out);
  return out;
};
const page = async (params) => exports.default({ searchParams: Promise.resolve(params) });
productChoices = [{ id: 'product-9', name: 'Mixed fruit chips', categorySlug: 'dried-fruit', imagePath: 'p/product-9/x' }];
choiceCalls = [];
let tree = await page({ suppliers: 'supplier-1', sample: '1' });
assert.deepEqual(choiceCalls, ['supplier-1'], 'Picker reads only the named supplier');
assert.ok(linkHrefs(tree).includes('/rfq?category=dried-fruit&suppliers=supplier-1&product=Mixed+fruit+chips&product_id=product-9&sample=1'),
  'Each choice opens the same product RFQ link as the product page');
assert.ok(findForm(tree), 'The RFQ form still renders under the picker');
choiceCalls = [];
productContext = { id: 'product-9', name: 'Mixed fruit chips', supplierName: 'Vendor', checks: [] };
tree = await page({ category: 'dried-fruit', suppliers: 'supplier-1', product_id: 'product-9' });
assert.deepEqual(choiceCalls, [], 'No picker once a product is attached');
productContext = null;
tree = await page({ category: 'cashew-kernels' });
assert.deepEqual(choiceCalls, [], 'No picker for a general sourcing RFQ');
productChoices = [];

listFailed = true;
props = await render();
assert.deepEqual(plain(props.categories), [], 'Existing category-read fallback remains intact');
console.log('RFQ page: object and array category filters, malformed data, grade precedence and targeted supplier behavior passed.');

buyerSession = null;
// Khách chưa đăng nhập vẫn thấy form ngay, giữ nguyên ngữ cảnh sản phẩm/NCC; email được xác minh lúc gửi.
const anonymous = await render({ category: 'cashew-kernels', product_id: 'product-1', suppliers: 'supplier-1', sample: '1', grade: 'W320' });
assert.equal(anonymous.buyerEmail, '', 'No session: the form gets no email and asks to confirm it at send');
assert.equal(anonymous.initialProductId, 'product-1');
assert.deepEqual(plain(anonymous.initialSupplierIds), ['supplier-1']);
assert.equal(anonymous.wantsSamples, true);
assert.equal(anonymous.initialGrade, 'W320');
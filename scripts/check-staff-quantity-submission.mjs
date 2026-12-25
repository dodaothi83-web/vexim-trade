// node --experimental-strip-types --no-warnings scripts/check-staff-quantity-submission.mjs
import { v2Validation } from './quantity-v2-test-utils.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as pricing from '../lib/products/quantity-pricing.ts';
const id = '22222222-2222-2222-2222-222222222222';
const supplier = '55555555-5555-5555-5555-555555555555';
const revision = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
let product = { id, supplier_id: supplier, name: 'Nhân điều', supplier_review_status: 'approved', reviewed_category_slug: 'cashew', updated_at: '2026-10-29T00:00:00Z', price_publicly_visible: true };
let actor = { id: '11111111-1111-1111-1111-111111111111', role: 'admin', is_active: true, email: 'staff@example.com' };
let session = { uid: actor.id, role: 'admin', email: actor.email };
let calls = [], audits = [], status = 'approved';
const category = { id: '33333333-3333-3333-3333-333333333333', slug: 'cashew', status: 'published', is_published: true };
const store = { getUser: async () => actor, getProduct: async () => product, getCategoryBySlug: async () => category, addAuditLog: async (value) => { audits.push(value); } };
const db = { rpc: async (name, args) => { calls.push({ name, args }); return { data: { status, revision_id: revision }, error: null }; } };
let gateDenied = null;
const own = (c) => c?.supplier_grade_options ?? [];
const gradeMock = {
  SUPPLIER_GRADE_LIMIT: 12, supplierGradeOptions: own,
  standardGradesForCategory: (c) => [...(c?.slug === 'cashew' ? ['W320', 'W240'] : []), ...own(c)],
  cleanSupplierGrade: (v) => typeof v === 'string' && v.trim().length >= 2 && !/https?:/.test(v) ? v.trim() : '',
  matchStandardGrade: (v, list) => list.find((g) => g.toLowerCase() === v.toLowerCase()) ?? null,
  mergeSupplierGradeOptions: (a, b) => [...a, ...b],
};
const mocks = {
  '@/lib/products/quantity-v2-validation': v2Validation,
  'next/cache': { revalidatePath: () => {} },
  '@/lib/auth/session': { getSession: async () => session },
  '@/lib/auth/permissions': { hasPermission: (role, permission) => role === 'admin' && permission === 'products.manage' },
  '@/lib/db/supabase': { getSupabaseClient: () => db, supabaseStore: store },
  '@/lib/auth/supplier-access': { productGate: async () => gateDenied },
  '@/lib/public/revalidate-public': { revalidateProductEdit: () => {} },
  '@/lib/public/revalidate-rfq': { revalidateRfqForm: () => {} },
  '@/lib/products/grade-pricing': gradeMock,
  '@/lib/products/quantity-price-config': { readQuantityPricingPolicy: async () => ({ ...pricing.DEFAULT_QUANTITY_PRICING_POLICY, gradeBounds: { W320: { minUsdPerKg: 6.1, maxUsdPerKg: 8 } } }) },
  '@/lib/products/quantity-pricing': pricing,
};
const exports = {};
const code = ts.transpileModule(readFileSync(new URL('../app/crm/products/[slug]/edit/quantity-price-actions.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
vm.runInNewContext(code, { exports, console, require: (key) => { if (!(key in mocks)) throw Error(`Unexpected import ${key}`); return mocks[key]; } });
function form(values = {}) {
  const fd = new FormData();
  Object.entries({ product_id: id, expected_product_updated_at: product.updated_at, grade: 'W320', incoterm: 'FOB', confirm_quantity_price_consent: 'yes', quantity_tiers_json: JSON.stringify([{ minKg: '1000', priceUsdPerKg: '6.40' }, { minKg: '5000', priceUsdPerKg: '6.00' }]), ...values }).forEach(([key, value]) => fd.set(key, value));
  return fd;
}
let result = await exports.submitStaffQuantityPriceAction(form());
assert.equal(result.ok, true);
assert.equal(calls.length, 1);
assert.equal(calls[0].args.p_supplier_id, supplier, 'Supplier ID comes from the product, not the client');
assert.equal(calls[0].args.p_tiers[0].priceUsdPerKg, 6.4);
assert.equal(calls[0].args.p_warnings.length, 1, 'Outlier warnings are kept with the saved price');
assert.equal(audits[0].action, 'staff.quantity_price_updated');
assert.equal(calls[0].args.p_expected_pending_id, null, 'There is no pending price to replace');
assert.equal(audits[0].after.supplier_confirmation_attested, true);
for (const bad of [{ confirm_quantity_price_consent: '' }, { grade: 'OTHER' }, { quantity_currency: 'GBP' },
  { quantity_tiers_json: 'bad' }, { expected_product_updated_at: '2000-01-01T00:00:00Z' },
  { quantity_tiers_json: JSON.stringify([{ minKg: '1', priceUsdPerKg: '5' }, { minKg: '2', priceUsdPerKg: '6' }]) }]) {
  assert.equal((await exports.submitStaffQuantityPriceAction(form(bad))).ok, false);
}
assert.equal(calls.length, 1);
session = { ...session, role: 'supplier' };
assert.equal((await exports.submitStaffQuantityPriceAction(form())).ok, false);
session = { uid: actor.id, role: 'admin', email: actor.email };
actor = { ...actor, is_active: false };
assert.equal((await exports.submitStaffQuantityPriceAction(form())).ok, false);
actor = { ...actor, is_active: true };
product = { ...product, supplier_review_status: 'pending' };
assert.equal((await exports.submitStaffQuantityPriceAction(form())).ok, false);
product = { ...product, supplier_review_status: 'approved' };
status = 'product_changed';
assert.equal((await exports.submitStaffQuantityPriceAction(form())).ok, false);
assert.equal(calls.length, 2);
console.log('Staff quantity submission: RBAC, active actor, consent attestation, validation, direct apply and audit passed');
status = 'approved';
const v2input = { quantity_version: '2', quantity_unit: 'mt', quantity_custom_grade: 'no', quantity_tiers_json: JSON.stringify([{ quantity: '1.234567', price: '6401' }]) };
assert.equal((await exports.submitStaffQuantityPriceAction(form(v2input))).ok, false);
process.env.VEXIM_QUANTITY_V2_STAGING = 'true'; process.env.VEXIM_QUANTITY_BUYER_PREVIEW = 'true';
assert.equal((await exports.submitStaffQuantityPriceAction(form(v2input))).ok, true);
assert.equal(calls.at(-1).args.p_tiers[0].quantityGrams, 1234567); assert.equal(calls.at(-1).args.p_tiers[0].priceCentsPerUnit, 640100);
assert.equal((await exports.submitStaffQuantityPriceAction(form({ ...v2input, confirm_quantity_price_consent: '' }))).ok, false);
delete process.env.VEXIM_QUANTITY_V2_STAGING; delete process.env.VEXIM_QUANTITY_BUYER_PREVIEW;
console.log('Staff V2 price: original cents, precision, staged gate and consent passed');

// ---- Nhân viên thêm grade ngay trong tab Giá khi danh mục chưa có grade ----
const dried = { id: '44444444-4444-4444-4444-444444444444', slug: 'other-dried-fruits', status: 'published', is_published: true, supplier_grade_options: [] };
store.getCategoryBySlug = async (slug) => slug === 'other-dried-fruits' ? dried : category;
store.updateCategory = async (categoryId, patch) => { assert.equal(categoryId, dried.id); return Object.assign(dried, patch); };
product = { ...product, reviewed_category_slug: 'other-dried-fruits' };
const priceForm = () => form({ grade: 'Dragon fruit', quantity_sales_unit: 'carton', quantity_tiers_json: JSON.stringify([{ minKg: '10', priceUsdPerKg: '73.51', incoterm: 'FOB' }]) });
assert.match((await exports.submitStaffQuantityPriceAction(priceForm())).message, /Thêm grade/, 'Danh mục chưa có grade thì chỉ rõ cách thêm');
let added = await exports.addStaffGradeOptionAction({ productId: id, grade: 'https://x.com' });
assert.equal(added.ok, false, 'Không nhận link làm grade');
gateDenied = { message: 'Không phụ trách' };
assert.equal((await exports.addStaffGradeOptionAction({ productId: id, grade: 'Dragon fruit' })).ok, false, 'Đúng phạm vi nhà cung cấp phụ trách');
gateDenied = null;
session = { ...session, role: 'supplier' };
assert.equal((await exports.addStaffGradeOptionAction({ productId: id, grade: 'Dragon fruit' })).ok, false, 'Cần quyền quản lý sản phẩm');
session = { uid: actor.id, role: 'admin', email: actor.email };
assert.deepEqual([...dried.supplier_grade_options], [], 'Lần bị từ chối không ghi gì');
added = await exports.addStaffGradeOptionAction({ productId: id, grade: 'Dragon fruit' });
assert.equal(added.ok, true); assert.deepEqual([...added.grades], ['Dragon fruit']);
assert.equal(audits.at(-1).action, 'staff.grade_option_added');
assert.equal((await exports.addStaffGradeOptionAction({ productId: id, grade: 'dragon FRUIT' })).ok, true);
assert.equal(dried.supplier_grade_options.length, 1, 'Grade trùng không ghi lần hai');
assert.equal((await exports.submitStaffQuantityPriceAction(priceForm())).ok, true, 'Có grade rồi thì lưu được giá');
assert.equal(calls.at(-1).args.p_tiers[0].priceUsdPerKg, 73.51);
console.log('Staff grade option: add from the price tab, scope, permission, duplicate and saving the price passed');

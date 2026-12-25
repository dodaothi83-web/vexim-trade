// node --experimental-strip-types --no-warnings scripts/check-staff-grade-ui.mjs
// Danh mục chưa có grade: nhân viên thêm grade trong tab Giá rồi lưu được giá ngay, không phải tải lại trang.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
import * as pricing from '../lib/products/quantity-pricing.ts';
import * as priceDisplay from '../lib/products/price-display.ts';
import * as salesUnits from '../lib/products/sales-units.ts';
import { productEditorMessages } from '../lib/i18n/portal/product-editor.ts';

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://x.test' });
const { window } = dom;
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
const React = (await import('react')).default;
const jsx = await import('react/jsx-runtime');
const { createRoot } = await import('react-dom/client');
const { act } = React;
function compile(path, mocks) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, console, Intl, Number, Math, FormData, window, document: window.document, Element: window.Element,
    require: (key) => { if (!(key in mocks)) throw Error(`Unexpected import ${key}`); return mocks[key]; } });
  return exports;
}
const shared = { react: React, 'react/jsx-runtime': jsx, '@/lib/products/quantity-pricing': pricing,
  '@/lib/i18n/portal/product-editor': { productEditorMessages },
  '@/lib/i18n/format': { fill: (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) } };
const editor = compile('../components/products/quantity-pricing-editor.tsx', { ...shared, '@/lib/products/sales-units': salesUnits,
  '@/lib/products/price-display': priceDisplay, 'next/link': { default: ({ children, ...p }) => React.createElement('a', p, children) },
  'lucide-react': new Proxy({}, { get: () => () => null }) });
const sent = [], previews = [];
const { QuantityPricingInline } = compile('../components/products/quantity-pricing-inline.tsx', { ...shared,
  'next/navigation': { useRouter: () => ({ refresh() {} }) }, '@/components/products/quantity-pricing-editor': editor,
  '@/components/products/quantity-preview-store': { publishQuantityPreview: (s) => { if (s) previews.push(s); } },
  '@/app/supplier/portal/quantity-revision-actions': {},
  '@/app/crm/products/[slug]/edit/quantity-price-actions': { submitStaffQuantityPriceAction: async (fd) => { sent.push(Object.fromEntries(fd)); return { ok: true, message: 'Đã cập nhật bảng giá.' }; } } });
const data = { productId: 'p', updatedAt: '2026-12-25', nameVi: 'Thanh long đỏ sấy dẻo', nameEn: '', grade: '', incoterm: 'FOB', currency: 'USD', unit: 'carton',
  tiers: [{ minKg: '10', priceUsdPerKg: '73.51', incoterm: 'FOB' }], standardGrades: [], policy: pricing.DEFAULT_QUANTITY_PRICING_POLICY,
  buyerPriceUnit: 'kg', pricePubliclyVisible: false };
const saveRef = { current: null };
await act(async () => createRoot(document.getElementById('root')).render(React.createElement(QuantityPricingInline, { data, actor: 'staff', saveRef, publishPreview: true,
  onAddGrade: async (grade) => ({ ok: true, message: `Đã thêm ${grade}`, grades: [grade] }) })));
const setValue = async (el, value) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
  el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
});
const select = document.getElementById('quantity-grade');
assert.equal(select.disabled, false, 'Ô Grade không bị khoá khi danh mục chưa có grade');
let result;
await act(async () => { result = await saveRef.current(); });
assert.equal(result.ok, false);
assert.equal((document.body.textContent.match(/Danh mục chưa có grade/g) ?? []).length, 1, 'Câu báo lỗi chỉ hiện một lần');
await setValue(select, [...select.options].at(-1).value);
await setValue(document.getElementById('quantity-new-grade'), 'Dragon fruit');
await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent === productEditorMessages.vi.shared.quantityEditor.saveGrade).click());
assert.equal(select.value, 'Dragon fruit', 'Grade vừa thêm được chọn sẵn');
assert.deepEqual([...previews.at(-1).standardGrades], ['Dragon fruit'], 'Bản xem trước nhận grade mới');
await act(async () => { result = await saveRef.current(); });
assert.equal(result.ok, true, 'Lưu được giá ngay sau khi thêm grade');
assert.equal(sent[0].grade, 'Dragon fruit');
console.log('Staff grade UI: unlocked field, single error, new grade selected and price saved without reload');
process.exit(0);

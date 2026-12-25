// node --experimental-strip-types scripts/check-rfq-inquiry-letter.mjs
// Thư hỏi hàng (12/2026), phía nhà cung cấp và trang yêu cầu của người mua:
//  - Nhà cung cấp đọc thư của người mua TRƯỚC, rồi tới các ô; ô hệ thống tách từ thư ghi rõ nguồn.
//  - Người mua bổ sung công ty và tên sau khi gửi (BuyerContactPrompt).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
function load(file, mocks) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { module: mod, exports: mod.exports, require: (id) => (id === 'react/jsx-runtime' ? jsx : id in mocks ? mocks[id] : assert.fail(`Unexpected ${id}`)) });
  return mod.exports;
}
const { rfqsMessages } = await import('../lib/i18n/portal/rfqs.ts');
const { RequestDetails } = load('app/supplier/portal/rfqs/request-details.tsx', {
  'lucide-react': new Proxy({}, { get: () => () => null }), '@/components/brand/vexim-icons': { VeximDocumentCheckedIcon: () => null },
});
const item = {
  linkedProduct: null, quantity: '20 MT', destination: 'Germany · Hamburg', buyerContact: null,
  buyerFacts: { businessType: null, emailVerified: true, companyChecked: false },
  request: { description: 'x', note: 'Cashew kernels W320\nVacuum tins, HACCP, target 6.9 USD/kg', grade: 'W320', packaging: 'Vacuum tins',
    certifications: 'HACCP', frequency: null, incoterm: 'FOB', delivery: null, targetPrice: '6.9 USD/kg', shippingMethod: null,
    wantsSamples: true, wantsInspection: false, wantsVideoCall: false, fromLetter: ['packaging', 'certifications', 'target_price', 'wants_samples'] },
};
const esc = (text) => text.replace(/&/g, '&amp;').replace(/'/g, '&#x27;');
for (const locale of ['en', 'vi']) {
  const copy = Object.fromEntries(Object.entries(rfqsMessages[locale].request).map(([k, v]) => [k, typeof v === 'string' ? esc(v) : v]));
  const raw = rfqsMessages[locale].request;
  const html = renderToStaticMarkup(React.createElement(RequestDetails, { item, copy: raw }));
  assert.ok(html.indexOf(copy.note) > 0 && html.indexOf(copy.note) < html.indexOf(copy.terms), `${locale}: thư của người mua đứng trước các ô`);
  assert.ok(html.includes('Vacuum tins, HACCP, target 6.9 USD/kg'), `${locale}: thư giữ nguyên văn và xuống dòng`);
  const marks = html.split(copy.fromLetter).length - 1;
  assert.equal(marks, 4, `${locale}: đóng gói, chứng nhận, giá và mẫu ghi "${copy.fromLetter}"; ô người mua chọn thì không`);
  assert.ok(html.includes(copy.notStated), `${locale}: ô trống vẫn hiện "${copy.notStated}" để nhà cung cấp hỏi lại`);
}
const empty = renderToStaticMarkup(React.createElement(RequestDetails, { item: { ...item, request: { ...item.request, fromLetter: [] } }, copy: rfqsMessages.en.request }));
assert.ok(!empty.includes(esc(rfqsMessages.en.request.fromLetter)), 'RFQ chưa tách gì thì không có nhãn nguồn');

// Projection: chỉ danh sách khoá, không kèm tóm tắt nội bộ của ai_extract.
assert.match(read('lib/db/supabase.ts'), /ai_filled:specs->ai_extract->filled,/);
assert.doesNotMatch(read('lib/db/supabase.ts'), /ai_extract->summary|ai_extract->>summary/);
assert.match(read('lib/db/local.ts'), /ai_filled: \(specs\.ai_extract as \{ filled\?: unknown \} \| undefined\)\?\.filled,/);

// Ô bổ sung liên hệ của người mua.
const prompt = load('components/buyer-contact-prompt.tsx', {
  '@/components/country-input': { CountryInput: ({ name }) => React.createElement('input', { name }) },
  '@/lib/rfq/input-limits': await import('../lib/rfq/input-limits.ts'),
  '@/lib/rfq/buyer-contact': { BUYER_BUSINESS_TYPES: ['Importer / Distributor', 'Other'],
    BUYER_FREQUENCIES: ['One-time', 'Monthly', 'Quarterly'], isBuyerFrequency: (value) => ['One-time', 'Monthly', 'Quarterly'].includes(value) },
});
const initial = { company: '', contact_name: '', country: '', phone: '', website: '', business_type: '' };
const html = renderToStaticMarkup(React.createElement(prompt.BuyerContactPrompt, { rfqId: 'r1', direct: true, initial, sent: true, locale: 'en', action: async () => {} }));
for (const name of ['company', 'contact_name', 'country', 'phone', 'website', 'business_type', 'frequency', 'rfq_id']) assert.ok(html.includes(`name="${name}"`), `Có ô ${name}`);
assert.ok(html.includes('Shared only with the supplier(s) you selected'));
const vi = renderToStaticMarkup(React.createElement(prompt.BuyerContactPrompt, { rfqId: 'r1', direct: false, initial, status: 'error', locale: 'vi', action: async () => {} }));
assert.ok(vi.includes('Cho nhà cung cấp biết ai đang hỏi') && vi.includes('Nhập tên công ty và tên của bạn.'));

console.log('✅ RFQ inquiry letter: nhà cung cấp đọc thư trước, ô tách từ thư ghi rõ nguồn; người mua bổ sung công ty sau khi gửi.');

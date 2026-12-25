// node --experimental-strip-types scripts/check-rfq-form-states.mjs
//
// Render thật form thư hỏi hàng (một màn hình) ở cả hai trạng thái:
//  - Vào từ trang sản phẩm: có thẻ "You are asking about", không hỏi tên sản phẩm, ô yêu cầu
//    tuỳ chọn, dòng "Product" tự tick, gợi ý MOQ và Incoterm của nhà cung cấp.
//  - Vào từ menu: hỏi tên sản phẩm và yêu cầu (bắt buộc), có ô đính kèm.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as jsx from 'react/jsx-runtime';
import * as rfqShippingModule from "../lib/rfq/shipping.ts";
import * as paymentTermsModule from "../lib/rfq/payment-terms.ts";
import * as countriesModule from "../lib/countries.ts";
import * as whatsappModule from "../lib/whatsapp.ts";

const file = 'app/(public)/rfq/rfq-form.tsx';
const output = ts.transpileModule(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const Icon = () => null;
const mocks = {
  react: React,
  'react/jsx-runtime': jsx,
  'next/navigation': { useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams('') },
  'next/link': { default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) },
  'lucide-react': new Proxy({}, { get: () => Icon }),
  './actions': { submitRfqAction: async () => ({ ok: true }) },
  '@/components/form-challenge': { FormChallenge: () => null },
  '@/components/buyer-enquiry-auth': { useBuyerEnquiryAuth: () => ({ email: null, requireBuyer() {} }) },
  '@/components/google-g-icon': { GoogleGIcon: () => null },
  '@/components/brand/vexim-icons': { VeximPaymentIcon: () => null },
  '@/app/(public)/buyer/sign-in/actions': { requestBuyerSignInAction: async () => ({ ok: true }) },
  '@/lib/i18n/buyer-auth': { buyerAuthMessages: { en: { errors: { generic: 'x' }, challenge: {} }, vi: { errors: { generic: 'y' }, challenge: {} } } },
  '@/lib/countries': countriesModule, '@/lib/whatsapp': whatsappModule,
  // Ô chọn nước thật có datalist 250 nước; ở đây chỉ cần ô nhập đúng id và giá trị.
  '@/components/country-input': { CountryInput: ({ id, value }) => React.createElement('input', { id, value, readOnly: true, 'data-country-input': '' }) },
  '@/lib/buyer/public-session-context': { usePublicSession: () => ({ buyerEmail: null }), usePublicSessionActions: () => ({ setSignedIn() {} }) },
  '@/components/ui': { cx: (...parts) => parts.filter(Boolean).join(' ') },
  '@/lib/rfq/input-limits': await import('../lib/rfq/input-limits.ts'),
  // Hiển thị của danh sách và mẫu kiểm ở check-rfq-requirement-check.mjs và trên trình duyệt.
  '@/components/rfq-requirement-check': { RequirementCheck: () => null, RfqExamplePanel: () => null },
  '@/lib/i18n/rfq-examples': await import('../lib/i18n/rfq-examples.ts'),
  '@/lib/rfq/requirement-check': await import('../lib/rfq/requirement-check.ts'),
  '@/lib/rfq/incoterms': await import('../lib/rfq/incoterms.ts'),
  '@/lib/rfq/grade-tags': await import('../lib/rfq/grade-tags.ts'),
  '@/lib/rfq/category-detect': await import('../lib/rfq/category-detect.ts'),
  '@/lib/i18n/rfq-form': await import('../lib/i18n/rfq-form.ts'),
  '@/lib/guides/buyer-pages': await import('../lib/guides/buyer-pages.ts'),
  '@/lib/rfq/shipping': rfqShippingModule,
  '@/lib/rfq/payment-terms': paymentTermsModule,
};
const mod = { exports: {} };
vm.runInNewContext(output, {
  module: mod, exports: mod.exports, process, console, Date, URLSearchParams, JSON, Math, Number, String, RegExp, Array, Object, Boolean,
  require: (key) => {
    assert.ok(key in mocks, `Unexpected import ${key} in ${file}`);
    return mocks[key];
  },
}, { filename: file });
const { RfqForm } = mod.exports;

const baseProps = {
  categories: [{ slug: 'cashew', name: 'Cashew kernels' }],
  categorySpecs: { cashew: { grades: ['W320', 'W240'], certs: ['HACCP'] } },
  initialProductId: 'p-1', initialCategory: 'cashew', initialProduct: 'Cashew Kernels W320',
  initialGrade: 'W320', initialSupplierIds: ['s-1'], initialSuppliers: [{ id: 's-1', name: 'Bình Phước Kernel Co.' }],
  wantsSamples: false, mode: 'quote',
};
const contextProduct = {
  id: 'p-1', name: 'Cashew Kernels W320', imageUrl: '/public-media/x.jpg',
  supplierName: 'Bình Phước Kernel Co.', supplierHref: '/suppliers/binh-phuoc',
  checks: ['Documents checked'], grade: 'W320', moq: '1 MT', incoterm: 'FOB',
  referencePrice: '$6.90–7.10/kg', priceUpdatedAt: '2 Nov 2026',
  packaging: '50 kg bag', leadTime: '21 days', exportPort: 'Cat Lai, HCMC',
  certificates: ['HACCP', 'BRCGS'],
};

const render = (props) => renderToStaticMarkup(React.createElement(RfqForm, props));
const withCard = render({ ...baseProps, contextProduct });
const menuOnly = render({ ...baseProps, initialProductId: null, initialGrade: '', initialSupplierIds: [], initialSuppliers: [] });
const signedIn = render({ ...baseProps, contextProduct, buyerEmail: 'buyer@example.com' });
const signedInMenu = render({ ...baseProps, initialProductId: null, initialGrade: '', initialSupplierIds: [], initialSuppliers: [], buyerEmail: 'buyer@example.com' });

/* Một màn hình: mọi ô và nút gửi cùng lúc */
for (const html of [withCard, menuOnly]) {
  for (const id of ['rfq-product_text', 'rfq-quantity', 'rfq-destination_country', 'rfq-shipment_month', 'rfq-incoterm', 'rfq-email', 'rfq-consent']) {
    assert.ok(html.includes(`id="${id}"`), `Form hiện ngay ô ${id}`);
  }
  assert.ok(html.includes('Verify email and send'), 'Nút gửi nằm ngay trên form');
  assert.ok(!html.includes('aria-current="step"') && !html.includes('Continue'), 'Không còn thanh bước');
  for (const gone of ['id="rfq-company"', 'id="rfq-contact_name"', 'id="rfq-country"', 'Target price', 'Add details']) {
    assert.ok(!html.includes(gone), `Form không còn "${gone}"`);
  }
  assert.ok(html.includes('Use a template'), 'Có nút mẫu thư');
  assert.ok(!/Write with AI|AI-powered/.test(html), 'Không có chữ quảng cáo AI');
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 2, 'Một ô đồng ý bắt buộc và một ô nhận tin tuỳ chọn');
  assert.ok(html.includes('Confirm with Google') && html.includes('/api/auth/google/buyer/start?next='), 'Vẫn có lựa chọn Google');
  assert.ok(!html.includes('id="rfq-code"'), 'Ô mã chỉ hiện sau khi đã gửi mã');
  assert.ok(!/quote within|within 24 hours/i.test(html), 'Không hứa thời gian báo giá');
}

/* Vào từ menu: hỏi tên sản phẩm và yêu cầu */
assert.ok(menuOnly.includes('id="rfq-product_name"') && menuOnly.includes('Product name'), 'RFQ chung hỏi tên sản phẩm');
assert.match(menuOnly, /Your requirements <span class="text-red-500">\*<\/span>/, 'Yêu cầu bắt buộc ở RFQ chung');
assert.ok(menuOnly.includes('Spec sheet or photos (optional)') && menuOnly.includes('Up to 3 files, 2 MB each.'), 'RFQ chung có ô đính kèm');
assert.ok(menuOnly.includes('appears on the buying requests board after Vexim checks it, with my contact details partly hidden'), 'Ô đồng ý RFQ chung nói rõ lên bảng, liên hệ che một phần');
assert.ok(menuOnly.includes('Up to 8 suppliers can open it to see my company, name, email and phone'), 'Nói rõ nhà cung cấp mở RFQ thấy liên hệ');
for (const absent of ['You are asking about', 'Supplier holds:', 'Supplier MOQ:']) assert.ok(!menuOnly.includes(absent), `Menu không có "${absent}"`);

assert.ok(!menuOnly.includes('<aside') && !/\d\/\d required/.test(menuOnly), 'Bỏ thẻ tiến độ cạnh form (chủ sàn 23/12/2026)');
assert.ok(!menuOnly.includes('id="rfq-managed"'), 'Dịch vụ chưa mở thì không có ô tick nhờ Vexim');
const managedMenu = render({ ...baseProps, initialProductId: null, initialGrade: '', initialSupplierIds: [], initialSuppliers: [], managedOption: true });
assert.ok(managedMenu.indexOf('id="rfq-managed"') > managedMenu.indexOf('id="rfq-email"') && managedMenu.indexOf('id="rfq-managed"') < managedMenu.indexOf('id="rfq-consent"'), 'Ô tick nằm cuối form, ngay trên ô đồng ý');
assert.equal(managedMenu.split('id="rfq-phone"').length, 2, 'Chỉ một ô điện thoại, nằm cạnh email');
assert.ok(managedMenu.includes('appears on the buying requests board'), 'Chưa tick thì vẫn là đăng công khai');
assert.ok(!render({ ...baseProps, contextProduct, managedOption: true }).includes('id="rfq-managed"'), 'Hỏi giá đích danh không có ô tick này');

/* Mở từ trang sản phẩm */
for (const needle of ['You are asking about', 'Cashew Kernels W320', 'Bình Phước Kernel Co.', '✓ Documents checked', 'Supplier holds:', 'HACCP',
  'See certificates', '/suppliers/binh-phuoc#certificates', 'Your requirements (optional)', 'Anything specific about this product?',
  'Supplier MOQ: 1 MT', 'Packaging and lead time', '$6.90–7.10/kg', 'updated 2 Nov 2026', 'reference price is FOB.',
  'This request goes straight to the selected supplier.', 'If it does not work out, post a buying request instead.']) {
  assert.ok(withCard.includes(needle), `Thẻ sản phẩm phải render "${needle}"`);
}
assert.ok(!withCard.includes('id="rfq-product_name"'), 'Có thẻ sản phẩm thì không hỏi tên sản phẩm');
assert.ok(!withCard.includes('Spec sheet or photos'), 'RFQ đích danh không có ô đính kèm');
assert.ok(withCard.includes('with only the supplier(s) I selected') && withCard.includes('Terms of Service') && withCard.includes('Privacy Policy'));

/* Đã đăng nhập: không hỏi email, gửi ngay */
assert.ok(!signedIn.includes('id="rfq-email"') && signedIn.includes('Sending as') && signedIn.includes('buyer@example.com'), 'Đã đăng nhập: hiện email của phiên');
assert.ok(signedIn.includes('Send request') && !signedIn.includes('Verify email and send') && !signedIn.includes('Confirm with Google'));

/* Chip grade chỉ thuộc đúng ngành hàng đang hỏi */
const { relevantGradeTags } = await import('../lib/rfq/grade-tags.ts');
const coffeeTea = ['Robusta G1 S18', 'Robusta G2 S16', 'Arabica S18'];
const slug = 'coffee-tea-specialty-beverages';
assert.deepEqual(
  relevantGradeTags(coffeeTea, { categorySlug: slug, context: 'Vietnam Special Thai Nguyen Green Tea Assam Type', strict: true }),
  [], 'Sản phẩm trà không nhận chip grade cà phê');
assert.deepEqual(
  relevantGradeTags(coffeeTea, { categorySlug: slug, context: 'Vietnam Green Robusta Coffee Beans Grade 1', strict: true }),
  coffeeTea, 'Sản phẩm cà phê vẫn có chip grade cà phê');
assert.deepEqual(
  relevantGradeTags(coffeeTea, { categorySlug: slug, context: 'Premium Vietnam beverage', strict: true }),
  [], 'Sản phẩm trong danh mục gộp mà tên không rõ ngành → không đoán');
assert.deepEqual(relevantGradeTags(coffeeTea, { categorySlug: slug, context: '' }), coffeeTea, 'RFQ chung chưa gõ gì → giữ grade của danh mục');
assert.deepEqual(relevantGradeTags(coffeeTea, { categorySlug: slug, context: 'Black tea OP for blending' }), [], 'RFQ chung gõ "tea" → bỏ grade cà phê');
const anise = ['Cassia whole', 'Cassia split', 'Star anise', 'Star anise oil'];
assert.deepEqual(
  relevantGradeTags(anise, { categorySlug: 'cinnamon-star-anise', context: 'Premium Star Anise Vietnam Autumn Crop', strict: true }),
  ['Star anise', 'Star anise oil'], 'Hoa hồi không nhận chip quế');
const cashew = ['W180', 'W240', 'W320', 'LP'];
assert.deepEqual(relevantGradeTags(cashew, { categorySlug: 'cashew-kernels', context: 'Cashew kernels', strict: true }), cashew, 'Grade trung tính giữ nguyên');

/* Đoán danh mục và gợi ý theo danh mục */
const { detectCategory, categoryHint } = await import('../lib/rfq/category-detect.ts');
const cats = [{ slug: 'cashew-kernels' }, { slug: 'cashew' }, { slug: 'rice' }, { slug: 'noodles' }, { slug: 'pepper-spices' },
  { slug: 'pepper' }, { slug: 'cinnamon-star-anise' }, { slug: 'coffee' }, { slug: 'shrimp' }];
assert.equal(detectCategory('Cashew kernels W320 for snack brands', cats), 'cashew', 'Hạt điều: danh mục gọn nhất');
assert.equal(detectCategory('Jasmine rice, 5% broken', cats), 'rice');
assert.equal(detectCategory('Rice paper 22 cm for spring rolls', cats), 'noodles', '"Rice paper" không bị nhận là gạo');
assert.equal(detectCategory('Black pepper 500 g/l', cats), 'pepper', 'Hồ tiêu vào danh mục tiêu, không vào nhóm cha');
assert.equal(detectCategory('Star anise autumn crop', cats), 'cinnamon-star-anise');
assert.equal(detectCategory('Robusta S18', cats), 'coffee');
assert.equal(detectCategory('Frozen vannamei', cats), 'shrimp');
assert.equal(detectCategory('Peppermint oil', cats), null, 'Không khớp nửa từ');
assert.equal(detectCategory('Durian', cats), null, 'Không đoán bừa');
assert.equal(detectCategory('Honey', cats), null, 'Danh mục không mở thì không chọn');
assert.match(categoryHint('cashew-kernels'), /W320/);
assert.equal(categoryHint('processed-foods'), null);
for (const slug of ['cashew', 'rice', 'pepper', 'coffee', 'shrimp', 'noodles']) {
  assert.doesNotMatch(categoryHint(slug), /\d+\s*(%|kg|g\/l|mm|MT)/i, `Gợi ý ${slug} không chứa con số yêu cầu`);
}

/* Liên hệ từ RFQ trước: chỉ bản người mua tự gõ, đúng email */
const { latestRfqContact } = await import('../lib/rfq/buyer-profile.ts');
const contact = (email, extra = {}) => ({ buyer_contact_consent_source: 'rfq_form', buyer_contact: { company: 'Euro Nuts GmbH', contact_name: 'K. Weber', email, country: 'Germany', phone: '+49 1', website: null, business_type: 'Importer / Distributor' }, ...extra });
assert.equal(latestRfqContact([], 'a@b.co'), null);
assert.equal(latestRfqContact([{ created_at: '2026-12-01', specs: contact('other@x.de') }], 'k@x.de'), null, 'Không lấy liên hệ của email khác');
assert.equal(latestRfqContact([{ created_at: '2026-12-01', specs: contact('k@x.de', { buyer_contact_consent_source: 'staff_entry' }) }], 'k@x.de'), null, 'Không lấy bản nhân viên nhập thay');
const picked = latestRfqContact([
  { created_at: '2026-11-01', specs: contact('k@x.de') },
  { created_at: '2026-12-01', specs: { ...contact('K@X.de'), buyer_contact: { ...contact('K@X.de').buyer_contact, company: 'Newer GmbH' } } },
], ' k@x.de ');
assert.equal(picked.company, 'Newer GmbH', 'Lấy RFQ mới nhất, email không phân biệt hoa thường');
assert.ok(!('email' in picked), 'Không trả email: email luôn lấy từ phiên');
const route = readFileSync(new URL('../app/api/buyer/rfq/profile/route.ts', import.meta.url), 'utf8');
assert.match(route, /getBuyerSession\(\)/);
assert.match(route, /status: 401/, 'Chưa đăng nhập thì không trả gì');
assert.match(route, /"Cache-Control": "no-store"/);

/* Tiếng Việt (?lang=vi): toàn bộ chữ trên form theo từ điển lib/i18n/rfq-form.ts, link giữ ?lang=vi */
const viMenu = render({ ...baseProps, initialProductId: null, initialGrade: '', initialSupplierIds: [], initialSuppliers: [], lang: 'vi' });
for (const text of ['Yêu cầu của bạn', 'Tên sản phẩm', 'Số lượng', 'Quốc gia nhập khẩu', 'Cảng đích', 'Nhập email của bạn', 'Xác minh email và gửi', 'Dùng mẫu']) {
  assert.ok(viMenu.includes(text), `Form tiếng Việt có "${text}"`);
}
for (const text of ['Verify email and send', 'Use a template', 'Your request', 'Destination country', 'Destination port']) {
  assert.ok(!viMenu.includes(text), `Form tiếng Việt không còn "${text}"`);
}
assert.ok(render({ ...baseProps, initialProductId: null, initialGrade: '', initialSupplierIds: [], initialSuppliers: [], lang: 'vi', managedOption: true })
  .includes('href="/how-it-works/vexim-sourcing?lang=vi#fees"'), 'Link trong form giữ tiếng Việt và mở thẳng biểu phí');
const viDirect = render({ ...baseProps, lang: 'vi' });
assert.ok(viDirect.includes('Bạn đang hỏi giá') && !viDirect.includes('RFQ'), 'Hỏi giá nhà cung cấp, không dùng chữ RFQ');

console.log('✅ RFQ form states: thư hỏi hàng một màn hình; có thẻ sản phẩm thì không hỏi tên, yêu cầu tuỳ chọn; vào từ menu bắt buộc tên và yêu cầu; đã đăng nhập thì gửi ngay.');

// node --experimental-strip-types scripts/check-rfq-form-states.mjs
//
// Render thật component form RFQ ở cả hai trạng thái để chặn lỗi "hai chế độ lẫn vào nhau":
//  - Vào từ trang sản phẩm: có thẻ "You are asking about", ô yêu cầu đổi thành
//    "Your requirements" (tuỳ chọn), dòng "Product" tự tick, và các gợi ý MOQ/cảng/incoterm.
//  - Vào từ menu: không có thẻ, nhãn vẫn là "What do you need?" và bắt buộc.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as jsx from 'react/jsx-runtime';
import * as rfqShippingModule from "../lib/rfq/shipping.ts";
import * as countriesModule from "../lib/countries.ts";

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
  '@/app/(public)/buyer/sign-in/actions': { requestBuyerSignInAction: async () => ({ ok: true }), verifyBuyerCodeAction: async () => ({ ok: true }) },
  '@/lib/i18n/buyer-auth': { buyerAuthMessages: { en: { errors: { generic: 'x' }, challenge: {} } } },
  '@/lib/countries': countriesModule,
  // Ô chọn nước thật có datalist 250 nước; ở đây chỉ cần ô nhập đúng id và giá trị.
  '@/components/country-input': { CountryInput: ({ id, value }) => React.createElement('input', { id, value, readOnly: true, 'data-country-input': '' }) },
  '@/lib/buyer/public-session-context': { usePublicSession: () => ({ buyerEmail: null }), usePublicSessionActions: () => ({ setSignedIn() {} }) },
  '@/components/ui': { cx: (...parts) => parts.filter(Boolean).join(' ') },
  '@/lib/rfq/input-limits': await import('../lib/rfq/input-limits.ts'),
  '@/lib/rfq/grade-tags': await import('../lib/rfq/grade-tags.ts'),
  '@/lib/rfq/category-detect': await import('../lib/rfq/category-detect.ts'),
  '@/lib/rfq/shipping': rfqShippingModule,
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

// Form 3 bước: render từng bước bằng `initialStep` (trang thật luôn mở ở bước 1).
const renderSteps = (props) => [1, 2, 3].map((initialStep) => renderToStaticMarkup(React.createElement(RfqForm, { ...props, initialStep })));
const cardSteps = renderSteps({ ...baseProps, contextProduct });
const withCard = cardSteps.join('\n');
// Vào từ menu: không chỉ định nhà cung cấp, cũng không có sản phẩm nguồn.
const menuSteps = renderSteps({ ...baseProps, initialProductId: null, initialGrade: '', initialSupplierIds: [], initialSuppliers: [] });
const menuOnly = menuSteps.join('\n');
const signedIn = renderToStaticMarkup(React.createElement(RfqForm, { ...baseProps, contextProduct, buyerEmail: 'buyer@example.com', initialStep: 2 }));
const signedInReview = renderToStaticMarkup(React.createElement(RfqForm, { ...baseProps, contextProduct, buyerEmail: 'buyer@example.com', initialStep: 3 }));

/* Bước nào hiện ô nào */
const [step1, step3, step4] = cardSteps;
const step2 = step1; // Số lượng và giao hàng nay nằm ngay ở bước 1.
assert.ok(step1.includes('Your requirements') && step1.includes('id="rfq-quantity"') && step1.includes('id="rfq-destination_country"') && !step1.includes('id="rfq-company"'), 'Bước 1: yêu cầu, số lượng và nơi giao');
assert.ok(step1.includes('Supplier MOQ: 1 MT'), 'Bước 1 có gợi ý MOQ dưới số lượng');
assert.ok(step3.includes('id="rfq-company"') && step3.includes('Your contact details') && !step3.includes('id="rfq-consent"') && !step3.includes('Supplier MOQ'), 'Bước 2: liên hệ, chưa gửi');
assert.ok(step4.includes('Review and send') && step4.includes('id="rfq-consent"') && !step4.includes('id="rfq-company"'), 'Bước 3: xem lại, đồng ý và gửi');
for (const html of cardSteps) {
  for (const label of ['Your request', 'Contact', 'Review']) assert.ok(html.includes(label), `Thanh bước có "${label}"`);
  assert.ok(!html.includes('Quantity and delivery'), 'Không còn bước Số lượng riêng');
  assert.ok(html.includes('aria-current="step"'), 'Thanh bước đánh dấu bước hiện tại');
}
assert.ok(step1.includes('Continue') && !step1.includes(' Back</button>'), 'Bước 1 chỉ có Continue');
assert.ok(step3.includes('Continue') && step3.includes(' Back</button>'), 'Bước Liên hệ có Back và Continue');
assert.ok(!step4.includes('Continue') && step4.includes(' Back</button>'), 'Bước Xem lại có Back và nút gửi');
assert.ok(![step1, step3].some((html) => html.includes('Verify email and send') || html.includes('Send request')), 'Chỉ bước Xem lại mới gửi');

/* Bước Xem lại: tóm tắt có nút sửa, một ô đồng ý */
for (const needle of ['Edit your request', 'Edit contact', 'Cashew Kernels W320', 'Not filled in']) {
  assert.ok(step4.includes(needle), `Bước Xem lại có "${needle}"`);
}
assert.equal((step4.match(/type="checkbox"/g) ?? []).length, 2, 'Một ô đồng ý bắt buộc và một ô nhận tin tuỳ chọn');
assert.ok(step4.includes('with only the supplier(s) I selected') && step4.includes('Terms of Service') && step4.includes('Privacy Policy'), 'Ô đồng ý của RFQ đích danh nêu phạm vi chia sẻ');
assert.ok(menuSteps[2].includes('They see my contact details only if I share them or choose their quote.'), 'Ô đồng ý của RFQ chung: liên hệ chỉ chia sẻ khi người mua chọn');
assert.ok(menuSteps[2].includes('>Files<') && !step4.includes('>Files<'), 'Chỉ RFQ chung tóm tắt tệp đính kèm');

/* Chưa đăng nhập: nhập email ở bước 3, xác thực bằng mã 6 số ở bước 4 */
assert.match(step3, /<input id="rfq-email"(?![^>]*readonly)/i, 'Khách chưa đăng nhập gõ email công việc trong form');
assert.ok(step3.includes('At the last step we email you a 6-digit code to confirm it. No password needed.'), 'Báo trước bước xác thực email');
assert.ok(step4.includes('Verify email and send') && step4.includes('Your request is sent after you enter it.'), 'Nút gửi nói rõ cần xác thực email');
assert.ok(step4.includes('Confirm with Google') && step4.includes('/api/auth/google/buyer/start?next='), 'Vẫn có lựa chọn Google');
assert.ok(!step4.includes('id="rfq-code"'), 'Ô mã chỉ hiện sau khi đã gửi mã');
/* Đã đăng nhập: email của phiên, chỉ đọc */
assert.match(signedIn, /id="rfq-email"[^>]*readOnly|readonly[^>]*id="rfq-email"|id="rfq-email"[^>]*readonly/i, 'Email của phiên hiện ở dạng chỉ đọc');
assert.ok(signedIn.includes('value="buyer@example.com"') && signedIn.includes('Signed in with this email.'), 'Đã đăng nhập thì không hỏi xác thực email');
assert.ok(signedInReview.includes('Send request') && !signedInReview.includes('Verify email and send') && !signedInReview.includes('Confirm with Google'), 'Đã đăng nhập: gửi ngay, không hỏi mã');
assert.ok(signedIn.includes('2/7 required'), 'Email của phiên được tính là đã điền');

/* Tệp đính kèm chỉ ở RFQ chung */
assert.ok(menuSteps[0].includes('Spec sheet or photos (optional)') && menuSteps[0].includes('Up to 3 files, 2 MB each.'), 'RFQ chung có ô đính kèm');
assert.ok(!step1.includes('Spec sheet or photos'), 'RFQ đích danh không có ô đính kèm');

/* Cột phải gọn: tiến độ theo bước + link quy trình; không lặp nhãn đầu trang */
for (const needle of ['Tips for better quotes', 'Free for buyers.', 'Vexim never holds your funds', 'Your contact stays private.', 'Vexim reviews it within 1 business day']) {
  assert.ok(!step1.includes(needle) && !menuSteps[0].includes(needle), `Cột phải không lặp "${needle}"`);
}
assert.ok(step1.includes('href="/how-it-works"') && menuSteps[0].includes('href="/how-it-works"'), 'Cột phải có link How it works');
assert.ok(menuSteps[0].includes('What you need') && !menuSteps[0].includes('>Work email<'), 'Bước 1 chỉ liệt kê ô bắt buộc của bước 1');
assert.ok(menuSteps[1].includes('>Work email<') && !menuSteps[1].includes('>Destination country<'), 'Bước Liên hệ chỉ liệt kê ô liên hệ');
assert.ok(menuSteps[0].includes('>Destination country<') && menuSteps[0].includes('>Quantity<'), 'Bước 1 liệt kê số lượng và nơi giao');
assert.ok(menuSteps[0].includes('Include grade, size, moisture and any certificates you need.'), 'Gợi ý cách viết nằm dưới ô mô tả');
assert.ok(!/quote within|within 24 hours/i.test(menuOnly), 'Không hứa thời gian báo giá');

/* Trạng thái 1: mở từ trang sản phẩm */
for (const needle of [
  'You are asking about',
  'Cashew Kernels W320',
  'Bình Phước Kernel Co.',
  '✓ Documents checked',
  'Supplier holds:',
  'HACCP',
  'See certificates',
  '/suppliers/binh-phuoc#certificates',
  'Your requirements',
  'Anything specific about this product?',
  'Supplier MOQ: 1 MT',
  'Packaging and lead time',
  '$6.90–7.10/kg',
  'updated 2 Nov 2026',
  'This request goes straight to the selected supplier.',
  'If it does not work out, post a buying request instead.',
  '1/7 required',
]) {
  assert.ok(withCard.includes(needle), `Thẻ sản phẩm phải render "${needle}"`);
}
assert.ok(!withCard.includes('1/3 approved'), 'Không được hiện "x/3 approved"');
assert.ok(!withCard.includes('Only Vexim sees it'), 'Đã bỏ câu chú thích dưới ô chia sẻ giá mục tiêu');
assert.ok(!withCard.includes('What do you need?'), 'Có thẻ sản phẩm thì không còn nhãn mô tả sản phẩm');

// Mục "Add details" của mỗi bước đóng khi vào bước, kể cả khi URL đã có grade (W320).
for (const html of cardSteps.slice(0, 2)) {
  assert.ok(html.includes('aria-expanded="false"'), 'Mục chi tiết đóng mặc định');
  assert.ok(!html.includes('id="rfq-details"'), 'Nội dung chi tiết chưa render khi đang đóng');
}
assert.ok(step3.includes('Phone / WhatsApp (optional)'), 'Phone / WhatsApp hiện ngay ở bước Liên hệ');
// 17/12/2026: giá mục tiêu, Incoterm, tháng cần hàng, vận chuyển và chứng nhận nằm trong Add details (đóng).
for (const label of ['Target price (optional)', 'Incoterm (optional)', 'When do you need it? (optional)', 'Shipping method (optional)', 'Required certificates']) {
  assert.ok(!step1.includes(label), `${label} nằm trong mục chi tiết đang đóng`);
}
assert.ok(!withCard.includes('Private note'), 'Form gửi thẳng NCC không có ghi chú riêng cho Vexim');
// Sản phẩm đã có danh mục + grade → mục chi tiết bước 1 không nhắc Category/Grade.
assert.ok(step1.includes('Packaging, target price, incoterm, certificates, port and samples. Helps suppliers quote accurately.'), 'Tóm tắt bước 1 bỏ Category/Grade khi đã biết từ sản phẩm');
assert.ok(step3.includes('Website, business type. Helps'), 'Form gửi thẳng NCC: chi tiết bước 3 không có ghi chú cho Vexim');

/* Trạng thái 2: vào từ menu */
for (const needle of ['What do you need?', 'What you need', '0/7 required', 'Describe what you need.', 'Category, grade, packaging, target price', 'Website, business type, notes for Vexim.']) {
  assert.ok(menuOnly.includes(needle), `Trạng thái menu phải render "${needle}"`);
}
for (const absent of ['You are asking about', 'Your requirements', 'Supplier holds:', 'Supplier MOQ:']) {
  assert.ok(!menuOnly.includes(absent), `Trạng thái menu không được có "${absent}"`);
}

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

console.log('✅ RFQ form states: 3 bước đúng ô, bước Xem lại có một ô đồng ý, khách xác thực email lúc gửi; có thẻ sản phẩm thì "Your requirements" tuỳ chọn + Product tự tick; vào từ menu vẫn bắt buộc mô tả.');

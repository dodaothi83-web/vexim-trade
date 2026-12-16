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

// Form 4 bước: render từng bước bằng `initialStep` (trang thật luôn mở ở bước 1).
const renderSteps = (props) => [1, 2, 3, 4].map((initialStep) => renderToStaticMarkup(React.createElement(RfqForm, { ...props, initialStep })));
const cardSteps = renderSteps({ ...baseProps, contextProduct });
const withCard = cardSteps.join('\n');
// Vào từ menu: không chỉ định nhà cung cấp, cũng không có sản phẩm nguồn.
const menuSteps = renderSteps({ ...baseProps, initialProductId: null, initialGrade: '', initialSupplierIds: [], initialSuppliers: [] });
const menuOnly = menuSteps.join('\n');
const signedIn = renderToStaticMarkup(React.createElement(RfqForm, { ...baseProps, contextProduct, buyerEmail: 'buyer@example.com', initialStep: 3 }));
const signedInReview = renderToStaticMarkup(React.createElement(RfqForm, { ...baseProps, contextProduct, buyerEmail: 'buyer@example.com', initialStep: 4 }));

/* Bước nào hiện ô nào */
const [step1, step2, step3, step4] = cardSteps;
assert.ok(step1.includes('Your requirements') && !step1.includes('id="rfq-quantity"') && !step1.includes('id="rfq-company"'), 'Bước 1 chỉ có sản phẩm và quy cách');
assert.ok(step2.includes('Supplier MOQ: 1 MT') && step2.includes('Required certificates') && !step2.includes('id="rfq-product_text"') && !step2.includes('id="rfq-company"'), 'Bước 2: số lượng, giá, giao hàng, chứng nhận');
assert.ok(step3.includes('id="rfq-company"') && step3.includes('Your contact details') && !step3.includes('id="rfq-consent"') && !step3.includes('Supplier MOQ'), 'Bước 3: liên hệ, chưa gửi');
assert.ok(step4.includes('Review and send') && step4.includes('id="rfq-consent"') && !step4.includes('id="rfq-company"'), 'Bước 4: xem lại, đồng ý và gửi');
for (const html of cardSteps) {
  for (const label of ['Product', 'Quantity and delivery', 'Contact', 'Review']) assert.ok(html.includes(label), `Thanh bước có "${label}"`);
  assert.ok(html.includes('aria-current="step"'), 'Thanh bước đánh dấu bước hiện tại');
}
assert.ok(step1.includes('Continue') && !step1.includes(' Back</button>'), 'Bước 1 chỉ có Continue');
assert.ok(step2.includes('Continue') && step2.includes(' Back</button>'), 'Bước 2 có Back và Continue');
assert.ok(step3.includes('Continue') && step3.includes(' Back</button>'), 'Bước 3 có Back và Continue');
assert.ok(!step4.includes('Continue') && step4.includes(' Back</button>'), 'Bước 4 có Back và nút gửi');
assert.ok(![step1, step2, step3].some((html) => html.includes('Verify email and send') || html.includes('Send request')), 'Chỉ bước 4 mới gửi');

/* Bước 4: tóm tắt có nút sửa, một ô đồng ý */
for (const needle of ['Edit product', 'Edit quantity and delivery', 'Edit contact', 'Cashew Kernels W320', 'Not filled in']) {
  assert.ok(step4.includes(needle), `Bước Xem lại có "${needle}"`);
}
assert.equal((step4.match(/type="checkbox"/g) ?? []).length, 2, 'Một ô đồng ý bắt buộc và một ô nhận tin tuỳ chọn');
assert.ok(step4.includes('with only the supplier(s) I selected') && step4.includes('Terms of Service') && step4.includes('Privacy Policy'), 'Ô đồng ý của RFQ đích danh nêu phạm vi chia sẻ');
assert.ok(menuSteps[3].includes('They see my contact details only if I share them or choose their quote.'), 'Ô đồng ý của RFQ chung: liên hệ chỉ chia sẻ khi người mua chọn');
assert.ok(menuSteps[3].includes('>Files<') && !step4.includes('>Files<'), 'Chỉ RFQ chung tóm tắt tệp đính kèm');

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
assert.ok(menuSteps[2].includes('>Work email<') && !menuSteps[2].includes('>Destination country<'), 'Bước 3 chỉ liệt kê ô liên hệ');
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
for (const html of cardSteps.slice(0, 3)) {
  assert.ok(html.includes('aria-expanded="false"'), 'Mục chi tiết đóng mặc định');
  assert.ok(!html.includes('id="rfq-details"'), 'Nội dung chi tiết chưa render khi đang đóng');
}
assert.ok(step3.includes('Phone / WhatsApp (optional)'), 'Phone / WhatsApp hiện ngay ở bước 3');
assert.ok(step2.includes('Target price (optional)') && step2.includes('Incoterm (optional)') && step2.includes('When do you need it? (optional)') && step2.includes('Shipping method (optional)'), 'Giá mục tiêu, Incoterm, thời gian cần hàng và vận chuyển hiện ngay ở bước 2');
assert.ok(step2.includes("Supplier&#x27;s reference price is FOB."), 'Incoterm gợi ý theo giá tham khảo của NCC');
assert.ok(step2.includes('Express courier (DHL, FedEx, UPS)'), 'Danh sách phương thức vận chuyển');
assert.ok(!withCard.includes('Private note'), 'Form gửi thẳng NCC không có ghi chú riêng cho Vexim');
// Sản phẩm đã có danh mục + grade → mục chi tiết bước 1 không nhắc Category/Grade.
assert.ok(step1.includes('Packing. Helps suppliers quote accurately.'), 'Tóm tắt bước 1 bỏ Category/Grade khi đã biết từ sản phẩm');
assert.ok(step2.includes('Port, purchase frequency, samples.'), 'Tóm tắt chi tiết bước 2');
assert.ok(step3.includes('Website, business type. Helps'), 'Form gửi thẳng NCC: chi tiết bước 3 không có ghi chú cho Vexim');

/* Trạng thái 2: vào từ menu */
for (const needle of ['What do you need?', 'What you need', '0/7 required', 'Describe what you need.', 'Category, grade, packing.', 'Website, business type, notes for Vexim.']) {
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

console.log('✅ RFQ form states: 4 bước đúng ô, bước Xem lại có một ô đồng ý, khách xác thực email lúc gửi; có thẻ sản phẩm thì "Your requirements" tuỳ chọn + Product tự tick; vào từ menu vẫn bắt buộc mô tả.');

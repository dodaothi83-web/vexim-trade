// node --experimental-strip-types scripts/check-rfq-buyer-followup.mjs
// Sau khi gửi RFQ: báo giá đứng trước form công ty, có thời gian duyệt, link báo giá trong chat thành nút.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hideQuoteLink, splitQuoteLink } from '../lib/chat/quote-link.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const href = '/buyer/account/requests/r1/offers/m1';
const url = `https://www.veximtrade.com${href}`;
assert.deepEqual(splitQuoteLink(`Quotation · RFQ-1\nPrice: 6.85 USD / kg\n\nView the full quote: ${url}`), { text: 'Quotation · RFQ-1\nPrice: 6.85 USD / kg', href });
assert.equal(splitQuoteLink(`Báo giá\n\nXem báo giá đầy đủ: ${url}`).href, href, 'Tin đã dịch vẫn có nút');
assert.equal(splitQuoteLink(`Xem ${url} giúp tôi`).href, null, 'Chỉ tách khi link đứng cuối tin');
assert.equal(splitQuoteLink('https://evil.test/a').href, null);
assert.equal(splitQuoteLink(`https://evil.test${href}`).href, href, 'Bỏ tên miền: luôn mở trang trong Vexim');
assert.equal(hideQuoteLink('Quotation · RFQ-1 Valid until: 2027-01-31 View the full quote: https://www…'), 'Quotation · RFQ-1 Valid until: 2027-01-31');

const detail = read('components/buyer-enquiry-detail.tsx');
assert.ok(detail.indexOf('{contactPrompt && ') > detail.indexOf('id="quotes-title"'), 'Báo giá đứng trước form công ty');
assert.ok(detail.indexOf('{topPrompt && ') < detail.indexOf('id="quotes-title"'), 'Việc phải xác nhận đứng trên cùng');
assert.match(detail, /within 1 working day/);
assert.match(read('lib/email/rfq.ts'), /within 1 working day/, 'Email và trang nói cùng thời gian duyệt');

assert.doesNotMatch(read('lib/chat/buyer-labels.ts'), /is not shared with the supplier/, 'Khung chat không nói ngược với ô đồng ý trên form RFQ');
const copy = read('lib/i18n/rfq-form.ts');
assert.doesNotMatch(copy, /always stay private|luôn được bảo mật|inquiry is|Send inquiry/);
assert.match(read('app/(public)/rfq/rfq-form.tsx'), /purpose: "request"/, 'Email mã nói đúng việc đang làm');
console.log('✅ RFQ buyer follow-up: báo giá lên trước, có thời gian duyệt, nút xem báo giá trong chat.');

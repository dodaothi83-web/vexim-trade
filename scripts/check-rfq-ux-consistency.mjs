// Public, buyer and CRM entry points must describe the same direct-vs-Vexim RFQ flow.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
function load(path, mocks = {}) {
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(read(path), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText, { module, exports: module.exports, Intl, Date, console: { error() {} },
    require(id) { if (id === 'react/jsx-runtime') return jsx; assert.ok(id in mocks, `${path}: unexpected ${id}`); return mocks[id]; } });
  return module.exports;
}
const link = { default: ({ children, prefetch: _prefetch, ...props }) => React.createElement('a', props, children) };
const icons = new Proxy({}, { get: () => () => null });
const channel = load('lib/rfq/channel.ts');
const copy = load('lib/rfq/portal-copy.ts');
const productText = load('lib/rfq/product-text.ts');
const detail = load('components/buyer-enquiry-detail.tsx', {
  '@/lib/rfq/board-reject': { boardRejectReason: () => null },
  'next/link': link, 'lucide-react': icons, '@/components/ui': { Breadcrumbs: () => null },
  '@/lib/rfq/payment-terms': load('lib/rfq/payment-terms.ts'), '@/lib/rfq/buyer-labels': load('lib/rfq/buyer-labels.ts'),
  '@/lib/rfq/portal-copy': copy, '@/lib/rfq/channel': channel, '@/lib/rfq/product-text': productText,
  '@/lib/buyer/account-lang': { accountLink: (href, locale) => locale === 'vi' ? `${href}${href.includes('?') ? '&' : '?'}lang=vi` : href },
  '@/components/rfq-supplier-chat-button': { RfqSupplierChatButton: ({ children, href, testId, supplierId, draft }) =>
    React.createElement('a', { href, 'data-testid': testId, 'data-supplier': supplierId, 'data-draft': draft }, children) },
});
const buyer = { email: 'buyer@example.com', company: 'Buyer Co' };
const quote = { id: 'match-1', supplier: 'Chosen Supplier', price: '$6.25/kg' };
const base = { id: 'rfq-1', code: 'RFQ-1', status: 'quoted', product_text: 'Cashew W320',
  source_page: '/rfq', preferred_supplier_ids: ['supplier-1'], source_product_id: null, specs: {} };
const view = (rfq, locale, quotes = []) => renderToStaticMarkup(React.createElement(detail.BuyerEnquiryDetail, { rfq, buyer, locale, quotes }));
// A product-page RFQ stores "<product>. <buyer requirements>": screens show them apart.
{
  const name = 'IQF Frozen Passion Fruit - OEM Private Label';
  const split = (text, ref) => ({ ...productText.splitRfqProductText(text, ref) });
  assert.deepEqual(split(`${name}. Tôi muốn mua việt quất`, name), { product: name, requirements: 'Tôi muốn mua việt quất' });
  assert.deepEqual(split(name, name), { product: name, requirements: null }, 'Nothing typed → no requirement row');
  assert.deepEqual(split('Cashew W320 for EU', null), { product: 'Cashew W320 for EU', requirements: null }, 'General RFQ text is the product');
  assert.deepEqual(split('Other product. note', name), { product: 'Other product. note', requirements: null }, 'Edited text never loses words');
  assert.equal(productText.rfqProductRefName({ product_ref: { id: 'p', name } }), name);
  const html = renderToStaticMarkup(React.createElement(detail.BuyerEnquiryDetail, { rfq: { ...base, status: 'matching',
    product_text: `${name}. Tôi muốn mua việt quất`, specs: { product_ref: { id: 'p', name } } }, buyer, locale: 'en' }));
  assert.ok(html.includes(`>${name}</dd>`), 'Product row shows only the product');
  assert.match(html, /Your requirements<\/dt><dd[^>]*>Tôi muốn mua việt quất<\/dd>/);
  const submit = read('lib/rfq/submit.ts');
  assert.match(submit, /product: sourceProduct \? sourceProduct\.name : typedName \|\| buyerProductTitle\(productText\) \|\| productText,/, 'CRM Mặt hàng is the product only');
  assert.match(submit, /sourceProduct \? null : typedName \? extraText \|\| null : buyerRequestMessage\(productText\)/, 'A general RFQ letter goes to the CRM requirement line');
  assert.match(submit, /raw\.certifications, sourceProduct \? extraText : null\]/, 'Buyer requirements go to the CRM requirement line');
  for (const path of ['app/crm/rfqs/[id]/page.tsx', 'app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx',
    'app/(public)/buyer/account/page.tsx', 'app/crm/rfqs/page.tsx']) assert.match(read(path), /rfqProductParts\(/, `${path} splits product/requirements`);
}
for (const locale of ['en', 'vi']) {
  const vi = locale === 'vi';
  const direct = view(base, locale, [quote]);
  assert.match(direct, vi ? /Có báo giá từ nhà cung cấp/ : /Supplier quote available/);
  assert.match(direct, vi ? /Hỏi giá nhà cung cấp/ : /Quote request/);
  assert.match(direct, /\/buyer\/account\?tab=requests/);
  assert.match(direct, /\/buyer\/account\/requests\/rfq-1\/offers\/match-1/);
  assert.match(direct, vi ? /Gửi yêu cầu mua hàng mới/ : /Post a new buying request/);
  assert.match(direct, vi ? /Vexim không điều phối giao dịch này/ : /Vexim does not manage this transaction/);
  assert.doesNotMatch(direct, /Sourcing quotes|Báo giá tìm nguồn|Đã chia sẻ liên hệ|Đã công bố|Published/);
  const openSpecs = { buyer_contact_policy_version: 'rfq_open_v1' };
  const open = view({ ...base, status: 'matching', preferred_supplier_ids: [], specs: openSpecs }, locale, [quote]);
  assert.match(open, vi ? /Yêu cầu mua hàng · nhà cung cấp báo giá trực tiếp/ : /Buying request · suppliers quote directly/);
  assert.match(open, vi ? /xem đủ điều kiện và chat với nhà cung cấp/ : /see the full terms and chat with the supplier/, 'Người mua mở báo giá rồi chat với nhà cung cấp');
  assert.doesNotMatch(open, /vexim-conversation|Trao đổi với Vexim|Talk to Vexim|sourcing\//);
  const awaiting = view({ ...base, status: 'new', preferred_supplier_ids: [], specs: openSpecs }, locale);
  assert.match(awaiting, vi ? /Chờ duyệt đăng/ : /Awaiting review/);
  assert.match(awaiting, vi ? /Chưa có báo giá\./ : /No quotes yet\./);
  assert.doesNotMatch(awaiting, /Đang điều phối|Coordinating quotes|>Published<|>Đã công bố</);
  const question = view({ ...base, status: 'matching', specs: { inquiry_kind: 'supplier_question', notes: 'Older question' } }, locale);
  assert.match(question, vi ? /Câu hỏi cũ đã gửi/ : /Previous question sent/);
  assert.match(question, vi ? /Câu hỏi này chỉ để xem lại/ : /This question is read-only/);
  assert.doesNotMatch(question, /quotes-title|Sourcing quotes|Báo giá tìm nguồn/);
  assert.match(question, vi ? /Sản phẩm[\s\S]*Câu hỏi/ : /Product[\s\S]*Question/);
}

// Một kênh nhắn tin duy nhất giữa người mua và nhà cung cấp: Tin nhắn. RFQ trực tiếp không còn
// khung trao đổi riêng; phía nhà cung cấp chỉ có thẻ mở/gửi vào Tin nhắn.
const chatStart = load('components/rfq-chat-start.tsx', { react: { ...React, useActionState: (_action, initial) => [initial, () => {}, false] },
  'next/link': link, 'lucide-react': icons });
for (const locale of ['en', 'vi']) {
  const labels = copy.quotePortalCopy[locale].chat;
  const render = (props) => renderToStaticMarkup(React.createElement(chatStart.RfqChatStart, {
    matchId: 'match-1', conversationHref: null, canStart: true, labels, action: async (s) => s, ...props }));
  const open = render({ conversationHref: '/supplier/portal/messages?c=conv-1' });
  assert.match(open, /href="\/supplier\/portal\/messages\?c=conv-1"/, 'An existing chat with this buyer is reopened, not duplicated');
  assert.doesNotMatch(open, /<form/);
  const first = render({});
  assert.match(first, /<form/); assert.match(first, /name="match_id" value="match-1"/); assert.match(first, /name="body"/);
  assert.match(first, locale === 'vi' ? /Gửi và mở Tin nhắn/ : /Send and open Messages/);
  const closed = render({ canStart: false });
  assert.doesNotMatch(closed, /<form/);
  assert.match(closed, locale === 'vi' ? /RFQ này đã đóng/ : /This RFQ is closed/);
}
for (const path of ['app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx', 'app/supplier/portal/rfqs/[matchId]/page.tsx',
  'components/buyer-enquiry-detail.tsx', 'app/crm/rfqs/[id]/page.tsx']) {
  assert.doesNotMatch(read(path), /\bRfqThread\b|listRfqThreadMessages|buyerSupplierThreadMessages|sourcingArchive/, `${path}: private RFQ thread removed`);
}
assert.ok(!existsSync(new URL('../components/rfq-thread.tsx', import.meta.url)), 'components/rfq-thread.tsx is deleted');
assert.match(read('app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx'), /buyerRfqChatHref\(supplier\.id, rfq\.code\)/);
assert.match(read('app/(public)/buyer/account/requests/[id]/page.tsx'), /chatHref: buyerRfqChatHref\(match\.supplier_id, rfq\.code\)/);
assert.match(read('app/supplier/portal/rfqs/[matchId]/page.tsx'), /<RfqChatStart[\s\S]*action=\{supplierRfqChatAction\}/);
// Người mua bấm chat trên trang RFQ: mở khung chat nhanh ngay tại trang (không chuyển trang),
// vẫn là liên kết tới trang Tin nhắn đầy đủ cho Ctrl/⌘-click hoặc khi JS chưa chạy.
const pre = renderToStaticMarkup(React.createElement(detail.BuyerEnquiryDetail, { rfq: { ...base, status: 'matching' }, buyer, locale: 'vi',
  preQuoteSuppliers: [{ id: 'match-9', supplierId: 'supplier-1', supplier: 'Chosen Supplier', chatHref: '/buyer/account/messages?supplier=supplier-1&rfq=RFQ-1' }] }));
assert.match(pre, /data-testid="rfq-supplier-chat" data-supplier="supplier-1" data-draft="Về yêu cầu RFQ-1: "/);
assert.match(pre, /Chosen Supplier · Chat với nhà cung cấp này/);
assert.match(read('app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx'), /<RfqSupplierChatButton supplierId=\{supplier\.id\}[\s\S]*href=\{chatHref\}/);
const quickChat = load('components/rfq-supplier-chat-button.tsx', {
  react: React, '@/components/chat/dock': { CHAT_DOCK_CLASS: 'dock', useChatDock: () => {} },
  '@/components/chat/chat-workspace': { ChatWorkspace: () => React.createElement('div', { 'data-workspace': true }) },
  '@/lib/chat/buyer-labels': { BUYER_CHAT_LABELS: { vi: {}, en: {} } },
  '@/lib/buyer/account-lang': { accountLink: (href, locale) => locale === 'vi' ? `${href}${href.includes('?') ? '&' : '?'}lang=vi` : href },
});
const quick = renderToStaticMarkup(React.createElement(quickChat.RfqSupplierChatButton, { supplierId: 's-1', supplierName: 'Mekong', draft: 'Về yêu cầu RFQ-1: ',
  locale: 'vi', href: '/buyer/account/messages?supplier=s-1&rfq=RFQ-1', testId: 'x' }, 'Chat'));
assert.match(quick, /<a href="\/buyer\/account\/messages\?supplier=s-1&amp;rfq=RFQ-1" aria-haspopup="dialog"/, 'No-JS / new-tab fallback is the full Messages page');
assert.match(quick, /<dialog[^>]*class="dock"/);
assert.doesNotMatch(quick, /data-workspace/, 'The chat loads only when the buyer opens it');
const quickSrc = read('components/rfq-supplier-chat-button.tsx');
assert.match(quickSrc, /event\.metaKey \|\| event\.ctrlKey/, 'Ctrl/⌘-click still opens the full page in a new tab');
assert.match(quickSrc, /variant="popup"[\s\S]*supplier=\{supplier\} initialDraft=\{draft\}/);
const chatLink = load('lib/rfq/chat-link.ts');
assert.equal(chatLink.buyerRfqChatHref('s-1', 'RFQ-20261122-00001'), '/buyer/account/messages?supplier=s-1&rfq=RFQ-20261122-00001');
assert.equal(chatLink.buyerRfqChatHref('s-1', '"><script>'), '/buyer/account/messages?supplier=s-1', 'Only a real RFQ code is carried into the draft');

// Trang này cũng dựng tiêu đề qua `pageTitle` của lib/site, nên nạp đúng module
// thật thay vì để `require` ném lỗi "unexpected @/lib/site".
const site = (() => {
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(read('lib/site.ts'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText, { module, exports: module.exports, process, console }, { filename: 'lib/site.ts' });
  return module.exports;
})();
const guide = load('app/(public)/how-it-works/page.tsx', {
  'next/link': link, 'lucide-react': icons, '@/components/ui': { Breadcrumbs: () => null },
  '@/lib/site': site,
});
for (const [lang, directText, openText] of [
  ['en', 'Only the supplier you choose receives this quote request', 'Up to 8 suppliers open it and send you quotes directly in chat'],
  ['vi', 'Chỉ nhà cung cấp bạn chọn nhận yêu cầu hỏi giá', 'Tối đa 8 nhà cung cấp mở yêu cầu và gửi báo giá thẳng cho bạn trong chat'],
]) {
  const html = renderToStaticMarkup(await guide.default({ searchParams: Promise.resolve({ lang }) }));
  assert.match(html, new RegExp(directText));
  assert.match(html, new RegExp(openText));
  assert.doesNotMatch(html, /sourcing RFQ|tìm nguồn MỚI|Vexim keeps your contact private|Vexim giữ liên hệ/);
}
const supplierGuide = read('lib/i18n/for-suppliers.ts');
assert.match(supplierGuide, /open a request \(up to 8 suppliers each\) to see the buyer's contact details and chat with the buyer/);
assert.doesNotMatch(supplierGuide, /Vexim presents your quote to the buyer/);
const product = read('app/(public)/products/[slug]/[productId]/page.tsx');
assert.match(product, /\{t\.supplierNote\}/);
assert.match(read('lib/i18n/product-page.ts'), /Ask this supplier for a quote from your account/);
assert.doesNotMatch(product, /Quotes are coordinated through Vexim/);
assert.doesNotMatch(read('app/(public)/products/[slug]/page.tsx'), /no account needed/);
assert.doesNotMatch(read('app/(public)/compare/page.tsx'), /confirmed quotes within 1 business day/);

// Yêu cầu tìm nguồn viết tự do đã bỏ hẳn: không còn trang, kho hay thao tác CRM.
for (const gone of ['app/(public)/buyer/account/sourcing/[id]/page.tsx', 'app/crm/sourcing/actions.ts', 'lib/sourcing/to-rfq.ts', 'lib/sourcing/mail.ts']) {
  assert.ok(!existsSync(new URL(`../${gone}`, import.meta.url)), `${gone} is deleted`);
}
const crmList = read('app/crm/rfqs/page.tsx');
assert.match(crmList, /matching: \{ label: "Đã tới nhà cung cấp"/);
assert.doesNotMatch(crmList, /Chưa xác nhận chuyển yêu cầu|Đã ghi báo giá|Đang ghép nhà cung cấp/);
const crmDetail = read('app/crm/rfqs/[id]/page.tsx');
assert.match(crmDetail, /matching: "Đã tới nhà cung cấp"/);
assert.doesNotMatch(crmDetail, /isSourcing|canMediate|Công bố báo giá/);
assert.doesNotMatch(read('app/crm/layout.tsx'), /pendingRfqs|count: pendingRfqs/);
console.log('✅ RFQ UX EN/VI: direct vs open RFQ copy, historical questions and CRM read-only labels.');

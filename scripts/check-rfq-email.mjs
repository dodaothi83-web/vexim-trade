// RFQ email is notification-only. Old RFQ/sourcing Reply-To aliases are parsed
// solely to refuse inbound transactions; unrelated mailbox email remains intact.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(file, mocks = {}) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: mod, exports: mod.exports, process, console, URL, Date, Set, Map,
      require: (id) => { assert.ok(id in mocks, `${file}: unexpected ${id}`); return mocks[id]; } }, { filename: file });
  return mod.exports;
}
const config = { MAIL_DOMAIN: 'veximtrade.com', FROM_ADDRESS: 'Vexim <hello@veximtrade.com>',
  resendConfigured: () => true, COMPANY: { name: 'Vexim Trade', whatsappUrl: 'https://wa.me/84383154311', contactEmail: 'contact@veximtrade.com' } };
const routing = load('../lib/rfq/reply-routing.ts', { '@/lib/config': config });
assert.equal(routing.supplierReplyAddress, undefined, 'The app cannot mint a new RFQ reply alias');
assert.equal(routing.buyerReplyAddress, undefined);
assert.equal(routing.sourcingReplyAddress, undefined);
const matchId = '12345678-1234-4567-89ab-abcdef012345';
const address = 'rfq+rfq-20261109-00001-m123456781234456789ababcdef012345@veximtrade.com';
const legacy = { ...routing.parseRfqRoute([`Factory <${address}>`]) };
assert.deepEqual(legacy, { kind: 'supplier', rfqCode: 'RFQ-20261109-00001', matchId });
assert.deepEqual({ ...routing.parseRfqRoute(['buyer+rfq-20261109-00001@veximtrade.com']) },
  { kind: 'buyer', rfqCode: 'RFQ-20261109-00001' });
const sourcingAddress = 'sourcing+abcdef01234546789abcdef012345678@veximtrade.com';
assert.equal(routing.parseSourcingRoute([sourcingAddress]), 'abcdef01-2345-4678-9abc-def012345678');
assert.equal(routing.parseRfqRoute([address.replace('@veximtrade.com', '@foreign.example')]), null);
assert.equal(routing.parseSourcingRoute([sourcingAddress.replace('@veximtrade.com', '@foreign.example')]), null);
assert.equal(routing.sourcingThreadId('old-request'), 'sourcing-old-request', 'Old timeline identifiers are retained');

const buyer = { id: 'b1', email: 'buyer@example.com', contact_name: 'Buyer' };
const supplier = { id: 's1', email: 'supplier@example.com' };
const messages = [], mails = [], audits = [];
let mailWorks = true;
const store = {
  listMessages: async () => messages,
  listMessagesForRfq: async (rfqId) => messages.filter((m) => m.rfq_id === rfqId),
  addMessage: async (m) => { const row = { ...m, id: `msg-${messages.length + 1}` }; messages.push(row); return row; },
  updateMessage: async (id, patch) => { const row = messages.find((m) => m.id === id); Object.assign(row, patch); return row; },
  listUsers: async () => [], listBuyers: async () => [buyer], listSuppliers: async () => [supplier], listProspects: async () => [],
  getBuyer: async (id) => id === buyer.id ? buyer : null,
  addAuditLog: async (entry) => { audits.push(entry); },
};
const mail = async (m) => { mails.push(m); return { ok: mailWorks, status: mailWorks ? 'sent' : 'failed', provider: 'resend', error: mailWorks ? null : 'down' }; };
const escapeHtml = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const common = {
  '@/lib/config': config, '@/lib/db': { getStore: () => store },
  '@/lib/email/templates': { escapeHtml, wrapPlainEmail: ({ body }) => body },
  '@/lib/email/send': { transport: mail, threadId: (direction, from) => `${direction}:${from}` },
  '@/lib/site': { SITE_URL: 'https://www.veximtrade.com' },
};
const channel = load('../lib/rfq/channel.ts');
const rfqMail = load('../lib/email/rfq.ts', { ...common, './send': { transport: mail }, '@/lib/rfq/channel': channel,
  '@/lib/rfq/product-text': { rfqProductParts: (r) => ({ product: r.product_text ?? '' }) }, '@/lib/whatsapp': load('../lib/whatsapp.ts'),
  '@/lib/auth/permissions': { hasPermission: (role, p) => p === 'rfq.manage' && role === 'admin' },
  './sender': { isOwnMailAddress: (a) => /@veximtrade\.com>?$/i.test(String(a ?? '').trim()) } });
const sourcing = { id: 'rfq-sourcing', code: 'RFQ-20261109-00001', buyer_id: buyer.id, status: 'new',
  source_page: '/rfq', source_product_id: null, preferred_supplier_ids: [], specs: { notes: 'SECRET PRICE 6.25 USD' }, access_token: 'SECRET-TOKEN' };
const direct = { ...sourcing, id: 'rfq-direct', status: 'matching', source_product_id: 'p1', preferred_supplier_ids: [supplier.id] };
await rfqMail.sendRfqAckBuyer({ rfq: direct, buyer });
assert.equal(mails[0].to[0], buyer.email);
assert.match(mails[0].html, /\/buyer\/account\/requests\/rfq-direct/);
assert.match(mails[0].html, /not the intermediary/i);
await rfqMail.sendRfqNewInternal({ rfq: direct, buyer });
assert.equal(mails.length, 1, 'Direct RFQs do not create a Vexim intake queue or internal mail');
await rfqMail.sendRfqAckBuyer({ rfq: sourcing, buyer });
await rfqMail.sendRfqNewInternal({ rfq: sourcing, buyer });
assert.equal(mails.length, 3);
assert.match(mails.at(-1).html, /\/crm\/rfqs\/rfq-sourcing/);
assert.equal(audits.at(-1).action, 'internal_notice_sent', 'Thư nội bộ thành công được ghi nhật ký');
// RFQ qua Vexim: người mua được báo sẽ nhắn WhatsApp, nhân viên có sẵn link nhắn.
const viaVexim = { ...sourcing, id: 'rfq-vexim', product_text: 'Cashew', specs: { rfq_route: 'vexim' } };
await rfqMail.sendRfqAckBuyer({ rfq: viaVexim, buyer });
assert.match(mails.at(-1).html, /contact you on WhatsApp to confirm what you need and the fee/);
await rfqMail.sendRfqNewInternal({ rfq: { ...viaVexim, status: 'needs_review' }, buyer: { ...buyer, phone: '+49 151 23456789' } });
assert.match(mails.at(-1).subject, /^\[REVIEW\] \[RFQ qua Vexim\]/);
assert.match(mails.at(-1).html, /Cashew.*https:\/\/wa\.me\/4915123456789/s);
const lifecycle = load('../lib/rfq/buyer-notify.ts', { ...common, '@/lib/rfq/channel': channel, '@/lib/rfq/buyer-contact': load('../lib/rfq/buyer-contact.ts'),
  '@/lib/rfq/board': { BOARD_POST_DAYS: 30 }, '@/lib/rfq/slots': { RFQ_QUOTE_SLOTS: 8 }, '@/lib/rfq/board-reject': load('../lib/rfq/board-reject.ts') });
assert.equal((await lifecycle.notifyBuyerRfqStatus(direct, 'lost')).sent, false, 'Staff cannot notify a direct transaction as mediated sourcing');
assert.equal((await lifecycle.notifyBuyerRfqStatus(sourcing, 'sampling')).sent, true);
assert.equal((await lifecycle.notifyBuyerRfqStatus(sourcing, 'sampling')).reason, 'already_sent');
assert.match(mails.at(-1).html, /\/buyer\/account\/requests\/rfq-sourcing/);
// RFQ chung: duyệt đăng và không đăng, mỗi mốc một thư.
const posted = { ...sourcing, id: 'rfq-posted' };
assert.equal((await lifecycle.notifyBuyerRfqStatus(posted, 'board_published')).sent, true);
assert.match(mails.at(-1).subject, /^Your buying request is posted \(Ref /);
assert.match(mails.at(-1).html, /for 30 days[\s\S]*Up to 8 suppliers[\s\S]*requests\/rfq-posted[\s\S]*If you have not found a suitable supplier, you can <a href="[^"]*\/\?support=1">contact Vexim Trade<\/a> or message us on <a href="https:\/\/wa\.me\/84383154311\?text=Ref%20RFQ-20261109-00001">WhatsApp<\/a> for support\./);
assert.equal((await lifecycle.notifyBuyerRfqStatus(posted, 'board_published')).reason, 'already_sent');
assert.equal((await lifecycle.notifyBuyerRfqStatus(direct, 'board_published')).sent, false, 'RFQ trực tiếp không lên bảng');
const rejected = { ...sourcing, id: 'rfq-rejected', specs: { ...sourcing.specs, board_reject_reason: 'duplicate' } };
assert.equal((await lifecycle.notifyBuyerRfqStatus(rejected, 'board_rejected')).sent, true);
assert.match(mails.at(-1).html, /Reason: The request duplicates one you have already sent\./);
const staffEntry = { ...sourcing, id: 'rfq-staff', specs: { staff_intake: { channel: 'phone' } } };
assert.equal((await lifecycle.notifyBuyerRfqStatus(staffEntry, 'board_published')).reason, 'staff_entry_no_ack', 'Người mua chưa nhận thư xác nhận thì không gửi');
await rfqMail.sendRfqAckBuyer({ rfq: staffEntry, buyer });
assert.equal((await lifecycle.notifyBuyerRfqStatus(staffEntry, 'board_published')).sent, true);
// Tin sưu tầm chưa xác nhận: chỉ có thư xin xác nhận, nói rõ nguồn và liên hệ đang ẩn, không có thư trạng thái.
const waiting = { ...sourcing, id: 'rfq-waiting', product_text: 'Cashew W320', specs: { buyer_contact_policy_version: 'rfq_open_v1', buyer_confirm_required_at: '2026-12-25T00:00:00Z', staff_intake: { channel: 'b2b_site' } } };
assert.equal((await lifecycle.notifyBuyerRfqStatus(waiting, 'board_published')).reason, 'awaiting_buyer_confirm');
await rfqMail.sendBuyerConfirmRequest({ rfq: waiting, buyer, sourceUrl: 'https://www.example-b2b.com/buy/123' });
assert.match(mails.at(-1).subject, /^Please confirm your buying request/);
assert.match(mails.at(-1).html, /found a buying request on example-b2b\.com[\s\S]*Until you confirm, suppliers cannot see who you are[\s\S]*requests\/rfq-waiting[\s\S]*remove it/);
mailWorks = false;
await assert.rejects(() => rfqMail.sendRfqNewInternal({ rfq: { ...sourcing, id: 'rfq-internal-fail' }, buyer }), /chưa gửi được/);
assert.equal(audits.at(-1).action, 'internal_notice_failed', 'Thư nội bộ lỗi được ghi nhật ký');
mailWorks = false;
const lost = { ...sourcing, id: 'rfq-lost', status: 'lost', lost_reason: 'price', closed_reason: 'SECRET INTERNAL' };
assert.equal((await lifecycle.notifyBuyerRfqStatus(lost, 'lost')).reason, 'transport_failed');
mailWorks = true;
assert.equal((await lifecycle.notifyBuyerRfqStatus(lost, 'lost')).sent, true, 'Failed notice may retry without a new row');
assert.equal(messages.filter((m) => m.rfq_id === lost.id && m.stage === 'lost').length, 1);
for (const m of mails) {
  assert.equal(m.replyTo, undefined);
  assert.doesNotMatch((m.html ?? '') + (m.text ?? ''), /SECRET|6\.25 USD|buyer@example\.com|supplier@example\.com|mailto:|rfq\+|sourcing\+/i);
}

const bareAddress = (s) => (s.match(/<([^>]+)>/)?.[1] ?? s).trim();
const inbound = load('../lib/mail/inbound.ts', {
  ...common, resend: { Resend: class {} },
  '@/lib/email/sender': { bareAddress, findUserByAddress: () => null, isOwnMailAddress: () => false },
  '@/lib/rfq/reply-routing': routing,
  '@/lib/mail/sender-trust': load('../lib/mail/sender-trust.ts'),
});
const receive = (id, to, from) => inbound.processInboundEvent({ email_id: id, from, to: [to], subject: 'Quote 6.25 USD' },
  async () => ({ from, to: [to], cc: [], subject: 'Quote 6.25 USD', html: null, text: 'PRICE 6.25 USD',
    created_at: '2026-11-09T10:00:00Z', message_id: `<${id}@foreign.example>` }));
const before = messages.length, beforeMails = mails.length;
for (const [id, to, from] of [
  ['old-supplier', address, supplier.email], ['old-buyer', 'buyer+rfq-20261109-00001@veximtrade.com', buyer.email],
  ['old-sourcing', sourcingAddress, buyer.email],
]) {
  assert.deepEqual({ ...(await receive(id, to, from)) }, { saved: false, reason: 'rfq_disabled' });
}
assert.equal(messages.length, before, 'Inbound RFQ alias cannot change email history, quote, status, or match');
assert.equal(mails.length, beforeMails, 'Do not notify staff of disabled RFQ replies');
assert.equal((await receive('ordinary', 'hello@veximtrade.com', supplier.email)).saved, true,
  'Unrelated supplier correspondence still reaches the ordinary inbox');
assert.equal(messages.at(-1).rfq_id, null);
assert.equal(messages.at(-1).thread_id, `supplier:${supplier.email}`);
assert.equal((await receive('ordinary', 'hello@veximtrade.com', supplier.email)).reason, 'duplicate');
console.log('✅ RFQ email: link-only notices, deduped retry, legacy aliases rejected without mutation, unrelated inbox preserved.');

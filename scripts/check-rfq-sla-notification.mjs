// node scripts/check-rfq-sla-notification.mjs — never mark simulated/failed SLA emails as sent.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file, mocks, env = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, Request, Response, Headers, Date, process: { env }, console,
    require: (key) => { if (key === "@/lib/brand/colors.json") return { default: JSON.parse(readFileSync(new URL("../lib/brand/colors.json", import.meta.url), "utf8")) }; assert.ok(key in mocks, `Unexpected import ${key} in ${file}`); return mocks[key]; },
  }, { filename: file });
  return exports;
}
const rfq = { id: 'rfq-1', code: 'RFQ-001', buyer_id: 'buyer-1', status: 'new', assigned_to: null,
  first_response_at: null, source_page: '/rfq', preferred_supplier_ids: [], specs: { buyer_contact_policy_version: 'rfq_open_v1' }, product_text: 'Cashew', created_at: new Date(Date.now() - 22 * 3600_000).toISOString() };
const buyer = { id: 'buyer-1', company: 'Buyer Co', email: 'buyer@example.com' };
const directQuestion = { ...rfq, id: 'rfq-q-1', code: 'RFQ-Q-001', status: 'matching',
  source_page: '/rfq?intent=question', specs: { inquiry_kind: 'supplier_question', contact_share_consent: true } };
const directQuote = { ...rfq, id: 'rfq-d-1', code: 'RFQ-D-001', status: 'matching',
  source_page: '/rfq', preferred_supplier_ids: ['supplier-1'], specs: { direct_delivery_version: 'portal_direct_v2' } };
let status = 'simulated';
const mail = [];
let staffUsers = [];
const { sendSlaAlert, sendRfqNewInternal, rfqStaffAlertRecipients } = load('../lib/email/rfq.ts', {
  '@/lib/config': { COMPANY: { name: 'Vexim' }, FROM_ADDRESS: 'Vexim <test@example.com>', MAIL_DOMAIN: 'example.com' },
  '@/lib/email/templates': { escapeHtml: String, wrapPlainEmail: ({ body }) => body },
  '@/lib/site': { SITE_URL: 'https://example.com' },
  '@/lib/rfq/channel': load('../lib/rfq/channel.ts', {}),
  '@/lib/rfq/product-text': { rfqProductParts: () => ({ product: 'Cashew' }) }, '@/lib/whatsapp': load('../lib/whatsapp.ts', {}),
  '@/lib/email/threading': { mailTopic: () => 'rfq.rfq-q-001', openThread: async () => ({ messageId: '<rfq.rfq-q-001.1@example.com>', headers: {}, seq: 1 }) },
  '@/lib/db': { getStore: () => ({ addMessage: async () => ({}), addAuditLog: async () => ({}), listUsers: async () => staffUsers }) },
  '@/lib/rfq/reply-routing': { buyerReplyAddress: (code) => `buyer+${String(code).toLowerCase()}@veximtrade.com`, supplierReplyAddress: (code, matchId) => `rfq+${String(code).toLowerCase()}-m${String(matchId).replace(/-/g, '')}@veximtrade.com` },
  '@/lib/auth/permissions': { hasPermission: (role, p) => p === 'rfq.manage' && (role === 'admin' || role === 'sale') },
  './sender': { isOwnMailAddress: (a) => /@example\.com>?$/i.test(String(a ?? '').trim()) },
  './send': { transport: async (msg) => { mail.push(msg); return status === 'failed'
    ? { ok: false, status, error: 'provider error' }
    : { ok: true, status, error: null }; } },
});
await assert.rejects(sendSlaAlert({ rfq }), /Resend chưa gửi thật/);
status = 'failed';
await assert.rejects(sendSlaAlert({ rfq }), /provider error/);
status = 'sent';
mail.length = 0;
await sendSlaAlert({ rfq });
assert.match(mail[0].subject, /RFQ chờ duyệt đăng lên bảng \(RFQ-001\)/);
assert.doesNotMatch(mail[0].html, /báo giá cho người mua|ghép nhà cung cấp|công bố/, 'Thư chỉ nhắc duyệt đăng');
mail.length = 0;
await sendSlaAlert({ rfq: directQuote });
assert.equal(mail.length, 0, 'RFQ trực tiếp không có cảnh báo cho Vexim');

// Hộp thư chung thuộc domain gửi là catch-all của Resend Inbound: thư báo quay về và bị bỏ
// như thư tự gửi. Phải gửi tới email đăng nhập của nhân viên xử lý RFQ (lỗi thật 18/12/2026).
staffUsers = [
  { email: 'Admin@Gmail.test', role: 'admin', is_active: true },
  { email: 'sale@gmail.test', role: 'sale', is_active: true },
  { email: 'old@gmail.test', role: 'sale', is_active: false },
  { email: 'writer@gmail.test', role: 'content', is_active: true },
  { email: 'dung@example.com', role: 'sale', is_active: true },
];
mail.length = 0;
await sendRfqNewInternal({ rfq, buyer });
assert.deepEqual([...mail[0].to], ['admin@gmail.test', 'sale@gmail.test'], 'RFQ chung mới báo cho nhân viên đọc được thư, bỏ hộp thư catch-all');
assert.match(mail[0].subject, /RFQ chung chờ duyệt.*RFQ-001/);
mail.length = 0;
await sendSlaAlert({ rfq, assignedToEmail: 'sale@gmail.test' });
assert.deepEqual([...mail[0].to], ['sale@gmail.test', 'admin@gmail.test'], 'Cảnh báo SLA không gửi trùng người phụ trách');
assert.deepEqual([...rfqStaffAlertRecipients([], [], 'hello@example.com')], ['hello@example.com'], 'Không còn ai thì giữ hộp thư chung như cũ');
assert.deepEqual([...rfqStaffAlertRecipients(staffUsers, [], 'desk@outside.test')], ['desk@outside.test', 'admin@gmail.test', 'sale@gmail.test'],
  'RFQ_INTERNAL_EMAIL ngoài domain vẫn được giữ');
mail.length = 0;
await sendRfqNewInternal({ rfq: directQuote, buyer });
assert.equal(mail.length, 0, 'RFQ trực tiếp không báo nhân viên');
staffUsers = [];

const updates = [];
let directSweeps = 0;
const store = {
  listRfqs: async () => [rfq, directQuestion, directQuote], listBuyers: async () => [buyer], listUsers: async () => [], releaseExpiredRfqSlots: async () => [],
  getRfqBoardPostByRfq: async () => null,
  updateRfq: async (id, patch) => { assert.equal(id, rfq.id, 'Direct RFQs must not get staff SLA markers');
    updates.push(patch); Object.assign(rfq, patch); return rfq; },
};
const { GET } = load('../app/api/cron/rfq-sla/route.ts', {
  'next/server': { NextResponse: class extends Response { static json(data, init) { return Response.json(data, init); } } },
  '@/lib/db': { getStore: () => store },
  '@/lib/email/rfq': { sendSlaAlert },
  '@/lib/rfq/channel': load('../lib/rfq/channel.ts', {}),
  '@/lib/rfq/buyer-contact': load('../lib/rfq/buyer-contact.ts', {}),
  '@/lib/rfq/board-queue': load('../lib/rfq/board-queue.ts', {}),
  '@/lib/rfq/direct-followup': { runDirectRfqFollowUps: async (used) => { assert.equal(used, store); directSweeps += 1;
    return { checked: 0, reminded: 0, noResponse: 0, buyerNotified: 0, failed: 0 }; } },
  '@/lib/certificate-service': { sendCertificateExpiryReminders: async () => ({ checked: 0, reminded: 0, alreadyNotified: 0, failed: 0, details: [] }) },
  '@/lib/supplier-portal/reminders': { sendSupplierProgressReminders: async () => ({ checked: 0, reminded: 0, skipped: 0 }) },
  '@/lib/crm/staff-digest': { runStaffDigest: async () => ({ sent: 0, skipped: 0, failed: 0, error: null }) },
  '@/lib/supplier-portal/lifecycle-mail': { sendFirstProductReminders: async () => ({ checked: 0, sent: 0, failed: 0, error: null }) },
  '@/lib/supplier-portal/signup-mail': { sendSignupReminders: async () => ({ checked: 0, sent: 0, failed: 0, error: null }) },
  '@/lib/supplier-portal/inactivity': { sendSupplierInactivityReminders: async () => ({ checked: 0, sent: 0, failed: 0, details: [], error: null }) },
  '@/lib/supplier-portal/pending-media': { cleanupPendingUploads: async () => ({ images: 0, videos: 0, errors: 0 }) },
  '@/lib/buyer/introductions-server': { runIntroductionMail: async () => ({ welcome: 0, reminders: 0, failed: 0 }) },
  '@/lib/buyer/digest-server': { runBuyerDigest: async () => ({ kinds: [], sent: 0, skipped: 0, failed: 0, paused: false }) },
  '@/lib/supplier-portal/weekly-report': { runSupplierWeeklyReport: async () => ({ sent: 0, skipped: 0, failed: 0 }) },
  '@/lib/supplier-portal/plan-expiry-server': { runPlanExpiry: async () => ({ reminded: 0, failed: 0, expiredRequests: 0 }) },
  '@/lib/rfq/slot-reminders': { runSlotReminders: async () => ({ checked: 0, reminded: 0, skipped: 0, failed: 0 }) },
  '@/lib/crm/buyer-contacted': { promoteContactedLeads: async () => ({ checked: 0, promoted: 0 }) },
  '@/lib/rfq/board-mail': { runBoardDigest: async () => ({ sent: 0, skipped: 0, failed: 0 }) },
  '@/lib/buyer/alerts-server': { runBuyerAlerts: async () => ({ sent: 0, skipped: 0, failed: 0, capped: 0, paused: false }) },
}, { CRON_SECRET: 'only-for-test' });
const request = new Request('https://example.com/api/cron/rfq-sla', { headers: { authorization: 'Bearer only-for-test' } });
assert.equal((await GET(new Request(request.url))).status, 401);
status = 'failed';
let result = await GET(request);
assert.equal(result.status, 503);
assert.equal((await result.json()).ok, false);
assert.equal(updates.length, 0, 'No sent markers when both alerts fail');
status = 'simulated';
result = await GET(request);
assert.equal(result.status, 503);
assert.equal(updates.length, 0, 'Simulated mail is not delivered');
status = 'sent';
result = await GET(request);
assert.equal(result.status, 200);
assert.equal((await result.json()).awaitingReview, 1);
assert.equal(updates.length, 1);
assert.ok(rfq.specs.sla_review_alerted_at, 'Đánh dấu đã nhắc duyệt đăng');
await GET(request);
assert.equal(updates.length, 1, 'Flags prevent duplicate alerts after confirmed acceptance');
assert.ok(directSweeps >= 4, 'Every authorized run also follows up direct RFQs');
for (const other of [directQuestion, directQuote]) assert.equal(other.specs.sla_review_alerted_at, undefined, 'RFQ trực tiếp và câu hỏi cũ không có SLA của Vexim');
console.log('✅ RFQ SLA alerts: failed/simulated sends remain retryable; only open RFQs awaiting review alert staff.');

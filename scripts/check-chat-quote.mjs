// node --experimental-strip-types --no-warnings scripts/check-chat-quote.mjs
// Báo giá ngay trong ô chat (17/12/2026): nhà cung cấp đã mở RFQ chung bấm "Báo giá" trong chat, báo giá
// được lưu, công bố, báo người mua một email và hiện thành một tin trong chat. Nút "Báo ngay qua email" ở đầu
// khung chat bật thì mỗi tin người mua gửi báo ngay qua email và chuông trong cổng; báo giá đầu tự bật.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import * as core from '../lib/chat/core.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const nodeRequire = createRequire(import.meta.url);

/** Nạp file TypeScript cùng các file '@/…' và './…' nó dùng; mocks thay module theo tên. */
function loader(mocks) {
  const cache = new Map();
  const resolve = (from, id) => {
    const base = id.startsWith('@/') ? path.join(ROOT, id.slice(2)) : path.resolve(path.dirname(from), id);
    for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    throw new Error(`Cannot resolve ${id} from ${from}`);
  };
  const load = (file) => {
    if (cache.has(file)) return cache.get(file).exports;
    if (file.endsWith('.json')) return JSON.parse(fs.readFileSync(file, 'utf8'));
    const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const module = { exports: {} };
    cache.set(file, module);
    vm.runInNewContext(out, { module, exports: module.exports, console: process.env.DEBUG ? console : { ...console, error() {} }, Date, Promise, URL, FormData, process, encodeURIComponent, Intl,
      require: (id) => {
        if (id in mocks) return mocks[id];
        if (id === 'server-only') return {};
        if (id.startsWith('@/') || id.startsWith('.')) return load(resolve(file, id));
        return nodeRequire(id);
      } });
    return module.exports;
  };
  return (rel) => load(path.join(ROOT, rel));
}

/* ---------- 1. Quy tắc báo ngay khi theo dõi người mua ---------- */
const T = '2026-12-17T08:00:00.000Z';
assert.equal(core.followedNotificationDue({ lastMessageAt: T, lastSender: 'buyer', notifiedAt: null }), true, 'Tin đầu của người mua');
assert.equal(core.followedNotificationDue({ lastMessageAt: T, lastSender: 'buyer', notifiedAt: '2026-12-17T07:00:00.000Z' }), true, 'Tin mới sau lần báo trước');
assert.equal(core.followedNotificationDue({ lastMessageAt: T, lastSender: 'buyer', notifiedAt: T }), false, 'Đã báo cho tin này');
assert.equal(core.followedNotificationDue({ lastMessageAt: T, lastSender: 'supplier', notifiedAt: null }), false, 'Tin của chính nhà cung cấp');
assert.equal(core.followedNotificationDue({ lastMessageAt: null, lastSender: null, notifiedAt: null }), false);

/* ---------- 2. Đọc form: MOQ ---------- */
const load = loader({});
const quoteLib = load('lib/supplier-portal/quote.ts');
const form = (extra = {}) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ intent: 'quote', price: '1250', currency: 'USD', unit: 'MT', incoterm: 'FOB', lead_time_days: '20', valid_until: '2027-01-30', ...extra })) fd.set(k, v);
  return fd;
};
const now = new Date('2026-12-17T08:00:00Z');
const parsed = quoteLib.parseSupplierQuote(form({ moq: '1 x 20ft' }), now);
assert.equal(parsed.ok, true, JSON.stringify(parsed));
assert.equal(parsed.value.terms.moq, '1 x 20ft', 'Đọc MOQ');
assert.equal('followBuyer' in parsed.value, false, 'Form báo giá không còn nút gạt nhận tin');
assert.equal(quoteLib.parseSupplierQuote(form({ moq: 'x'.repeat(61) }), now).error, 'moq', 'MOQ quá dài');
assert.equal('payment' in parsed.value.terms, false, 'Không chọn thanh toán thì không lưu');
assert.equal(quoteLib.parseSupplierQuote(form({ payment: 'lc_sight' }), now).value.terms.payment, 'lc_sight', 'Đọc điều kiện thanh toán');
assert.equal(quoteLib.parseSupplierQuote(form({ payment: 'cash' }), now).error, 'payment', 'Mã thanh toán lạ bị chặn');
assert.equal(quoteLib.parseSupplierQuote(form({ payment: 'other' }), now).error, 'paymentNote', 'Điều kiện khác phải ghi rõ');
assert.equal(quoteLib.parseSupplierQuote(form({ payment: 'other', buyer_note: 'T/T 50/50' }), now).value.terms.payment, 'other');

/* ---------- 3. Gửi báo giá trong chat ---------- */
const rfq = { id: 'r1', code: 'RFQ-1', status: 'matching', specs: { buyer_contact_policy_version: 'rfq_open_v1', payment_terms: 'lc_sight' }, unit: 'MT', incoterm: 'FOB', buyer_email: 'buyer@acme.de', updated_at: T };
const baseMatch = { id: 'm1', rfq_id: 'r1', supplier_id: 's1', status: 'sent_to_supplier', sent_to_supplier_at: T, slot_claimed_at: T, slot_released_at: null, response_due_at: null, quote_price: null,
  supplier_follows_buyer_at: null, updated_at: T, quote_terms: null };
const conversation = { id: 'c1', rfq_id: 'r1', supplier_id: 's1', buyer_email: 'buyer@acme.de', buyer_notified_at: null };
const log = [];
function makeStore(match) {
  return {
    getRfq: async () => rfq,
    listRfqMatches: async () => [match],
    listBuyerRfqsByEmail: async () => [rfq],
    getSupplier: async (id) => ({ id, email: 'owner@mekong.vn', name: 'Mekong' }),
    publishRfqQuotes: async (rfqId, ids) => { log.push(['publish', rfqId, ids]); return ids; },
    claimChatNotification: async (...args) => { log.push(['claim', ...args]); return true; },
  };
}
let recorded = null;
const posted = [];
const rfqQuote = loader({
  '@/lib/rfq/portal-alerts': { runRfqPortalAlerts: async (_s, o) => { log.push(['alert', o.matchIds]); } },
  '@/lib/supplier-portal/quote': { ...quoteLib, recordSupplierPortalQuote: async (input) => { recorded = input; return { direct: true, rfqId: 'r1', matchId: 'm1', code: 'RFQ-1', updatedAt: T }; } },
  '@/lib/supplier-portal/dashboard': { vnDatePlus: () => '2027-01-16' },
  '@/lib/site': { SITE_URL: 'https://www.veximtrade.com' },
  './service': { ChatError: class extends Error {}, postMessage: async (m) => { posted.push(m); return { id: 'msg1', created_at: '2026-12-17T08:01:00.000Z', body: m.body }; } },
})('lib/chat/rfq-quote.ts');

const quoteTarget = async (...args) => (await rfqQuote.chatQuoteTargets(...args))[0] ?? null;
const target = await quoteTarget(makeStore(baseMatch), conversation, 's1');
assert.equal(target.matchId, 'm1');
assert.equal(target.revise, false);
assert.equal(target.buyerPayment, 'lc_sight', 'Form nhắc điều kiện người mua muốn');
assert.equal(target.defaults.payment, '', 'Không chọn hộ nhà cung cấp');
assert.equal(target.defaults.validUntil, '2027-01-16');
assert.equal(await quoteTarget(makeStore(baseMatch), conversation, 's2'), null, 'Nhà cung cấp khác không thấy nút');
assert.equal(await quoteTarget(makeStore({ ...baseMatch, slot_claimed_at: null }), conversation, 's1'), null, 'Chưa mở RFQ thì không báo giá');
assert.equal(await quoteTarget(makeStore(baseMatch), { ...conversation, rfq_id: null }, 's1'), null, 'Chat không gắn RFQ');
const revised = await quoteTarget(makeStore({ ...baseMatch, quote_price: 1200, supplier_follows_buyer_at: null, quote_terms: { moq: '2 MT' } }), conversation, 's1');
assert.equal(revised.revise, true);
assert.equal(revised.defaults.moq, '2 MT');

const body = rfqQuote.chatQuoteBody({ code: 'RFQ-1', price: 1250, currency: 'USD', unit: 'MT', incoterm: 'FOB', moq: '1 x 20ft', payment: 'dp_sight', leadTimeDays: 20,
  validUntil: '2027-01-30', note: 'Grade A', offerUrl: 'https://x/o', revise: false });
for (const line of ['Quotation · RFQ-1', 'Price: 1250 USD / MT, FOB', 'MOQ: 1 x 20ft', 'Payment: D/P at sight', 'Lead time: 20 days', 'Valid until: 2027-01-30', 'Grade A', 'View the full quote: https://x/o']) {
  assert.ok(body.includes(line), `Tin báo giá có: ${line}`);
}
assert.ok(!rfqQuote.chatQuoteBody({ code: 'R', price: 1, currency: 'USD', unit: 'MT', incoterm: 'FOB', leadTimeDays: 1, validUntil: 'd', offerUrl: 'u', revise: true }).includes('MOQ'), 'Không có MOQ thì bỏ dòng');

const fields = { price: '1250', currency: 'USD', unit: 'MT', incoterm: 'FOB', lead_time_days: '20', valid_until: '2027-01-30', moq: '1 x 20ft', payment: 'lc_sight', buyer_note: 'Grade A' };
const ok = await rfqQuote.submitChatQuote({ store: makeStore(baseMatch), conversation, supplierId: 's1', actorEmail: 'owner@mekong.vn', fields });
assert.equal(ok.ok, true, JSON.stringify(ok));
assert.equal(ok.message.id, 'msg1');
assert.equal(recorded.matchId, 'm1');
assert.equal(recorded.quote.terms.moq, '1 x 20ft');
assert.equal(recorded.quote.terms.payment, 'lc_sight', 'Thanh toán đi qua tới báo giá lưu');
assert.deepEqual(JSON.parse(JSON.stringify(log.map((l) => l[0]))), ['publish', 'alert', 'claim'], 'Công bố, báo người mua một email, rồi chặn email chat trùng');
assert.deepEqual(JSON.parse(JSON.stringify(log[2].slice(1))), ['chat_conversations', 'c1', 'buyer_notified_at', null, '2026-12-17T08:01:00.000Z']);
assert.equal(posted.length, 1);
assert.equal(posted[0].sender, 'supplier');
assert.match(posted[0].body, /View the full quote: https:\/\/www\.veximtrade\.com\/buyer\/account\/requests\/r1\/offers\/m1/);

log.length = 0; posted.length = 0;
assert.equal((await rfqQuote.submitChatQuote({ store: makeStore(baseMatch), conversation, supplierId: 's1', actorEmail: 'x', fields: { ...fields, price: 'abc' } })).error,
  'price', 'Giá sai thì báo đúng ô');
assert.equal((await rfqQuote.submitChatQuote({ store: makeStore({ ...baseMatch, slot_claimed_at: null }), conversation, supplierId: 's1', actorEmail: 'x', fields })).error,
  'unavailable', 'Chưa mở RFQ');
assert.equal(log.length + posted.length, 0, 'Lỗi thì không công bố, không gửi tin');

/* ---------- 3a. RFQ trực tiếp: báo giá trong cuộc chung giữa hai bên ---------- */
const directRfq = (id, extra = {}) => ({ id, code: `RFQ-${id}`, status: 'matching', source_product_id: 'p1', preferred_supplier_ids: ['s1'], product_text: `Cashew ${id}\nmore`,
  specs: { buyer_contact_policy_version: 'rfq_contact_v2', buyer_contact_consent_at: T, buyer_contact_consent_source: 'rfq_form',
    buyer_contact: { company: 'Acme', contact_name: 'Ana', email: 'buyer@acme.de' } }, unit: 'MT', incoterm: 'FOB', ...extra });
const directMatch = (id, extra = {}) => ({ ...baseMatch, id: `m-${id}`, rfq_id: id, slot_claimed_at: null, ...extra });
const directRfqs = [directRfq('d1'), directRfq('d2'), directRfq('d3'), directRfq('d4', { status: 'won' }), directRfq('d5', { preferred_supplier_ids: ['s2'] }), rfq];
const directMatches = { d1: directMatch('d1', { quote_price: 5, status: 'presented_to_buyer' }), d2: directMatch('d2'), d3: directMatch('d3', { status: 'declined' }), d4: directMatch('d4'), d5: directMatch('d5'), r1: baseMatch };
const shared = { ...conversation, id: 'c-shared', rfq_id: null };
const asked = [];
const directStore = { ...makeStore(baseMatch), listBuyerRfqsByEmail: async (email) => { asked.push(email); return directRfqs; },
  getRfq: async (id) => directRfqs.find((r) => r.id === id) ?? null, listRfqMatches: async (id) => [directMatches[id]] };
const targets = await rfqQuote.chatQuoteTargets(directStore, shared, 's1');
assert.deepEqual([...targets].map((t) => [t.matchId, t.title, t.revise]).map((r) => [...r]), [['m-d2', 'Cashew d2', false], ['m-d1', 'Cashew d1', true]],
  'Chỉ RFQ trực tiếp còn mở của chính người mua gửi cho nhà cung cấp này; RFQ chưa báo giá đứng trước, RFQ chung không lẫn vào');
assert.deepEqual(asked, ['buyer@acme.de'], 'Người mua lấy từ cuộc chat');
assert.equal((await rfqQuote.chatQuoteTargets(directStore, shared, 's2')).length, 0, 'Nhà cung cấp khác không thấy nút');
const send = (extra) => rfqQuote.submitChatQuote({ store: directStore, conversation: shared, supplierId: 's1', actorEmail: 'owner@mekong.vn', fields: { ...fields, ...extra } });
assert.equal((await send({})).error, 'unavailable', 'Cuộc có nhiều RFQ mà không nói rõ RFQ nào thì không đoán');
for (const id of ['m-d3', 'm-d4', 'm-d5', 'm1', 'x']) assert.equal((await send({ match_id: id })).error, 'unavailable', `${id}: không báo giá được từ cuộc này`);
assert.equal(log.length + posted.length, 0);
assert.equal((await send({ match_id: 'm-d2' })).ok, true);
assert.equal(recorded.matchId, 'm-d2', 'Báo giá vào đúng RFQ người bán đang chọn');
log.length = 0; posted.length = 0;

/* ---------- 3b. Nút "Báo ngay qua email" ở đầu khung chat ---------- */
const updates = [];
const followStore = (match) => ({ ...makeStore(match), updateRfqMatch: async (id, patch) => { updates.push([id, patch]); return { ...match, ...patch }; } });
assert.equal((await rfqQuote.chatFollowState(followStore(baseMatch), conversation, 's1')).on, false, 'Đã mở RFQ, chưa bật');
assert.equal((await rfqQuote.chatFollowState(followStore({ ...baseMatch, supplier_follows_buyer_at: T }), conversation, 's1')).on, true);
assert.equal(await rfqQuote.chatFollowState(followStore({ ...baseMatch, slot_claimed_at: null }), conversation, 's1'), null, 'Chưa mở RFQ thì không có nút');
assert.equal(await rfqQuote.chatFollowState(followStore(baseMatch), conversation, 's2'), null, 'Nhà cung cấp khác');
assert.equal((await rfqQuote.setChatFollow(followStore(baseMatch), conversation, 's1', true, now)).on, true, 'Bật');
assert.equal(updates[0][1].supplier_follows_buyer_at, now.toISOString());
assert.equal((await rfqQuote.setChatFollow(followStore({ ...baseMatch, supplier_follows_buyer_at: T }), conversation, 's1', false, now)).on, false, 'Tắt');
assert.equal(updates[1][1].supplier_follows_buyer_at, null);
assert.equal((await rfqQuote.setChatFollow(followStore({ ...baseMatch, supplier_follows_buyer_at: T }), conversation, 's1', true, now)).on, true, 'Đã bật thì giữ nguyên');
assert.equal(updates.length, 2, 'Không ghi lại khi không đổi');
assert.equal(await rfqQuote.setChatFollow(followStore({ ...baseMatch, slot_claimed_at: null }), conversation, 's1', true, now), null);
assert.match(read('lib/supplier-portal/quote.ts'), /isOpenPolicyRfq\(rfq\) && match\.quote_price == null && !match\.supplier_follows_buyer_at \? \{ supplier_follows_buyer_at: now \}/, 'Báo giá đầu tự bật Báo ngay qua email');

/* ---------- 4. Báo ngay cho nhà cung cấp đang theo dõi ---------- */
const sent = [];
const chats = { c1: { id: 'c1', rfq_id: 'r1', supplier_id: 's1', buyer_email: 'buyer@acme.de', product_name: 'Cashew', last_message_preview: 'Can you do 2 MT?',
  last_message_at: T, last_sender: 'buyer', supplier_notified_at: null } };
let follow = T;
const nstore = {
  getChatConversation: async (id) => chats[id] ?? null,
  listChatMessages: async () => [],
  listRfqMatches: async () => [{ ...baseMatch, supplier_follows_buyer_at: follow }],
  claimChatNotification: async (_t, id, column, expected, next) => {
    if ((chats[id][column] ?? null) !== expected) return false; chats[id][column] = next; return true;
  },
  listUsers: async () => [{ id: 'u1', is_active: true, role: 'supplier', supplier_id: 's1', email: 'Owner@Mekong.vn' }],
  getSupplier: async (id) => ({ id, email: 'contact@mekong.vn' }),
};
const notify = loader({
  '@/lib/brand/colors.json': { default: { primary: '#123', surface: '#eee', muted: '#999' } },
  'next/server': { after: () => { throw new Error('outside request'); } },
  '@/lib/config': { FROM_ADDRESS: 'Vexim <hello@veximtrade.com>', SERVICE_FROM_ADDRESS: 'Vexim <service@veximtrade.com>' },
  '@/lib/email/send': { transport: async (m) => { sent.push(m); return { ok: true, status: 'sent' }; } },
  '@/lib/email/templates': { escapeHtml: (s) => String(s), wrapPlainEmail: ({ body }) => body },
  '@/lib/supplier-portal/notify': { notificationOrigin: () => 'https://www.veximtrade.com' },
  '@/lib/site': { SITE_URL: 'https://www.veximtrade.com' },
  './translate': { translateChatMessage: async () => null },
  './service': { buyerLabel: async () => 'Acme GmbH', supplierSideBuyerLabel: async () => 'Acme GmbH', supplierName: (s) => s.name },
  './support': { deskRecipients: () => ['hello@veximtrade.com'] },
  '@/lib/email/sender': { isOwnMailAddress: (a) => /@veximtrade\.com>?$/i.test(String(a ?? '').trim()) },
})('lib/chat/notify.ts');
const nowMs = Date.parse(T) + 1000;
assert.equal(await notify.notifyFollowingSupplier(nstore, 'c1', nowMs), true, 'Gửi ngay');
assert.equal(sent.length, 1);
assert.deepEqual(JSON.parse(JSON.stringify([sent[0].to].flat())), ['owner@mekong.vn']);
assert.equal(await notify.notifyFollowingSupplier(nstore, 'c1', nowMs), false, 'Không gửi trùng cho cùng tin');
chats.c1.last_message_at = '2026-12-17T09:00:00.000Z';
assert.equal(await notify.notifyFollowingSupplier(nstore, 'c1', nowMs + 3600_000), true, 'Tin mới thì báo tiếp');
assert.equal(sent.length, 2);
follow = null; chats.c1.last_message_at = '2026-12-17T10:00:00.000Z';
assert.equal(await notify.notifyFollowingSupplier(nstore, 'c1', nowMs + 7200_000), false, 'Tắt theo dõi thì theo email gộp như thường');
assert.equal(sent.length, 2);
assert.doesNotThrow(() => notify.scheduleFollowedNotice(nstore, 'c1'), 'Ngoài request không lỗi');

/* ---------- 5. Nối dây ---------- */
const route = read('app/api/chat/[id]/route.ts');
assert.match(route, /scheduleFollowedNotice\(/, 'Người mua nhắn thì báo nhà cung cấp đang theo dõi');
assert.match(route, /chatQuoteTargets\(/, 'Khung chat nhà cung cấp nhận thông tin nút Báo giá');
assert.match(read('lib/rfq/open-chat.ts'), /scheduleFollowedNotice\(/);
const quoteRoute = read('app/api/chat/[id]/quote/route.ts');
assert.match(quoteRoute, /sameOrigin/, 'Chặn gửi từ trang khác');
assert.match(quoteRoute, /submitChatQuote\(/);
const workspace = read('components/chat/chat-workspace.tsx');
assert.match(workspace, /<ComposerMenu[\s\S]*?id: "chat-quote"[\s\S]*?id: "chat-attach"/, 'Nút + của nhà cung cấp có Báo giá và Đính kèm tệp');
assert.match(workspace, /<ChatQuotePanel/);
// Form báo giá là <form>: nằm trong form nhập tin thì trình duyệt bỏ onSubmit và tải lại trang, báo giá mất (lỗi 19/12/2026).
const composer = workspace.slice(workspace.indexOf('<form'), workspace.lastIndexOf('</form>'));
assert.equal(workspace.split('<form').length, 2, 'Khung chat có đúng một form nhập tin');
assert.doesNotMatch(composer, /<ChatQuotePanel/, 'Form báo giá đứng ngoài form nhập tin');
const matchPage = read('app/supplier/portal/rfqs/[matchId]/page.tsx');
assert.match(matchPage, /canQuote && <form action=\{openDirectQuoteAction\}/, 'RFQ trực tiếp có nút Báo giá ngay trên trang RFQ');
assert.match(read('components/chat/chat-quote.tsx'), /data-testid="chat-follow"/, 'Nút Báo ngay qua email');
assert.doesNotMatch(read('components/chat/chat-quote.tsx'), /chat-quote-follow|follow_buyer/, 'Form báo giá không còn nút gạt');
assert.match(workspace, /<ChatFollowToggle/, 'Nút Báo ngay qua email ở đầu khung chat');
const followRoute = read('app/api/chat/[id]/follow/route.ts');
assert.match(followRoute, /sameOrigin/);
assert.match(followRoute, /setChatFollow\(/);
assert.match(route, /chatFollowState\(/);
assert.match(read('app/supplier/portal/rfqs/page.tsx'), /data-testid="rfq-following"/, 'Nhãn Đang báo qua email trên trang RFQ');
assert.match(read('lib/chat/quote-labels.ts'), /follow: "Báo ngay qua email"/);
assert.match(read('app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx'), /data-testid="quote-chat"/, 'Người mua chat với nhà cung cấp từ báo giá');
assert.match(read('supabase/migrations/20270112_rfq_follow_buyer.sql'), /add column if not exists supplier_follows_buyer_at timestamptz/);
assert.match(read('lib/supplier-portal/dashboard.ts'), /chat:\$\{c\.id\}/, 'Chuông trong cổng có tin của người mua đang theo dõi');

console.log('check-chat-quote: ok');

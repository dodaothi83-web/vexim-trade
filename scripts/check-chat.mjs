// node --experimental-strip-types --no-warnings scripts/check-chat.mjs
// Chat người mua ↔ nhà cung cấp (thay luồng email của Ask supplier): nội dung, chống spam,
// chưa đọc, giới hạn email báo tin mới, quyền xem, không lộ email người mua cho nhà cung cấp.
import { mediaMocks } from './lib/media-mocks.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as translateCore from '../lib/chat/translate-core.ts';
import * as core from '../lib/chat/core.ts';
import * as fileCore from '../lib/chat/attachments-core.ts';

/* ---------- 1. Quy tắc thuần ---------- */
assert.deepEqual({ ...core.cleanChatBody('  hello \r\n world  ') }, { ok: true, body: 'hello\n world' });
assert.equal(core.cleanChatBody('   ').ok, false);
assert.equal(core.cleanChatBody('x'.repeat(4001)).error, 'too_long');
const now = Date.parse('2026-11-06T10:00:00Z');
const burst = Array.from({ length: 20 }, (_, i) => ({ sender: 'buyer', created_at: new Date(now - i * 1000).toISOString() }));
assert.equal(core.chatRateLimited(burst, 'buyer', now), true, '20 tin trong 10 phút là chạm trần');
assert.equal(core.chatRateLimited(burst, 'supplier', now), false, 'Trần tính riêng từng bên');
assert.equal(core.chatRateLimited(burst.map((m) => ({ ...m, created_at: new Date(now - 11 * 60_000).toISOString() })), 'buyer', now), false);
const conv = { last_message_at: '2026-11-06T09:00:00Z', last_sender: 'buyer', buyer_last_read_at: '2026-11-06T09:00:00Z', supplier_last_read_at: null };
assert.equal(core.hasUnread(conv, 'supplier'), true);
assert.equal(core.hasUnread(conv, 'buyer'), false, 'Tin của chính mình không phải chưa đọc');
assert.equal(core.hasUnread({ ...conv, supplier_last_read_at: '2026-11-06T09:30:00Z' }, 'supplier'), false);
assert.equal(core.tooManyNewConversations(Array.from({ length: 20 }, () => ({ created_at: '2026-11-06T09:00:00Z' })), now), true);

/* ---------- 2. Dịch vụ với kho giả ---------- */
function load(file, mocks) {
  const out = ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(out, { module, exports: module.exports, console: { ...console, error() {} }, Date, Promise, require: (id) => {
    if (id === '@/lib/brand/colors.json') return { default: { primary: '#123', surface: '#eee', muted: '#999' } };
    assert.ok((id in mocks || id in mediaMocks), `Unexpected ${id} in ${file}`); return id in mocks ? mocks[id] : mediaMocks[id];
  } });
  return module.exports;
}
const conversations = [], messages = [], sent = [];
const rfqs = { 'r-open': { id: 'r-open', status: 'matching', destination_country: 'DE', specs: { buyer_contact_policy_version: 'rfq_open_v1', buyer_contact_shares: [] } } };
let seq = 0;
const store = {
  findChatConversation: async (email, sid, rfqId) => conversations.find((c) => c.buyer_email === email && c.supplier_id === sid && (c.rfq_id ?? null) === (rfqId ?? null)) ?? null,
  getRfq: async (id) => rfqs[id] ?? null,
  getRfqBoardPostByRfq: async (id) => id === 'r-open' ? { buyer_label: 'Nhà nhập khẩu tại Đức' } : null,
  getChatConversation: async (id) => conversations.find((c) => c.id === id) ?? null,
  createChatConversation: async (input) => { const c = { ...input, id: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`, created_at: new Date().toISOString(), last_message_at: null, last_sender: null, buyer_last_read_at: null, supplier_last_read_at: null, buyer_notified_at: null, supplier_notified_at: null }; conversations.push(c); return c; },
  updateChatConversation: async (id, patch) => Object.assign(conversations.find((c) => c.id === id), patch),
  listChatConversations: async ({ buyerEmail }) => conversations.filter((c) => !buyerEmail || c.buyer_email === buyerEmail),
  listChatMessages: async (id) => messages.filter((m) => m.conversation_id === id),
  addChatMessage: async (input) => { const m = { ...input, id: `m${++seq}`, created_at: new Date(Date.now() + seq).toISOString() }; messages.push(m); return m; },
  getSupplier: async (id) => ({ id, name: 'Mekong Agri', display_name: 'Mekong Agri', status: 'published', onboarding_status: id === 's-legacy' ? 'not_started' : 'approved', slug: 'mekong', email: 'contact@mekong.vn' }),
  listUsers: async () => [{ is_active: true, role: 'supplier', supplier_id: 's1', email: 'Owner@Mekong.vn' }, { is_active: true, role: 'supplier', supplier_id: 's2', email: 'other@x.vn' }],
  getBuyerUserByEmail: async () => ({ company_name: 'Acme GmbH' }),
  getBuyerByEmail: async () => null,
  listSupplierRfqInvitations: async (sid) => invitations.filter((m) => m.supplier_id === sid),
  getBuyer: async (id) => buyers[id] ?? null,
  updateRfqMatch: async (id, patch) => Object.assign(invitations.find((m) => m.id === id), patch),
};
const invitations = [], buyers = {};
const records = { p1: { card: { id: 'p1', name: 'Cashew W320', cardImagePath: 'p1/cover.jpg', imagePaths: [], price: '6.20 USD/kg' }, product: { id: 'p1', name: 'Cashew W320' }, supplier: { id: 's1' }, category: { slug: 'cashew' } } };
const contactedEmails = [];
const chat = load('../lib/chat/service.ts', {
  '@/lib/crm/buyer-contacted': { markEmailBuyersContacted: async (_store, email) => { contactedEmails.push(email); } },
  './attachments': { attachmentsByMessage: async () => new Map(), readyAttachmentsFor: async () => [] }, './attachments-core': fileCore,
  'server-only': {},
  '@/lib/config': { FROM_ADDRESS: 'Vexim <hello@veximtrade.com>', SERVICE_FROM_ADDRESS: 'Vexim <service@veximtrade.com>' },
  '@/lib/email/send': { transport: async (m) => { sent.push(m); return { ok: true, status: 'sent' }; } },
  '@/lib/email/templates': { escapeHtml: (s) => String(s).replaceAll('<', '&lt;'), wrapPlainEmail: ({ body }) => body },
  '@/lib/public/product-catalog': { getPublicProductRecordsByIds: async (ids) => ids.map((id) => records[id]).filter(Boolean) },
  '@/lib/supplier-portal/notify': { notificationOrigin: () => 'https://www.veximtrade.com' },
  '@/lib/site': { SITE_URL: 'https://www.veximtrade.com' },
  '@/lib/public/supplier-name': { supplierShortName: (s) => s.display_name || s.trade_name || s.name },
  './core': core,
  './translate': { translateChatMessage: async () => null }, './translate-core': translateCore, '@/lib/public/supplier-activity': { SHOW_SUPPLIER_ACTIVITY_TO_BUYERS: false }, 
  './presence': load('../lib/chat/presence.ts', {}),
  '@/lib/supplier-portal/onboarding': { portalApproved: (s) => s.onboarding_status === 'approved' },
});

await assert.rejects(chat.startConversation({ store, buyerEmail: 'buyer@acme.de', productId: 'gone', body: 'Hi' }), /product_unavailable/, 'Không hỏi được sản phẩm không công khai');
const C1 = '00000000-0000-4000-8000-000000000001';
const first = await chat.startConversation({ store, buyerEmail: 'buyer@acme.de', productId: 'p1', body: 'Price for 1 container? <b>' });
assert.equal(first.supplier_id, 's1');
assert.equal(sent.length, 0, 'Không gửi email ngay: bộ quét gửi sau 10 phút nếu chưa đọc (check-chat-notify)');
const again = await chat.startConversation({ store, buyerEmail: 'buyer@acme.de', productId: 'p1', body: 'And samples?' });
assert.equal(again.id, first.id, 'Hỏi lại cùng nhà cung cấp mở lại đúng cuộc cũ');
assert.equal(conversations.length, 1);
assert.equal(sent.length, 0);
assert.equal(chat.conversationViews && conversations[0].last_sender, 'buyer');

// Quyền xem: chỉ người mua đó và nhà cung cấp đó.
await chat.ownedConversation(store, C1, { side: 'buyer', email: 'BUYER@acme.de' });
await chat.ownedConversation(store, C1, { side: 'supplier', supplierId: 's1' });
await assert.rejects(chat.ownedConversation(store, C1, { side: 'buyer', email: 'other@acme.de' }), /not_found/);
await assert.rejects(chat.ownedConversation(store, C1, { side: 'supplier', supplierId: 's2' }), /not_found/);

// Nhà cung cấp trả lời: nhà cung cấp coi như đã đọc; email cho người mua do bộ quét gửi.
assert.deepEqual(contactedEmails, [], 'Buyer messages do not change the CRM stage');
await chat.postMessage({ store, conversation: conversations[0], sender: 'supplier', senderEmail: 'owner@mekong.vn', body: 'USD 6.2/kg FOB' });
assert.equal(sent.length, 0);
assert.deepEqual(contactedEmails, [conversations[0].buyer_email], 'A supplier reply moves the buyer out of Khách mới');
const views = await chat.conversationViews(store, conversations, 'buyer');
assert.equal(views[0].unread, true, 'Người mua có tin chưa đọc');
assert.equal(views[0].counterpart, 'Mekong Agri');
const supplierViews = await chat.conversationViews(store, conversations, 'supplier');
assert.equal(supplierViews[0].unread, false);
assert.equal(supplierViews[0].counterpart, 'Acme GmbH');
assert.doesNotMatch(JSON.stringify(supplierViews), /buyer@acme\.de/, 'Danh sách của nhà cung cấp không có email người mua');
await chat.markConversationRead(store, conversations[0], 'buyer');
assert.equal((await chat.conversationViews(store, conversations, 'buyer'))[0].unread, false);
await assert.rejects(chat.postMessage({ store, conversation: conversations[0], sender: 'buyer', senderEmail: 'buyer@acme.de', body: '   ' }), /empty/);

// Cửa sổ chat trên trang sản phẩm: tìm lại cuộc cũ, chỉ đính kèm sản phẩm đúng nhà cung cấp.
records.p2 = { card: { id: 'p2', name: 'Pepper', imagePaths: [] }, product: { id: 'p2', name: 'Pepper' }, supplier: { id: 's2' }, category: { slug: 'pepper' } };
assert.equal(await chat.existingConversationForProduct(store, 'buyer@acme.de', 'p1'), conversations[0].id);
assert.equal(await chat.existingConversationForProduct(store, 'buyer@acme.de', 'p2'), null, 'Nhà cung cấp chưa hỏi: cuộc mới');
await assert.rejects(chat.existingConversationForProduct(store, 'buyer@acme.de', 'gone'), /product_unavailable/);
assert.equal(JSON.stringify(await chat.attachableProduct(conversations[0], 'p1')), JSON.stringify({ id: 'p1', name: 'Cashew W320' }));
assert.equal(await chat.attachableProduct(conversations[0], 'p2'), null, 'Không gắn sản phẩm của nhà cung cấp khác');
// Tin có sản phẩm hiện thẻ có ảnh, giá và đường dẫn trang sản phẩm; sản phẩm đã gỡ chỉ còn tên.
const cardViews = await chat.messageViews([
  { id: 'a', sender: 'buyer', body: 'Hi', product_id: 'p1', product_name: 'Cashew W320', created_at: '2026-11-06T00:00:00Z' },
  { id: 'b', sender: 'buyer', body: 'Old', product_id: 'gone', product_name: 'Old product', created_at: '2026-11-06T00:01:00Z' },
], 'supplier');
assert.equal(cardViews[0].product.imageUrl, '/public-media/p1/cover.jpg');
assert.equal(cardViews[0].product.href, '/products/cashew/p1');
assert.equal(cardViews[0].product.price, '6.20 USD/kg');
assert.equal(cardViews[1].product.name, 'Old product');
assert.equal(cardViews[1].product.href, null);

// Chỉ mở chat khi nhà cung cấp trả lời được: cổng đã duyệt và có tài khoản cổng đang hoạt động.
assert.equal(await chat.supplierChatAvailable(store, 's1'), true);
assert.equal(await chat.supplierChatAvailable(store, 's-legacy'), false, 'Hồ sơ Vexim tạo, chưa có cổng: không chat');
assert.equal(await chat.supplierChatAvailable(store, 's3'), false, 'Cổng duyệt nhưng không có tài khoản hoạt động: không chat');
await assert.rejects(chat.startSupplierConversation({ store, buyerEmail: 'new@buyer.com', supplierId: 's-legacy', body: 'Hi' }), /supplier_unavailable/);
// Chat từ trang nhà cung cấp: không gắn sản phẩm; đã có cuộc thì mở lại đúng cuộc cũ.
const fromProfile = await chat.startSupplierConversation({ store, buyerEmail: 'buyer@acme.de', supplierId: 's1', body: 'Do you offer OEM?' });
assert.equal(fromProfile.id, conversations[0].id, 'Mở lại đúng cuộc cũ với nhà cung cấp này');
const fresh = await chat.startSupplierConversation({ store, buyerEmail: 'profile@buyer.com', supplierId: 's2', body: 'Which markets do you export to?' });
assert.equal(fresh.product_id, null, 'Cuộc mở từ trang nhà cung cấp không gắn sản phẩm');
assert.equal(await chat.existingConversationForSupplier(store, 'profile@buyer.com', 's2'), fresh.id);
// Nhà cung cấp hỏi người mua về RFQ trực tiếp: vào chung Tin nhắn, mở lại cuộc sẵn có, tin gửi với tư cách nhà cung cấp.
const rfqChat = await chat.startSupplierRfqConversation({ store, supplierId: 's2', supplierEmail: 'Other@X.vn', buyerEmail: ' Profile@Buyer.com ',
  label: 'RFQ-20261122-00001 · Passion fruit', body: '  What packing do you need?  ' });
assert.equal(rfqChat.id, fresh.id, 'Không tạo cuộc thứ hai với cùng người mua');
const rfqMsg = messages.filter((m) => m.conversation_id === fresh.id).at(-1);
assert.equal(rfqMsg.sender, 'supplier'); assert.equal(rfqMsg.sender_email, 'other@x.vn'); assert.equal(rfqMsg.body, 'What packing do you need?');
assert.equal(conversations.find((c) => c.id === fresh.id).last_sender, 'supplier');
const rfqNew = await chat.startSupplierRfqConversation({ store, supplierId: 's1', supplierEmail: 'owner@mekong.vn', buyerEmail: 'rfq-only@buyer.com',
  label: 'RFQ-20261122-00002 · Cashew', body: 'Hello' });
assert.equal(rfqNew.product_id, null); assert.equal(rfqNew.product_name, 'RFQ-20261122-00002 · Cashew', 'Cuộc mới mang mã RFQ làm tiêu đề');
assert.equal(rfqNew.buyer_email, 'rfq-only@buyer.com');
await assert.rejects(chat.startSupplierRfqConversation({ store, supplierId: 's1', supplierEmail: 'owner@mekong.vn', buyerEmail: 'x@buyer.com', label: 'RFQ', body: '   ' }), /empty/);
assert.equal(conversations.filter((c) => c.buyer_email === 'x@buyer.com').length, 0, 'Tin rỗng không tạo cuộc trò chuyện');

/* ---------- 3. API và giao diện ---------- */
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
for (const f of ['app/api/chat/start/route.ts', 'app/api/chat/[id]/route.ts']) assert.match(read(f), /sameOrigin\(request\)/, `${f}: chặn gửi từ trang khác`);
assert.match(read('app/api/chat/[id]/route.ts'), /ownedConversation\(/, 'Đọc và gửi đều kiểm quyền sở hữu');
assert.match(read('app/api/chat/[id]/route.ts'), /viewer\.side === "buyer" && typeof payload\.productId === "string" \? await attachableProduct/);
assert.match(read('app/api/chat/start/route.ts'), /export async function GET/);
assert.match(read('app/api/chat/start/route.ts'), /startSupplierConversation\(/);
// Hồ sơ thử (synthetic) không có nút Chat; nút Chat ở trang Basic nằm trong khung cao 44px.
assert.match(read('components/public/supplier-storefront.tsx'), /\{!synthetic && chatAction && <div className="\[&>button\]:h-11 \[&>button\]:w-full">\{chatAction\}<\/div>\}/);
assert.doesNotMatch(read('components/public/supplier-storefront.tsx'), />Browse products</, 'Bỏ nút Browse products');
assert.match(read('app/(public)/suppliers/[slug]/supplier-profile-view.tsx'), /chatAction=\{canChat \?/);
assert.match(read('app/(public)/products/[slug]/[productId]/page.tsx'), /\{canChat && <Suspense/, 'Trang sản phẩm cũng chỉ hiện chat khi nhà cung cấp trả lời được');
// Thẻ sản phẩm trong khung chat có ảnh, giá, đường dẫn; nút đổi tên thành Chat with supplier.
assert.match(read('lib/chat/service.ts'), /cardImagePath/);
assert.match(read('components/chat/chat-workspace.tsx'), /data-testid="chat-product-card"/);
assert.match(read('components/products/ask-supplier-dialog.tsx'), /t\.chatWithSupplier/);
assert.match(read('lib/i18n/product-page.ts'), /chatWithSupplier: "Chat with supplier"/);
assert.doesNotMatch(read('components/products/ask-supplier-dialog.tsx'), />Ask supplier</);
// Email chỉ để báo tin mới; trả lời diễn ra trên Vexim, không qua hộp thư.
assert.match(read('lib/chat/notify.ts'), /Vui lòng không trả lời email này/);
assert.match(read('lib/chat/notify.ts'), /Please do not reply to this email/);
assert.match(read('lib/chat/viewer.ts'), /account\?\.verified_at/, 'Người mua phải xác minh email');
assert.match(read('lib/chat/viewer.ts'), /portalApproved\(access\.supplier\)/, 'Nhà cung cấp phải được duyệt cổng');
assert.match(read('app/supplier/portal/messages/page.tsx'), /<ChatWorkspace side="supplier"/);
assert.match(read('app/(public)/buyer/account/messages/page.tsx'), /<ChatWorkspace side="buyer"/);
assert.match(read('components/supplier-sidebar.tsx'), /\/supplier\/portal\/messages/);
const migration = read('supabase/migrations/20261110_supplier_chat.sql');
assert.match(migration, /chat_conversations_pair_key/);
assert.match(migration, /revoke all on table public\.chat_messages from public, anon, authenticated/);
// RFQ chung (chính sách mở): cuộc riêng cho từng RFQ, người mua ẩn danh, chặn liên hệ hai chiều tới khi chia sẻ.
const openChat = await chat.openBuyerRfqConversation({ store, buyerEmail: 'buyer@acme.de', supplierId: 's1', rfqId: 'r-open', label: 'RFQ-9 · Cashew' });
assert.notEqual(openChat.id, conversations[0].id, 'Không dùng cuộc chung có tên công ty người mua');
assert.equal(openChat.rfq_id, 'r-open');
assert.equal((await chat.openBuyerRfqConversation({ store, buyerEmail: 'BUYER@acme.de', supplierId: 's1', rfqId: 'r-open', label: 'x' })).id, openChat.id, 'Bấm lại mở đúng cuộc RFQ');
// 17/12/2026: nhà cung cấp mở RFQ chung thấy liên hệ người mua, nên cuộc RFQ hiện tên và cho gửi liên hệ.
const named = (await chat.conversationViews(store, [openChat], 'supplier'))[0];
assert.equal(named.counterpart, 'Acme GmbH', 'RFQ chung: nhà cung cấp đã mở thấy tên công ty người mua');
assert.equal(await chat.rfqChatPrivacy(store, openChat), null, 'Không còn che danh tính trong cuộc RFQ chung');
await chat.postMessage({ store, conversation: openChat, sender: 'supplier', senderEmail: 'owner@mekong.vn', body: 'Call +84 912 345 678' });
await chat.postMessage({ store, conversation: openChat, sender: 'supplier', senderEmail: 'owner@mekong.vn', body: 'Which grade do you need?' });
const fromSupplier = await chat.startSupplierRfqConversation({ store, supplierId: 's1', supplierEmail: 'owner@mekong.vn', buyerEmail: 'buyer@acme.de', label: 'RFQ-9', body: 'W320 or W240?', rfqId: 'r-open' });
assert.equal(fromSupplier.id, openChat.id, 'NCC hỏi từ trang RFQ vào đúng cuộc RFQ');
await chat.postMessage({ store, conversation: openChat, sender: 'buyer', senderEmail: 'buyer@acme.de', body: 'Mail me at buyer@acme.de' });
assert.equal(await chat.rfqChatPrivacy(store, { rfq_id: 'missing', supplier_id: 's1' }).then((p) => p?.label), 'Người mua ẩn danh', 'Không đọc được RFQ: vẫn ẩn danh');
assert.equal(await chat.rfqChatPrivacy(store, { rfq_id: null, supplier_id: 's1' }), null);

// RFQ trực tiếp (từ trang sản phẩm) không có cuộc riêng: NCC nhắn người mua trong cuộc chung thì RFQ
// của chính người mua đó rời "RFQ cần bạn phản hồi"; RFQ của người mua khác, RFQ chung và RFQ gửi sau tin thì không.
const past = new Date(Date.now() - 3600_000).toISOString(), future = new Date(Date.now() + 3600_000).toISOString();
Object.assign(rfqs, {
  'r-direct': { id: 'r-direct', buyer_id: 'b1', source_product_id: 'p1', preferred_supplier_ids: ['s1'], specs: {} },
  'r-other': { id: 'r-other', buyer_id: 'b2', source_product_id: 'p1', preferred_supplier_ids: ['s1'], specs: {} },
  'r-later': { id: 'r-later', buyer_id: 'b1', source_product_id: 'p1', preferred_supplier_ids: ['s1'], specs: {} },
});
Object.assign(buyers, { b1: { id: 'b1', email: 'Buyer@Acme.de' }, b2: { id: 'b2', email: 'someone@else.de' } });
const invite = (id, rfq_id, sent_to_supplier_at, extra = {}) => ({ id, rfq_id, supplier_id: 's1', status: 'sent_to_supplier', sent_to_supplier_at, supplier_replied_at: null, ...extra });
invitations.push(invite('m-direct', 'r-direct', past), invite('m-other', 'r-other', past), invite('m-later', 'r-later', future),
  invite('m-open', 'r-open', past), invite('m-done', 'r-direct', past, { supplier_replied_at: '2026-01-01T00:00:00Z' }));
await chat.postMessage({ store, conversation: conversations[0], sender: 'supplier', senderEmail: 'owner@mekong.vn', body: 'We can ship W320 in January.' });
const repliedOf = (id) => invitations.find((m) => m.id === id).supplier_replied_at;
assert.ok(repliedOf('m-direct'), 'Direct RFQ of this buyer counts as replied when the supplier messages them');
assert.equal(repliedOf('m-other'), null, 'Another buyer\'s RFQ stays in Needs reply');
assert.equal(repliedOf('m-later'), null, 'An RFQ sent after the message stays in Needs reply');
assert.equal(repliedOf('m-open'), null, 'Open RFQs use their own RFQ chat, not the shared conversation');
assert.equal(repliedOf('m-done'), '2026-01-01T00:00:00Z', 'First reply time is never overwritten');
await chat.postMessage({ store, conversation: conversations[0], sender: 'buyer', senderEmail: 'buyer@acme.de', body: 'Thanks' });
assert.equal(repliedOf('m-other'), null, 'A buyer message never marks a supplier reply');

console.log('✅ Chat: body/limits/unread/notify rules, one thread per buyer-supplier, scoped access, no buyer email to supplier, API guards, migration.');

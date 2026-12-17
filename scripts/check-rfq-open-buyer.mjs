// node --experimental-strip-types --no-warnings scripts/check-rfq-open-buyer.mjs
// RFQ chung, phía người mua (PR3): thao tác trên báo giá, chat ẩn danh gắn RFQ, chặn liên hệ hai chiều,
// "Chọn báo giá này" đóng RFQ, "Không phù hợp" trả chỗ không hoàn lượt.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as rules from '../lib/rfq/open-rules.ts';
import * as contact from '../lib/rfq/buyer-contact.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const now = new Date('2026-12-20T10:00:00Z');
const rfq = (over = {}) => ({ id: 'r1', status: 'matching', specs: { buyer_contact_policy_version: contact.RFQ_OPEN_POLICY_VERSION, buyer_contact_shares: [] }, ...over });
const match = (over = {}) => ({ id: 'm1', rfq_id: 'r1', supplier_id: 's1', status: 'presented_to_buyer', sent_to_buyer_at: '2026-12-19T00:00:00Z',
  slot_claimed_at: '2026-12-18T00:00:00Z', slot_released_at: null, response_due_at: '2026-12-20T00:00:00Z', ...over });

assert.deepEqual(rules.openBuyerActions(rfq(), match()), ['message', 'select', 'reject', 'share'], 'Báo giá đã công bố: đủ bốn thao tác');
assert.deepEqual(rules.openBuyerActions(rfq({ specs: { buyer_contact_policy_version: 'rfq_mediated_v1' } }), match()), [], 'RFQ luồng cũ: không có');
assert.deepEqual(rules.openBuyerActions(rfq(), match({ sent_to_buyer_at: null, status: 'sent_to_supplier' })), [], 'Chưa có báo giá: không có');
assert.deepEqual(rules.openBuyerActions(rfq(), match({ rfq_id: 'other' })), [], 'Báo giá của RFQ khác');
assert.deepEqual(rules.openBuyerActions(rfq({ status: 'won' }), match()), [], 'RFQ đã đóng: báo giá khác không thao tác được');
assert.deepEqual(rules.openBuyerActions(rfq(), match({ slot_released_at: '2026-12-19T05:00:00Z', status: 'not_selected' })), [], 'Đã đánh dấu không phù hợp');
const shared = rfq({ specs: { buyer_contact_policy_version: contact.RFQ_OPEN_POLICY_VERSION,
  buyer_contact_shares: [{ supplier_id: 's1', at: '2026-12-19T00:00:00Z', by: 'buyer' }] } });
assert.deepEqual(rules.openBuyerActions(shared, match()), ['message', 'select', 'reject'], 'Đã chia sẻ thì không hiện Chia sẻ');
assert.deepEqual(rules.openBuyerActions(rfq({ status: 'won' }), match({ status: 'selected' })), ['message', 'share'], 'Báo giá đã chọn: vẫn nhắn tin được');
assert.deepEqual(rules.openBuyerActions({ ...shared, status: 'won' }, match({ status: 'selected' })), ['message']);

const summary = rules.openRfqSummary([match(), match({ id: 'm2', supplier_id: 's2', status: 'sent_to_supplier', sent_to_buyer_at: null, response_due_at: '2026-12-21T00:00:00Z' }),
  match({ id: 'm3', supplier_id: 's3', slot_released_at: '2026-12-19T00:00:00Z' })], now);
assert.deepEqual(summary, { quoted: 1, held: 2, total: 8 }, '"1/8 chỗ đã có báo giá": chỗ trả rồi không tính');

// Gửi RFQ chung từ /rfq dùng chính sách mở; RFQ gửi thẳng giữ nguyên.
const submit = read('lib/rfq/submit.ts');
assert.match(submit, /"rfq_form", !direct\)/);
const form = read('app/(public)/rfq/rfq-form.tsx');
assert.match(form, /Suppliers quote and message me in my Vexim account and see my contact details only if I share them\./);

// Thao tác người mua: kiểm quyền sở hữu, quy tắc chung, chọn báo giá đóng RFQ và trả chỗ còn lại.
const buyer = read('lib/rfq/open-buyer.ts');
assert.match(buyer, /status: "won", closed_reason: "buyer_selected_quote"/);
assert.match(buyer, /slotReleasePatch\(other, "rfq_closed", now\)/);
assert.match(buyer, /slotReleasePatch\(match, "rejected", new Date\(\)\)/, 'Không phù hợp: trả chỗ, không hoàn lượt');
assert.match(buyer, /addContactShare\(rfq\.specs/, 'Chọn báo giá cũng chia sẻ liên hệ với đúng nhà cung cấp đó');
const actions = read('app/(public)/buyer/account/requests/[id]/actions.ts');
assert.match(actions, /buyerOpenRfqAction[\s\S]*requireOwnedBuyerEnquiry/);
assert.match(actions, /openBuyerActions\(rfq, match\)\.includes\("message"\)/);

// Chat: cuộc riêng cho từng RFQ chung, nhãn ẩn danh, chặn liên hệ khi chưa chia sẻ.
const chat = read('lib/chat/service.ts');
assert.match(chat, /export async function rfqChatPrivacy/);
assert.match(chat, /withoutDirectContacts\(body\) !== body && await rfqChatPrivacy\(store, conversation\)\) throw new ChatError\("contact"\)/);
assert.match(chat, /if \(c\.rfq_id\) return \{ name: await supplierSideBuyerLabel\(store, c\), href: null \}/, 'Không dùng nhãn nhớ theo email cho cuộc RFQ');
assert.match(chat, /findChatConversation\(buyerEmail, input\.supplierId, input\.rfqId\)/, 'Người mua: cuộc riêng của RFQ, không dùng cuộc chung có tên công ty');
assert.match(chat, /findChatConversation\(buyerEmail, input\.supplierId, input\.rfqId \?\? null\)/, 'Nhà cung cấp: cùng quy tắc');
assert.match(read('lib/chat/notify.ts'), /from: await supplierSideBuyerLabel\(store, d\.chat\)/, 'Email báo tin cho NCC dùng nhãn ẩn danh');
const migration = read('supabase/migrations/20270108_chat_conversation_rfq.sql');
assert.match(migration, /\(buyer_email, supplier_id\) where rfq_id is null/);
assert.match(migration, /\(buyer_email, supplier_id, rfq_id\) where rfq_id is not null/);
assert.match(read('lib/db/supabase.ts'), /rfqId \? query\.eq\("rfq_id", rfqId\) : query\.is\("rfq_id", null\)/);
assert.match(read('lib/rfq/portal-core.ts'), /if \(isOpenRfq\(rfq\)\) return openSlotActive\(rfq, match\)/, 'NCC nhắn được khi đang giữ chỗ');

// Trang người mua: không có bàn Vexim; có số chỗ và nhãn từng báo giá.
const page = read('app/(public)/buyer/account/requests/[id]/page.tsx');
assert.doesNotMatch(page, /Mediated|mediatedThread/);
const detail = read('components/buyer-enquiry-detail.tsx');
assert.match(detail, /copy\.open\.slotsQuoted/);
assert.doesNotMatch(detail, /vexim-conversation|mediatedThread/);
const offer = read('app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx');
assert.match(offer, /data-testid="buyer-open-actions"/);
assert.doesNotMatch(offer, /vexim-conversation/);

// Bản dịch cổng: không dùng gạch dài.
const copy = read('lib/rfq/portal-copy.ts');
const openBlock = copy.slice(copy.indexOf('    open: {'), copy.indexOf('    slot: {'));
assert.ok(!/[—–]/.test(openBlock));
// CRM: Vexim chỉ tạo RFQ và duyệt đăng. Không chọn báo giá, chia sẻ liên hệ hay gỡ suất thay người mua.
assert.equal(rules.staffEnteredOpenRfq, undefined);
assert.equal(contact.addContactShare({ buyer_contact_policy_version: contact.RFQ_OPEN_POLICY_VERSION }, { supplier_id: 's1', at: 'x', by: 'staff', note: 'Gọi điện' }).ok, false);
assert.match(read('lib/rfq/staff-create.ts'), /"staff_entry", true\)/);
assert.match(read('lib/rfq/staff-create.ts'), /Chọn kênh Vexim nhận yêu cầu\./, 'RFQ nhân viên tạo phải ghi kênh người mua gửi yêu cầu');
for (const gone of ['app/crm/rfqs/[id]/open-actions.ts', 'app/crm/rfqs/[id]/compose-action.ts', 'app/crm/rfqs/[id]/mediation-actions.ts', 'app/crm/rfqs/[id]/outreach-actions.ts']) {
  assert.throws(() => read(gone), `${gone}: đã bỏ`);
}
assert.doesNotMatch(buyer, /removeOpenRfqSlot|"removed"/, 'Vexim không gỡ suất của nhà cung cấp');
assert.doesNotMatch(buyer, /by: "staff"/);
const quarantine = read('app/crm/rfqs/actions.ts');
assert.match(quarantine, /export async function quarantineRfqAction/);
assert.match(quarantine, /post && post\.status !== "draft"/, 'Chỉ cách ly trước khi bài được duyệt');
assert.match(buyer, /released\.push\(saved\);\n  \}\n  const closedRfq = await store\.updateRfq/, 'Chọn báo giá: trả chỗ trước khi đóng RFQ');
const crmPage = read('app/crm/rfqs/[id]/page.tsx');
assert.doesNotMatch(crmPage, /canMediate|vexim-conversations|consentedSendable|OpenRfqActions/, 'Trang CRM không còn thao tác thay hai bên');
assert.match(crmPage, /Việc của Vexim:/);
assert.match(read('app/crm/plans/actions.ts'), /max_quote_slots_month: quoteSlots/);
assert.match(read('app/crm/plans/catalog-editor.tsx'), /name="max_quote_slots_month"/);
console.log('check-rfq-open-buyer: ok');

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
assert.match(submit, /"rfq_form", direct \? false : "open"\)/);
const form = read('app/(public)/rfq/rfq-form.tsx');
assert.match(form, /Up to 8 suppliers can quote and message me in my Vexim account\./);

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

// Trang người mua: không còn bàn Vexim cho RFQ chung; có số chỗ và nhãn từng báo giá.
const page = read('app/(public)/buyer/account/requests/[id]/page.tsx');
assert.match(page, /if \(sourcing && !openRfq\)/);
const detail = read('components/buyer-enquiry-detail.tsx');
assert.match(detail, /copy\.open\.slotsQuoted/);
assert.match(detail, /\{sourcing && !open && <a href="#vexim-conversation"/);
const offer = read('app/(public)/buyer/account/requests/[id]/offers/[matchId]/page.tsx');
assert.match(offer, /data-testid="buyer-open-actions"/);
assert.match(offer, /\{sourcing && !open && <Link/);

// Bản dịch cổng: không dùng gạch dài.
const copy = read('lib/rfq/portal-copy.ts');
const openBlock = copy.slice(copy.indexOf('    open: {'), copy.indexOf('    slot: {'));
assert.ok(!/[—–]/.test(openBlock));
// PR4 (CRM): RFQ nhân viên nhập theo chính sách mở; nhân viên thao tác thay người mua, ghi kênh đồng ý.
assert.equal(rules.staffEnteredOpenRfq(rfq({ specs: { buyer_contact_policy_version: contact.RFQ_OPEN_POLICY_VERSION, buyer_contact_consent_source: 'staff_entry' } })), true);
assert.equal(rules.staffEnteredOpenRfq(rfq({ specs: { buyer_contact_policy_version: contact.RFQ_OPEN_POLICY_VERSION, buyer_contact_consent_source: 'rfq_form' } })), false, 'RFQ người mua tự gửi: nhân viên không làm thay');
assert.equal(rules.staffEnteredOpenRfq(rfq({ specs: { buyer_contact_policy_version: 'rfq_mediated_v1', buyer_contact_consent_source: 'staff_entry' } })), false);
assert.deepEqual(contact.addContactShare({ buyer_contact_policy_version: contact.RFQ_OPEN_POLICY_VERSION }, { supplier_id: 's1', at: 'x', by: 'staff' }), { ok: false, error: 'note_required' });
assert.match(read('lib/rfq/staff-create.ts'), /"staff_entry", "open"\)/);
const crmActions = read('app/crm/rfqs/[id]/open-actions.ts');
assert.match(crmActions, /guard\("rfq\.manage"\)/);
assert.match(crmActions, /if \(!staffEnteredOpenRfq\(rfq\)\) finish\(rfqId, "not_allowed"\)/, 'Chỉ RFQ nhân viên nhập');
assert.match(crmActions, /\(op === "share" \|\| op === "select"\) && !actor\.note/, 'Chia sẻ/chọn thay người mua phải ghi kênh đồng ý');
assert.match(buyer, /export async function removeOpenRfqSlot[\s\S]*if \(!reason\) return \{ ok: false, error: "note_required" \}[\s\S]*slotReleasePatch\(match, "removed"/, 'Gỡ cần lý do, hoàn lượt');
assert.match(buyer, /export async function releaseOpenRfqSlots[\s\S]*saveRfqBoardPost\(rfq\.id, \{ status: "closed" \}\)[\s\S]*"rfq_closed"/);
assert.match(read('app/crm/rfqs/[id]/compose-action.ts'), /releaseOpenRfqSlots\(store, before\)[\s\S]*status: "lost"/, 'Đóng thất bại: trả chỗ trước khi đóng');
assert.match(read('app/crm/rfqs/actions.ts'), /status === "spam"\) await releaseOpenRfqSlots\(store, before\)[\s\S]*updateRfq\(id, \{ status \}\)/);
assert.match(buyer, /released\.push\(saved\);\n  \}\n  const closedRfq = await store\.updateRfq/, 'Chọn báo giá: trả chỗ trước khi đóng RFQ');
const crmPage = read('app/crm/rfqs/[id]/page.tsx');
assert.match(crmPage, /const canMediate = canAct && !openRfq;/);
assert.match(crmPage, /\{canMediate && consentedSendable\.length > 0 && \(/, 'RFQ chung: không mời NCC kiểu điều phối');
assert.match(crmPage, /\{isSourcing && !openRfq && <section id="vexim-conversations"/);
assert.match(crmPage, /const canDecide = !openRfq &&/);
assert.match(read('app/crm/plans/actions.ts'), /max_quote_slots_month: quoteSlots/);
assert.match(read('app/crm/plans/catalog-editor.tsx'), /name="max_quote_slots_month"/);
console.log('check-rfq-open-buyer: ok');

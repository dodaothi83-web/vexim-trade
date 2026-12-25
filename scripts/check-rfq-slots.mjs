// node --experimental-strip-types --no-warnings scripts/check-rfq-slots.mjs
// RFQ chung (kế hoạch 15/12/2026): 8 chỗ báo giá, ai giữ trước được trước, hạn 48 giờ, một chỗ mỗi
// nhà cung cấp, lượt tháng theo gói; liên hệ người mua chỉ tới nhà cung cấp được chia sẻ.
import assert from 'node:assert/strict';
import fs, { readFileSync } from 'node:fs';
import * as slots from '../lib/rfq/slots.ts';
import * as contact from '../lib/rfq/buyer-contact.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const now = new Date('2026-12-20T10:00:00Z');
const hours = (h) => new Date(now.getTime() + h * 3600_000).toISOString();
const claim = (supplier_id, over = {}) => ({ supplier_id, status: 'sent_to_supplier', slot_claimed_at: hours(-1), response_due_at: hours(47), slot_released_at: null, ...over });

// Đếm chỗ
assert.equal(slots.RFQ_QUOTE_SLOTS, 8);
assert.equal(slots.RFQ_SLOT_HOLD_MS, 48 * 3600_000);
assert.equal(slots.holdsSlot(claim('a'), now), true, 'Đang giữ, chưa hết hạn');
assert.equal(slots.holdsSlot(claim('a', { response_due_at: hours(-1) }), now), false, 'Quá hạn không còn chiếm chỗ, kể cả khi chưa quét');
assert.equal(slots.holdsSlot(claim('a', { status: 'quoted', response_due_at: hours(-5) }), now), true, 'Đã báo giá thì giữ chỗ dù quá hạn giữ');
assert.equal(slots.holdsSlot(claim('a', { status: 'quoted', slot_released_at: hours(-1) }), now), false, 'Bị trả chỗ thì thôi');
assert.equal(slots.holdsSlot({ supplier_id: 'v', status: 'sent_to_supplier', response_due_at: hours(10) }, now), false, 'Lượt Vexim mời (không giữ chỗ) không tính');
assert.equal(slots.holdsSlot(claim('a', { status: 'no_response' }), now), false);
// Mở RFQ (17/12/2026): lượt mở không có hạn, giữ mãi tới khi bị trả.
assert.equal(slots.holdsSlot(claim('a', { response_due_at: null }), now), true, 'Mở RFQ không hết hạn');
assert.equal(slots.holdsSlot(claim('a', { response_due_at: null, slot_released_at: hours(-1) }), now), false, 'Bị trả thì thôi');
assert.equal(slots.slotExpired(claim('a', { response_due_at: null }), now), false, 'Cron không trả lượt mở không hạn');
assert.equal(slots.slotReminderDue(claim('a', { response_due_at: null }), now), false, 'Không nhắc hạn báo giá');
const seven = Array.from({ length: 7 }, (_, i) => claim(`s${i}`));
assert.equal(slots.slotsLeft(seven, now), 1);

// Quyết định giữ chỗ
const base = { rfq: { status: 'matching' }, accepting: true, matches: seven, supplierId: 'new', now, usedThisMonth: 0, monthlyLimit: null };
assert.deepEqual(slots.slotClaimDecision(base), { ok: true }, 'Còn 1 chỗ: giữ được');
assert.deepEqual(slots.slotClaimDecision({ ...base, matches: [...seven, claim('s7')] }), { ok: false, error: 'full' }, 'Đủ 8 chỗ');
assert.deepEqual(slots.slotClaimDecision({ ...base, matches: [...seven, claim('s7', { response_due_at: hours(-1) })] }), { ok: true }, 'Chỗ quá hạn mở lại cho người khác');
assert.deepEqual(slots.slotClaimDecision({ ...base, supplierId: 's1' }), { ok: false, error: 'already' }, 'Một chỗ mỗi nhà cung cấp');
assert.deepEqual(slots.slotClaimDecision({ ...base, matches: [claim('x', { status: 'no_response', slot_released_at: hours(-2) })], supplierId: 'x' }),
  { ok: false, error: 'already' }, 'Mất chỗ thì không giữ lại được trên RFQ đó');
assert.deepEqual(slots.slotClaimDecision({ ...base, usedThisMonth: 5, monthlyLimit: 5 }), { ok: false, error: 'quota' }, 'Hết lượt tháng');
assert.deepEqual(slots.slotClaimDecision({ ...base, usedThisMonth: 4, monthlyLimit: 5 }), { ok: true });
assert.deepEqual(slots.slotClaimDecision({ ...base, monthlyLimit: 0 }), { ok: false, error: 'quota' }, 'Hạn mức 0 là không được giữ');
assert.deepEqual(slots.slotClaimDecision({ ...base, accepting: false }), { ok: false, error: 'not_open' });
assert.deepEqual(slots.slotClaimDecision({ ...base, rfq: { status: 'won' } }), { ok: false, error: 'closed' });

// Lượt theo tháng giờ Việt Nam
assert.equal(slots.slotMonthStart(new Date('2026-12-31T17:30:00Z')), '2026-12-31T17:00:00.000Z', '00:30 ngày 1/1 giờ VN là tháng mới');
assert.equal(slots.slotMonthStart(new Date('2026-12-31T16:30:00Z')), '2026-11-30T17:00:00.000Z', '23:30 ngày 31/12 giờ VN vẫn là tháng 12');
const ledger = [
  { supplier_id: 'a', slot_claimed_at: '2026-12-01T00:00:00Z', slot_refunded_at: null },
  { supplier_id: 'a', slot_claimed_at: '2026-12-10T00:00:00Z', slot_refunded_at: '2026-12-11T00:00:00Z' },
  { supplier_id: 'a', slot_claimed_at: '2026-11-25T00:00:00Z', slot_refunded_at: null },
  { supplier_id: 'b', slot_claimed_at: '2026-12-05T00:00:00Z', slot_refunded_at: null },
];
assert.equal(slots.slotClaimsThisMonth(ledger, 'a', now), 1, 'Chỉ tính tháng này, bỏ lượt được hoàn');
assert.equal(slots.slotDueAt(now), hours(48));

// Trả chỗ
assert.equal(slots.slotExpired(claim('a', { response_due_at: hours(-0.1) }), now), true);
assert.equal(slots.slotExpired(claim('a', { status: 'quoted', response_due_at: hours(-1) }), now), false, 'Đã báo giá thì không trả');
assert.deepEqual(slots.slotReleasePatch(claim('a'), 'expired', now), { slot_released_at: now.toISOString(), slot_release_reason: 'expired', status: 'no_response' }, 'Quá hạn: không hoàn lượt');
assert.equal(slots.slotReleasePatch(claim('a', { status: 'quoted' }), 'rejected', now).slot_refunded_at, undefined, 'Người mua từ chối: không hoàn');
assert.equal(slots.slotReleasePatch(claim('a'), 'rfq_closed', now).slot_refunded_at, now.toISOString(), 'Người mua huỷ trước hạn: hoàn');
assert.equal(slots.slotReleasePatch(claim('a', { status: 'quoted' }), 'rfq_closed', now).slot_refunded_at, undefined, 'Đã báo giá thì lượt đã dùng');
assert.equal(slots.slotReminderDue(claim('a', { response_due_at: hours(11) }), now), true);
assert.equal(slots.slotReminderDue(claim('a', { response_due_at: hours(13) }), now), false);

// Liên hệ người mua theo chính sách mở
const buyer = { company: 'Hamburg Foods GmbH', contact_name: 'Anna', email: 'anna@example.com', phone: '+49 40 555 0100', country: 'Germany', website: null, business_type: null };
const open = contact.buyerContactConsentSpec(buyer, '2026-12-20T09:00:00Z', 'rfq_form', true);
assert.equal(open.buyer_contact_policy_version, 'rfq_open_v1');
assert.equal(contact.isOpenPolicyRfq({ specs: open }), true);
assert.equal(contact.sourcingInviteConsent, undefined, 'Không còn quyền mời kiểu Vexim điều phối');
assert.equal(contact.authorizedBuyerContact(open, 'sup-1'), null, 'Chưa chia sẻ: nhà cung cấp không thấy liên hệ');
assert.equal(contact.rfqBuyerContact({ specs: open, preferred_supplier_ids: [] }, 'sup-1'), null);
const shared = contact.addContactShare(open, { supplier_id: 'sup-1', at: '2026-12-21T00:00:00Z', by: 'buyer', actor_email: 'anna@example.com' });
assert.equal(shared.ok, true);
assert.equal(contact.authorizedBuyerContact(shared.specs, 'sup-1')?.email, 'anna@example.com', 'Người mua chia sẻ: đúng nhà cung cấp đó thấy');
assert.equal(contact.authorizedBuyerContact(shared.specs, 'sup-2'), null, 'Nhà cung cấp khác vẫn không thấy');
const again = contact.addContactShare(shared.specs, { supplier_id: 'sup-1', at: '2026-12-22T00:00:00Z', by: 'buyer', actor_email: null });
assert.equal(contact.contactShares(again.specs).length, 1, 'Chia sẻ lại không nhân đôi');
assert.equal(contact.contactShares(again.specs)[0].at, '2026-12-21T00:00:00Z', 'Giữ lần chia sẻ đầu');

// RFQ nhân viên nhập: luôn theo chính sách mở; chỉ chính người mua chia sẻ liên hệ, Vexim không làm thay
const staff = contact.buyerContactConsentSpec(buyer, '2026-12-20T09:00:00Z', 'staff_entry', true);
assert.equal(contact.isOpenPolicyRfq({ specs: staff }), true);
assert.throws(() => contact.buyerContactConsentSpec(buyer, '2026-12-20T09:00:00Z', 'staff_entry', false), 'staff_entry vẫn cấm chính sách chia sẻ thẳng');
assert.equal(contact.addContactShare(staff, { supplier_id: 'sup-1', at: '2026-12-21T00:00:00Z', by: 'staff', actor_email: 'sale@vexim', note: 'Gọi điện' }).ok, false,
  'Nhân viên không chia sẻ thay người mua');
assert.equal(contact.authorizedBuyerContact({ ...staff, buyer_contact_shares: [{ supplier_id: 'sup-1', at: '2026-12-21T00:00:00Z', by: 'staff', note: 'Gọi điện' }] }, 'sup-1'), null,
  'Bản ghi chia sẻ cũ do nhân viên làm thay bị bỏ qua');
const direct = contact.buyerContactConsentSpec(buyer, '2026-12-20T09:00:00Z', 'rfq_form', false);
assert.deepEqual(contact.addContactShare(direct, { supplier_id: 'sup-1', at: 'x', by: 'buyer', actor_email: null }), { ok: false, error: 'not_open' },
  'RFQ trực tiếp không dùng danh sách chia sẻ');

// Migration mở RFQ (17/12/2026): bỏ hạn 48 giờ, lượt cũ có hạn vẫn tính; chỉ thay hàm.
{
  const unlock = read('supabase/migrations/20270111_rfq_open_unlock.sql');
  assert.match(unlock, /response_due_at is null or response_due_at > stamp/, 'Lượt mở không hạn chiếm chỗ');
  assert.match(unlock, /values \(p_rfq_id, p_supplier_id, 'sent_to_supplier', stamp, stamp, null\)/, 'Mở RFQ không đặt hạn');
  assert.match(unlock, /if taken >= 8 then/);
  assert.doesNotMatch(unlock, /\b(drop table|delete from|update public\.)/i, 'Không xoá bảng, không sửa dữ liệu');
  assert.match(unlock, /grant execute on function public\.claim_rfq_quote_slot\(uuid, uuid, integer\) to service_role/);
  assert.match(read('lib/db/local.ts'), /slot_claimed_at: stamp, response_due_at: null,/, 'Bản cục bộ cũng không đặt hạn');
}

// SQL: khoá, 8 chỗ, 48 giờ, lượt tháng giờ VN, chỉ service_role
const sql = read('supabase/migrations/20270107_rfq_quote_slots.sql');
assert.match(sql, /from public\.rfqs where id = p_rfq_id for update/);
assert.match(sql, /from public\.suppliers where id = p_supplier_id for update/, 'Khoá nhà cung cấp cho hạn mức tháng');
assert.match(sql, /if taken >= 8 then/);
assert.match(sql, /stamp \+ interval '48 hours'/);
assert.match(sql, /'Asia\/Ho_Chi_Minh'/);
assert.match(sql, /buyer_contact_policy_version' is distinct from 'rfq_open_v1'/);
assert.match(sql, /post\.status <> 'published' or post\.expires_at is null or post\.expires_at <= stamp/);
assert.match(sql, /grant execute on function public\.claim_rfq_quote_slot\(uuid, uuid, integer\) to service_role/);
assert.match(sql, /revoke all on function public\.claim_rfq_quote_slot\(uuid, uuid, integer\) from public, anon, authenticated/);
assert.doesNotMatch(sql, /\b(update|delete from) public\.(rfqs|suppliers)\b/i, 'Chỉ thêm cột và hàm, không sửa dữ liệu cũ');

// Lớp dữ liệu và cron
const local = read('lib/db/local.ts');
assert.match(local, /async claimRfqQuoteSlot[\s\S]{0,900}slotClaimDecision\(/, 'Bản cục bộ dùng cùng quy tắc');
const supa = read('lib/db/supabase.ts');
assert.match(supa, /rpc\("claim_rfq_quote_slot"/);
assert.match(supa, /\.eq\("status", "sent_to_supplier"\)\.not\("slot_claimed_at", "is", null\)\.is\("slot_released_at", null\)\s*\.lte\("response_due_at", nowIso\)/,
  'Trả chỗ bằng một UPDATE có điều kiện, không đụng báo giá vừa gửi');
assert.match(read('app/api/cron/rfq-sla/route.ts'), /store\.releaseExpiredRfqSlots\(new Date\(\)\.toISOString\(\)\)/);
assert.match(read('lib/supplier-plan-catalog.ts'), /quoteSlotsPerMonth: slots !== null/);
assert.match(read('lib/supplier-plan-catalog.ts'), /from\("supplier_plan_catalog"\)\.select\("\*"\)/, 'Thiếu cột mới không làm rơi cả bảng gói về mặc định');

// Phía nhà cung cấp (PR2)
const boardActions = read('app/supplier/portal/board/actions.ts');
assert.match(boardActions, /export async function claimQuoteSlotAction[\s\S]{0,400}isOpenPolicyRfq\(rfq\)[\s\S]{0,300}store\.claimRfqQuoteSlot\(rfq\.id, supplier\.id, monthlyQuoteSlotLimit\(supplier, catalog\)\)/,
  'Giữ chỗ qua hàm SQL với hạn mức tháng theo gói');
assert.doesNotMatch(boardActions, /sendBoardInterestAction|askBoardQuestionAction/, 'Không còn bước quan tâm hay hỏi Vexim');
assert.match(boardActions, /async function openPostFor[\s\S]{0,500}boardAccess\(access\.supplier\)[\s\S]{0,400}boardPostOpen\(post, rfq\.status\)/,
  'Giữ chỗ chỉ khi được xem bảng, gian hàng không tạm ngưng và bài đang mở');
const quoteLib = read('lib/supplier-portal/quote.ts');
assert.match(quoteLib, /isOpenPolicyRfq\(rfq\) && !openSlotActive\(rfq, match\)\) throw new Error\(match\.slot_claimed_at \? "expired" : "notFound"\)/,
  'Không nhận báo giá khi chỗ đã hết hạn hoặc bị trả');
assert.ok(!fs.existsSync('lib/rfq/mediated.ts'), 'Không còn bàn trao đổi qua Vexim');
const offer = read('app/supplier/portal/rfqs/[matchId]/page.tsx');
assert.doesNotMatch(offer, /Mediated|deskReadable/, 'Trang báo giá không có bàn Vexim');
assert.match(offer, /openedContact = slot && isOpenPolicyRfq\(rfq\) && openSlotActive\(rfq, match\)/, 'RFQ chung: liên hệ chỉ hiện khi đã mở RFQ');
assert.match(offer, /<BuyerContactCopy contact=\{openedContact\}/, 'Liên hệ có nút sao chép');
assert.doesNotMatch(offer, /SupplierQuoteForm|yourQuoteTitle/, 'Không còn form báo giá');
// Mở RFQ trên bảng: liên hệ có nút sao chép, không lời giải thích; chat khoá tới khi mở; đủ 8 thì ẩn bài.
const boardPage = read('app/supplier/portal/board/page.tsx');
assert.match(boardPage, /listOpenBoardPosts\(store, Date\.now\(\), \{ includeFull: true, includeDemo: !!supplier\.is_demo \}\)/);
assert.match(boardPage, /posts\.filter\(\(post\) => post\.slots\.left > 0 \|\| slotByRfq\.has\(post\.rfq_id\)\)/, 'Đủ 8 lượt mở thì bài ẩn với nhà cung cấp chưa mở');
assert.match(boardPage, /opened \? <BuyerContactCopy contact=\{contact\}[\s\S]{0,120}: <MaskedBuyerLine/, 'Chưa mở thì liên hệ vẫn che');
assert.match(boardPage, /if \(!opened\) return <button type="button" disabled[\s\S]{0,300}<Lock/, 'Nút chat khoá trước khi mở RFQ');
assert.match(boardPage, /<form action=\{boardChatAction\}>/);
assert.match(boardActions, /export async function boardChatAction[\s\S]{0,600}!openSlotActive\(rfq, mine\)\) redirect[\s\S]{0,200}openRfqBuyerChat\(access\.store, access\.supplier\.id, rfq, post\.title\)/,
  'Chat chỉ mở khi nhà cung cấp đang giữ lượt mở RFQ');
const contactCopy = read('components/buyer-contact-copy.tsx');
assert.match(contactCopy, /<span className="sr-only">\{label\}<\/span>/, 'Nhãn chỉ cho trình đọc màn hình');
assert.doesNotMatch(contactCopy, /<p\b/, 'Không có đoạn giải thích cạnh liên hệ');
assert.match(contactCopy, /break-all[^"]*">\{value\}<\/dd>/, 'Email và số điện thoại hiện đủ, không bị cắt');
assert.match(offer, /<BuyerContactCopy contact=\{openedContact\}[^>]*stacked \/>/, 'Cột bên phải xếp mỗi liên hệ một hàng');
const copyButton = read('components/copy-button.tsx');
assert.match(copyButton, /aria-label=\{done \? doneLabel : label\}/, 'Nút sao chép chỉ là biểu tượng, nhãn cho trình đọc màn hình');
assert.doesNotMatch(copyButton, /\{done \? doneLabel : label\}\s*<\/button>/, 'Không hiện chữ Sao chép');
const chatService = read('lib/chat/service.ts');
assert.match(chatService, /sender === "supplier" && conversation\.rfq_id\) await markRfqMatchReplied/, 'Nhà cung cấp nhắn người mua thì RFQ rời mục Cần phản hồi');
assert.match(chatService, /if \(!match \|\| match\.supplier_replied_at\) return;\s*await store\.updateRfqMatch\(match\.id, \{ supplier_replied_at:/);
const rfqList = read('app/supplier/portal/rfqs/page.tsx');
assert.match(rfqList, /pending && item\.dueAt && <span/, 'Không có hạn thì không hiện ô hạn phản hồi');
assert.match(read('app/supplier/portal/rfqs/request-details.tsx'), /!item\.buyerContact && !contactOpen && <p/, 'Đã mở RFQ thì không nói liên hệ bị ẩn');
const openChat = read('lib/rfq/open-chat.ts');
assert.match(openChat, /rfqRequestChatBody\(/, 'Tin đầu của cuộc chat mang nội dung yêu cầu của người mua');
const feedSrc = read('lib/rfq/board-feed.ts');
assert.match(feedSrc, /isOpenPolicyRfq\(rfq\) && (?:!awaitingBuyerConfirm\(rfq\) && )?boardPostOpen\(post, rfq\.status, now\)[\s\S]{0,900}slotsLeft\(await store\.listRfqMatches\(post\.rfq_id\), at\)/, 'Bảng chỉ có RFQ chung, kèm số suất còn trống');
assert.doesNotMatch(feedSrc, /supplier_id/, 'Bảng công khai chỉ có số chỗ, không có ai đang giữ chỗ');
const reminders = read('lib/rfq/slot-reminders.ts');
assert.match(reminders, /slotReminderDue\(match, now\)/);
assert.match(reminders, /stage: slotReminderStage\(match\.id\)/, 'Mỗi lượt giữ chỗ nhắc một lần');
assert.match(reminders, /account\?\.is_active \|\| account\.role !== "supplier"/);
assert.match(read('app/api/cron/rfq-sla/route.ts'), /slotReminders = await runSlotReminders\(store\)/);
assert.match(read('lib/db/supabase.ts'), /listHeldRfqSlotsDueBefore[\s\S]{0,200}\.eq\("status", "sent_to_supplier"\)\.not\("slot_claimed_at", "is", null\)\.is\("slot_released_at", null\)/);
assert.match(read('lib/db/supabase.ts'), /buyer_contact_shares:specs->buyer_contact_shares/, 'Lời mời đọc danh sách chia sẻ để quyết định hiện liên hệ');
for (const file of ['lib/i18n/portal/board.ts', 'lib/i18n/portal/rfqs.ts', 'lib/rfq/portal-copy.ts', 'lib/rfq/slot-reminders.ts']) {
  assert.doesNotMatch(read(file).match(/slot[\s\S]*/)?.[0] ?? '', /[—–]/, `${file}: không dùng gạch dài`);
}

console.log('✅ RFQ chung: tối đa 8 lượt mở, một lượt mỗi nhà cung cấp, lượt tháng theo gói; mở RFQ hiện liên hệ có nút sao chép, chat khoá tới khi mở, đủ 8 thì ẩn bài.');

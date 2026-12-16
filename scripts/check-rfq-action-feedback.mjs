// RFQ detail: Vexim chỉ duyệt đăng RFQ chung, ghi chú nội bộ và đính kèm tệp. Không soạn thư giao dịch,
// không nhập giá thay nhà cung cấp, không trao đổi thay hai bên. Lỗi lưu giữ nguyên chữ đã gõ.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const page = read('app/crm/rfqs/[id]/page.tsx');
assert.match(page, /const canManage = hasPermission\(session\.role, "rfq\.manage"\) && open;/);
assert.doesNotMatch(page, /RfqMediatedThread|<ComposeEmailDialog|composeMatchEmailAction|updateMatchQuoteAction|addMatchAction|updateRfqStatusFormAction/,
  'Staff must not mediate, compose RFQ email, add suppliers, set status or type/edit supplier quotes');
for (const action of ['addRfqNoteAction', 'uploadRfqAttachmentAction']) {
  assert.match(page, new RegExp(`<ActionForm action=\\{${action}\\}`), `${action} reports pending/saved/error states`);
}
for (const gone of ['components/rfq-mediated-thread.tsx', 'app/crm/rfqs/[id]/compose-action.ts', 'app/crm/rfqs/[id]/actions.ts']) {
  assert.ok(!existsSync(new URL(`../${gone}`, import.meta.url)), `${gone}: đã bỏ`);
}
const form = read('components/action-form.tsx');
assert.doesNotMatch(form, /<form[^>]*\saction=\{/, 'Keep inputs on validation/save errors');
assert.match(form, /onSubmit=/);
assert.match(form, /event\.preventDefault\(\)/);
assert.match(form, /Đang lưu…/);
assert.match(form, /NEXT_REDIRECT;/);
assert.match(form, /router\.replace\(target\)/);
const chat = read('components/rfq-chat-start.tsx');
assert.match(chat, /useActionState\(action, INITIAL\)/);
assert.match(chat, /defaultValue=\{state\.body\}/, 'Keep a failed first message to the buyer');
assert.match(chat, /disabled=\{pending\}/);
assert.match(chat, /role="alert"/);
assert.match(read('components/rfq-read-tracker.tsx'), /IntersectionObserver[\s\S]*observer\.observe\(element\)/, 'Viewport-only read marker lives on the latest content');
console.log('✅ RFQ feedback: CRM chỉ duyệt đăng, ghi chú và tệp; trạng thái lưu/lỗi an toàn; không nhập giá hay gửi thư thay hai bên.');

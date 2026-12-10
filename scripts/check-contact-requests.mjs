// node --experimental-strip-types --no-warnings scripts/check-contact-requests.mjs
// "Nhờ Vexim liên hệ" (CRM > Việc cần làm): khi nào còn cần gọi, hạn 3 ngày làm việc, nút "Đã liên hệ".
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanContactNote, contactRequestNeedsCall, workdaysSince } from '../lib/crm/contact-requests.ts';

const req = (o = {}) => ({ supplier_id: 's1', target_level: 3, status: 'requested', requested_at: '2026-12-01T02:00:00Z', contacted_at: null, contacted_by: null, ...o });
const ctx = (o = {}) => ({ verifications: [], submissions: [], supplierType: 'manufacturer', ...o });

// 1. Còn cần gọi / đã rời danh sách
assert.equal(contactRequestNeedsCall(req(), ctx()), true);
assert.equal(contactRequestNeedsCall(req({ status: 'contacted' }), ctx()), false, 'Đã bấm Đã liên hệ');
assert.equal(contactRequestNeedsCall(req(), ctx({ verifications: [{ supplier_id: 's1', target_level: 3, status: 'approved' }] })), false, 'Đã duyệt');
assert.equal(contactRequestNeedsCall(req(), ctx({ submissions: [{ supplier_id: 's1', target_level: 3, status: 'pending_review' }] })), false, 'NCC tự gửi chứng từ');
assert.equal(contactRequestNeedsCall(req({ target_level: 2 }), ctx({ verifications: [{ supplier_id: 's1', target_level: 2, status: 'scheduled' }] })), false, 'Đã chốt lịch gọi nhà máy');
assert.equal(contactRequestNeedsCall(req(), ctx({ submissions: [{ supplier_id: 's1', target_level: 3, status: 'returned' }] })), true, 'Hồ sơ bị trả về: vẫn cần gọi');
assert.equal(contactRequestNeedsCall(req(), ctx({ submissions: [{ supplier_id: 's1', target_level: 2, status: 'pending_review' }] })), true, 'Khác loại xác thực');
assert.equal(contactRequestNeedsCall(req(), ctx({ submissions: [{ supplier_id: 's2', target_level: 3, status: 'pending_review' }] })), true, 'Khác nhà cung cấp');

// 2. Ngày làm việc (giờ Việt Nam, không tính ngày gửi và hôm nay)
const at = (s) => Date.parse(s);
// Gửi thứ Hai 07/12 10:00 VN. Thứ Năm 10/12: đã qua Ba, Tư = 2.
assert.equal(workdaysSince('2026-12-07T03:00:00Z', at('2026-12-10T03:00:00Z')), 2);
assert.equal(workdaysSince('2026-12-07T03:00:00Z', at('2026-12-11T03:00:00Z')), 3, 'Thứ Sáu: quá hạn');
// Gửi thứ Sáu 11/12: thứ Hai 14/12 chưa có ngày trọn vẹn (Thứ Bảy, Chủ nhật không tính).
assert.equal(workdaysSince('2026-12-11T03:00:00Z', at('2026-12-14T03:00:00Z')), 0);
assert.equal(workdaysSince('2026-12-11T03:00:00Z', at('2026-12-17T03:00:00Z')), 3);
// 23:30 VN thứ Hai vẫn là thứ Hai (UTC đã sang 16:30)
assert.equal(workdaysSince('2026-12-07T16:30:00Z', at('2026-12-09T01:00:00Z')), 1);
assert.equal(workdaysSince('bad'), null);
assert.equal(workdaysSince('2030-01-01T00:00:00Z', at('2026-12-10T00:00:00Z')), null);

// 3. Ghi chú
assert.equal(cleanContactNote('  hẹn   gửi\nchứng từ  '), 'hẹn gửi chứng từ');
assert.equal(cleanContactNote('   '), null);
assert.equal(cleanContactNote(null), null);
assert.equal(cleanContactNote('x'.repeat(900)).length, 500);

// 4. Nối dây: trang dùng quy tắc chung, nút có ở dòng việc và trang NCC, action giữ quyền và phạm vi
const page = readFileSync('app/crm/tasks/page.tsx', 'utf8');
assert.match(page, /contactRequestNeedsCall\(r/);
assert.match(page, /verifications\.inspect/);
const list = readFileSync('app/crm/tasks/task-list.tsx', 'utf8');
assert.match(list, /task\.type === "contact"[\s\S]*workdaysSince/);
assert.match(list, /<ContactDoneButton/);
const actions = readFileSync('app/crm/tasks/actions.ts', 'utf8');
const mark = actions.slice(actions.indexOf('export async function markContactRequestDoneAction'));
assert.match(mark, /hasPermission\(session\.role, "verifications\.inspect"\)/);
assert.match(mark, /supplierGate\(supplierId\)/);
assert.match(mark, /addAuditLog/);
assert.doesNotMatch(mark, /approveVerification|updateVerification|updateSupplier/, 'Đã liên hệ không được duyệt hay đổi xác thực');
assert.match(readFileSync('app/crm/suppliers/[slug]/verification-panel.tsx', 'utf8'), /<ContactDoneButton/);
assert.match(readFileSync('supabase/schema.sql', 'utf8'), /contact_note text check/);

console.log('check-contact-requests: ok');

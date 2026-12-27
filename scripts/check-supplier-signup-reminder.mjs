// node scripts/check-supplier-signup-reminder.mjs
// Nhắc nộp hồ sơ doanh nghiệp (02/12/2026): tài khoản nhà cung cấp đã đăng ký mà chưa nộp hồ sơ nhận
// thư sau 1 ngày và 4 ngày, tối đa 2 thư, không gửi trùng; menu CRM tách việc của Vexim khỏi việc
// đang chờ phía nhà cung cấp.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-02T02:00:00Z');
const ago = (d) => new Date(NOW - d * DAY).toISOString();
const escapeHtml = (v) => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function load(file, mocks) {
  const out = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(out, { module, exports: module.exports, console: { ...console, error() {} }, Date, Promise, Map, Set, Math, Number, JSON, String,
    require: (id) => { assert.ok(id in mocks, `Unexpected ${id} in ${file}`); return mocks[id]; } });
  return module.exports;
}
const mod = load('../lib/supplier-portal/signup-mail.ts', {
  'server-only': {},
  '@/lib/config': { SERVICE_FROM_ADDRESS: 'Vexim Trade <hello@veximtrade.com>' },
  '@/lib/db': { getStore: () => { throw new Error('inject store'); } },
  '@/lib/email/send': { transport: async () => { throw new Error('inject send'); } },
  '@/lib/email/templates': { escapeHtml, wrapPlainEmail: ({ title, body }) => `<h1>${escapeHtml(title)}</h1>${body}` },
  './notify': { notificationOrigin: () => 'https://www.veximtrade.com' },
  './reminders': { SUPPLIER_REMINDER_KIND: 'supplier_reminder' },
});

/* ---------- 1. Quy tắc thời điểm ---------- */
const due = (created, sent = []) => mod.signupReminderDue({ createdAt: created, sentAt: sent, nowMs: NOW });
assert.equal(due(new Date(NOW - 20 * 3_600_000).toISOString()), null, 'Chưa đủ 1 ngày');
assert.equal(due(ago(1)), 0);
assert.equal(due(ago(3), [ago(2)]), null, 'Chưa đủ 4 ngày');
assert.equal(due(ago(4), [ago(3)]), 1);
assert.equal(due(ago(5), [ago(1)]), null, 'Thư 2 cách thư 1 ít nhất 2 ngày');
assert.equal(due(ago(10), [ago(9), ago(6)]), null, 'Tối đa 2 thư');
assert.equal(due(ago(45)), null, 'Tài khoản quá cũ không nhận thư dồn');
assert.equal(due(null), null);

/* ---------- 2. Nội dung ---------- */
const origin = 'https://www.veximtrade.com';
const a = mod.buildSignupReminderEmail({ name: '', step: 0, origin });
assert.equal(a.subject, 'Còn một bước để mở cổng nhà cung cấp trên Vexim Trade');
assert.match(a.text, /^Chào bạn,/);
assert.match(a.text, /mã số thuế/);
assert.match(a.text, /https:\/\/www\.veximtrade\.com\/supplier\/portal$/m);
assert.match(a.text, /Vexim Trade$/);
const b = mod.buildSignupReminderEmail({ name: 'Lan', step: 1, origin });
assert.match(b.text, /^Chào Lan,/);
assert.match(b.text, /thư nhắc cuối/);
for (const mail of [a, b]) {
  assert.doesNotMatch(mail.text + mail.html, /[—–→·•…“”‘’]|chúng tôi|Kính gửi|Trân trọng|quý khách|Anh\/Chị/i, 'Văn phong tự nhiên');
}

/* ---------- 3. Gửi: đúng người, không trùng, ghi nhật ký ---------- */
const users = [
  { id: 'u-new', role: 'supplier', is_active: true, supplier_id: null, email: 'A@Nafoods.example', name: '', created_at: ago(1) },
  { id: 'u-second', role: 'supplier', is_active: true, supplier_id: null, email: 'b@x.example', name: 'Bình', created_at: ago(4) },
  { id: 'u-done', role: 'supplier', is_active: true, supplier_id: 'sup-1', email: 'c@x.example', name: '', created_at: ago(2) },
  { id: 'u-off', role: 'supplier', is_active: false, supplier_id: null, email: 'd@x.example', name: '', created_at: ago(2) },
  { id: 'u-staff', role: 'admin', is_active: true, supplier_id: null, email: 'e@x.example', name: '', created_at: ago(2) },
];
const logged = [];
const messages = [{ thread_id: 'supplier-signup-u-second', status: 'sent', sent_at: ago(3), created_at: ago(3), supplier_id: null }];
const store = {
  listUsers: async () => users,
  listMessagesOfKind: async (kind) => { assert.equal(kind, 'supplier_reminder'); return [...messages, ...logged]; },
  addMessage: async (m) => { logged.push({ ...m, created_at: m.sent_at }); return m; },
};
const sent = [];
const send = async (m) => { sent.push(m); return { ok: true, status: 'sent', provider: 'resend', error: null }; };
const r1 = await mod.sendSignupReminders({ store, send, now: new Date(NOW), origin });
assert.equal(r1.sent, 2);
assert.deepEqual(sent.map((m) => m.to[0]).sort(), ['a@nafoods.example', 'b@x.example']);
assert.ok(logged.every((m) => m.supplier_id === null && m.kind === 'supplier_reminder' && m.thread_id.startsWith('supplier-signup-')));
assert.match(sent.find((m) => m.to[0] === 'b@x.example').subject, /vẫn chưa có hồ sơ/, 'Người đã nhận thư 1 nhận thư 2');
const r2 = await mod.sendSignupReminders({ store, send, now: new Date(NOW), origin });
assert.equal(r2.sent, 0, 'Chạy lại không gửi trùng');

/* ---------- 4. Nối vào cron và menu ---------- */
for (const route of ['../app/api/cron/rfq-sla/route.ts', '../app/api/cron/supplier-reminders/route.ts'])
  assert.match(read(route), /sendSignupReminders\(/, `${route} gọi thư nhắc nộp hồ sơ`);
assert.match(read('../lib/db/types.ts'), /countSupplierLoginsWithoutProfile\(\): Promise<number>/);
for (const file of ['../lib/db/local.ts', '../lib/db/supabase.ts']) {
  const s = read(file);
  assert.match(s, /async countSupplierLoginsWithoutProfile\(/);
  const pending = s.slice(s.indexOf('async countSupplierAccountsPending('), s.indexOf('async countSupplierLoginsWithoutProfile('));
  assert.doesNotMatch(pending, /app_users|\.users\./, `${file}: số chờ duyệt không còn cộng tài khoản chưa nộp hồ sơ`);
}
const layout = read('../app/crm/layout.tsx');
// Menu Nhà cung cấp chỉ đếm hồ sơ chờ Vexim duyệt (27/12/2026); tài khoản chưa nộp chỉ báo ở chuông, dẫn tới trang Tài khoản.
assert.match(layout, /href: "\/crm\/settings\/users"[^\n]*count: waitingSupplierSignups/);
assert.match(layout, /pendingSuppliers=\{pendingSuppliers\}/);
assert.doesNotMatch(read('../components/sidebar.tsx'), /waitingSupplierSignups/);
assert.match(read('../lib/crm/staff-digest.ts'), /countSupplierLoginsWithoutProfile\(\)/);

console.log('✅ Supplier signup reminder: day 1 and 4, max 2, no duplicates; CRM badge split.');

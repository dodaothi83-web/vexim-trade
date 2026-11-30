// node scripts/check-sender-staff-only.mjs
// Địa chỉ gửi @veximtrade.com chỉ dành cho nhân viên (30/11/2026): tài khoản nhà cung cấp không được cấp,
// không chiếm tên của nhân viên, không làm đổi địa chỉ nhân viên, thư đến không gắn cho nhà cung cấp.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const out = ts.transpileModule(read('../lib/email/sender.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const module = { exports: {} };
vm.runInNewContext(out, { module, exports: module.exports, console, Map, Set, Math, JSON, String, Number, Promise,
  require: (id) => { assert.equal(id, '@/lib/config'); return { COMPANY: { name: 'Vexim Trade' }, MAIL_DOMAIN: 'veximtrade.com', ROLE_ADDRESS: 'sales@veximtrade.com' }; } });
const s = module.exports;

const staffA = { id: 'a', email: 'hoc@x.com', name: 'Luong Van Hoc', role: 'admin', created_at: '2026-10-07' };
const supplierHoa = { id: 's1', email: 'hoa@farm.vn', name: 'Hoa', role: 'supplier', created_at: '2026-11-01' };
const supplierDung = { id: 's2', email: 'd@farm.vn', name: 'Dung', role: 'supplier', created_at: '2026-11-02', sender_email: 'dung@veximtrade.com' };
const staffHoa = { id: 'b', email: 'hoa@vexim.vn', name: 'Hoa', role: 'sale', created_at: '2026-12-01' };
const staffDung = { id: 'c', email: 'dung@vexim.vn', name: 'Dung', role: 'editor', created_at: '2026-12-02' };
const users = [staffA, supplierHoa, supplierDung, staffHoa, staffDung];

const map = s.assignSenderEmails(users);
assert.equal(map.has('s1'), false, 'Nhà cung cấp không được cấp địa chỉ');
assert.equal(map.has('s2'), false, 'Kể cả có địa chỉ lưu sẵn từ trước');
assert.equal(map.get('b'), 'hoa@veximtrade.com', 'Nhân viên tuyển sau vẫn nhận đúng tên, không thành hoa2@');
assert.equal(map.get('c'), 'dung@veximtrade.com');
assert.equal(s.senderAddressFor(supplierHoa, users), null);
assert.equal(s.senderAddressFor(supplierDung, users), null);
assert.equal(s.senderAddressFor(staffHoa, users), 'hoa@veximtrade.com');
const before = s.senderAddressFor(staffDung, users);
assert.equal(s.senderAddressFor(staffDung, users.filter((u) => u.id !== 's2')), before, 'Xoá tài khoản nhà cung cấp không làm đổi địa chỉ nhân viên');
assert.equal(s.findUserByAddress(users, 'hoa@veximtrade.com')?.id, 'b', 'Thư đến gắn cho nhân viên');
assert.equal(s.findUserByAddress([staffA, supplierHoa], 'hoa@veximtrade.com'), null, 'Không bao giờ gắn cho nhà cung cấp');
assert.equal(s.hasPersonalSender({ role: 'supplier' }), false);
for (const role of ['admin', 'sale', 'reviewer', 'editor', 'viewer']) assert.equal(s.hasPersonalSender({ role }), true, role);

const ui = read('../components/user-manager.tsx');
assert.match(ui, /user\.role === "supplier"\s*\? <p[^>]*>Thư gửi từ địa chỉ hệ thống<\/p>/, 'CRM ghi rõ nhà cung cấp dùng địa chỉ hệ thống');

console.log('✅ Sender addresses: staff only; supplier accounts never get or block an @veximtrade.com address, inbound never routes to them.');

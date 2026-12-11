// node --experimental-strip-types --no-warnings scripts/check-mail-sender-trust.mjs
// Hộp thư CRM: phân loại người gửi (đã biết / chưa xác định / rác), chỉ báo ngay thư của liên hệ đã biết,
// nút "Đánh dấu rác" chỉ quản trị viên, chặn theo tên miền nhưng không chặn cả Gmail.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blockKeyFor, mailDomain, senderBlocked, threadTrust, trustByThread } from '../lib/mail/sender-trust.ts';

// 1. Khoá chặn
assert.equal(mailDomain('Kenny <kenny@GetIndexaro.com>'), 'getindexaro.com');
assert.equal(blockKeyFor('Kenny <kenny@GetIndexaro.com>'), 'getindexaro.com');
assert.equal(blockKeyFor('Someone <Buyer.Real@gmail.com>'), 'buyer.real@gmail.com', 'Gmail: chỉ chặn đúng địa chỉ');
assert.equal(blockKeyFor('no-at-sign'), null);
assert.equal(blockKeyFor(''), null);
const blocked = new Set(['getindexaro.com', 'spam@gmail.com', 'gmail.com']);
assert.equal(senderBlocked('kenny@getindexaro.com', blocked), true);
assert.equal(senderBlocked('other@gmail.com', blocked), false, 'Lỡ có "gmail.com" trong danh sách cũng không chặn cả Gmail');
assert.equal(senderBlocked('SPAM@gmail.com', blocked), true);
assert.equal(senderBlocked('a@sub.getindexaro.com', blocked), false, 'Tên miền phụ khác tên miền');
assert.equal(senderBlocked('a@x.com', new Set()), false);

// 2. Phân loại mạch thư
const inbound = (o = {}) => ({ kind: 'inbound', buyer_id: null, prospect_id: null, supplier_id: null, created_by: 'kenny@getindexaro.com', ...o });
assert.equal(threadTrust([inbound()], new Set()), 'unknown');
assert.equal(threadTrust([inbound()], blocked), 'blocked');
assert.equal(threadTrust([inbound({ buyer_id: 'b1' })], blocked), 'known', 'Người mua có trong hệ thống: luôn đã biết');
assert.equal(threadTrust([inbound({ prospect_id: 'p1' })], new Set()), 'known');
assert.equal(threadTrust([inbound({ supplier_id: 's1' })], new Set()), 'known');
assert.equal(threadTrust([{ ...inbound(), kind: 'manual', created_by: 'Dung' }, inbound()], blocked), 'known', 'Vexim đã gửi thư trong mạch: đã biết');
const map = trustByThread([
  { id: '1', thread_id: 't1', ...inbound() },
  { id: '2', thread_id: 't2', ...inbound({ buyer_id: 'b' }) },
  { id: '3', thread_id: null, ...inbound({ created_by: 'x@spam.cn' }) },
], new Set(['spam.cn']));
assert.deepEqual([...map], [['t1', 'unknown'], ['t2', 'known'], ['msg:3', 'blocked']]);

// 3. Thư đến: chỉ báo ngay liên hệ đã biết
const inboundSrc = readFileSync('lib/mail/inbound.ts', 'utf8');
assert.match(inboundSrc, /const known = Boolean\(buyer \|\| prospect \|\| supplier \|\| wroteBefore\)/);
assert.match(inboundSrc, /if \(!known\) return \{ saved: true, messageId: saved\.id, threadId: tid, notified: 0, trust \}/);
assert.ok(inboundSrc.indexOf('if (!known) return') < inboundSrc.indexOf('const recipients = await notifyRecipients('), 'Chặn thông báo trước khi tìm người nhận');
assert.ok(inboundSrc.indexOf('.addMessage(') < inboundSrc.indexOf('if (!known) return'), 'Thư lạ vẫn được lưu');

// 4. Badge menu chỉ đếm liên hệ đã biết; báo cáo hằng ngày đếm thư lạ
assert.match(readFileSync('app/crm/layout.tsx', 'utf8'), /mailbox\.unreadKnown/);
assert.match(readFileSync('lib/mail/mailbox-access.ts', 'utf8'), /threadTrust\.get\(threadKeyOf\(m\)\) === "known"/);
assert.match(readFileSync('lib/crm/staff-digest.ts', 'utf8'), /Thư từ người gửi lạ trong 24 giờ qua/);

// 5. Giao diện: không còn nhãn "Buyer" cho người lạ; ba mục lọc; nút rác chỉ quản trị viên
const ui = readFileSync('components/mail-threads.tsx', 'utf8');
assert.doesNotMatch(ui, /\? "Buyer" :/);
assert.match(ui, /"Chưa xác định"/);
assert.match(ui, /canBlock && current\.trust !== "known"/);
assert.match(readFileSync('app/crm/mail/page.tsx', 'utf8'), /canBlock = canSend && session\.role === "admin"/);
const actions = readFileSync('app/crm/mail/actions.ts', 'utf8');
assert.match(actions, /session\.role !== "admin"/);
assert.match(actions, /Tên miền này có liên hệ trong hệ thống nên không chặn được/);
assert.match(actions, /veximtrade\.com/);
assert.doesNotMatch(actions, /deleteMessage|removeMessage|\.delete\(/, 'Đánh dấu rác không xoá thư');
assert.match(readFileSync('supabase/schema.sql', 'utf8'), /create table if not exists public\.mail_blocked_senders/);

console.log('✅ Hộp thư: người gửi lạ tách riêng, không báo ngay, chặn rác theo tên miền (không chặn cả Gmail), chỉ quản trị viên.');

// node --experimental-strip-types --no-warnings scripts/check-rfq-instant-alert.mjs
// Thông báo RFQ chung ngay khi duyệt đăng: tắt mặc định, hạn mức theo ngày giờ Việt Nam, đúng ngành,
// không gửi lại, không gửi cho nhà cung cấp đã mở RFQ, digest không gửi trùng, nhật ký thư nội bộ.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as core from '../lib/rfq/instant-alert-core.ts';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/* ---------- 1. Cấu hình ---------- */
assert.deepEqual(core.INSTANT_ALERT_DEFAULTS, { enabled: false }, 'Mặc định phải tắt');
assert.deepEqual(core.parseInstantAlertForm('on'), { enabled: true });
assert.deepEqual(core.parseInstantAlertForm(null), { enabled: false }, 'Không tick là tắt');

/* ---------- 2. Ngày theo giờ Việt Nam ---------- */
// 00:30 ngày 19/12 giờ Việt Nam = 17:30 UTC ngày 18/12 → đầu ngày là 17:00 UTC ngày 18/12.
assert.equal(core.vietnamDayStartIso(new Date('2026-12-18T17:30:00Z')), '2026-12-18T17:00:00.000Z');
// 16:59 UTC ngày 18/12 vẫn là 23:59 ngày 18/12 giờ Việt Nam.
assert.equal(core.vietnamDayStartIso(new Date('2026-12-18T16:59:00Z')), '2026-12-17T17:00:00.000Z');

/* ---------- 3. Quyết định gửi (theo hạn mức của gói) ---------- */
const ok = { maxPerDay: 3, hasBoardAccess: true, hasEmail: true, followedCategories: ['cashew-kernels'], alreadyClaimed: false, alreadyAlerted: false, sentToday: 0, optedOut: false };
assert.deepEqual(core.instantAlertDecision(ok, 'cashew-kernels'), { send: true });
assert.deepEqual(core.instantAlertDecision({ ...ok, maxPerDay: 0 }, 'cashew-kernels'), { send: false, reason: 'plan_off' }, 'Basic (0) không nhận email ngay');
assert.deepEqual(core.instantAlertDecision({ ...ok, hasBoardAccess: false }, 'cashew-kernels'), { send: false, reason: 'no_access' });
assert.deepEqual(core.instantAlertDecision({ ...ok, hasEmail: false }, 'cashew-kernels'), { send: false, reason: 'no_email' });
assert.deepEqual(core.instantAlertDecision(ok, 'coffee'), { send: false, reason: 'not_following' }, 'Khác ngành thì không gửi');
assert.deepEqual(core.instantAlertDecision({ ...ok, alreadyClaimed: true }, 'cashew-kernels'), { send: false, reason: 'already_claimed' });
assert.deepEqual(core.instantAlertDecision({ ...ok, alreadyAlerted: true }, 'cashew-kernels'), { send: false, reason: 'already_alerted' });
assert.deepEqual(core.instantAlertDecision({ ...ok, sentToday: 2 }, 'cashew-kernels'), { send: true }, 'Còn hạn mức');
assert.deepEqual(core.instantAlertDecision({ ...ok, sentToday: 3 }, 'cashew-kernels'), { send: false, reason: 'daily_cap' }, 'Đủ hạn mức gói thì dừng');
assert.deepEqual(core.instantAlertDecision({ ...ok, maxPerDay: 10, sentToday: 9 }, 'cashew-kernels'), { send: true }, 'Pro có hạn mức cao hơn');
// Nhà cung cấp tự tắt trong cổng: không gửi, kể cả khi gói được nhận và còn hạn mức.
assert.deepEqual(core.instantAlertDecision({ ...ok, optedOut: true }, 'cashew-kernels'), { send: false, reason: 'supplier_off' }, 'Nhà cung cấp tự tắt thì không gửi');
assert.deepEqual(core.instantAlertDecision({ ...ok, optedOut: true, maxPerDay: 0 }, 'cashew-kernels'), { send: false, reason: 'plan_off' }, 'Gói 0 vẫn ưu tiên lý do gói');

/* ---------- 3b. Quyền theo gói (lib/supplier-plans.ts) ---------- */
const plans = await import('../lib/supplier-plans.ts');
const now = new Date('2026-12-18T05:00:00Z');
assert.equal(plans.instantAlertsPerDayFor({ plan: 'basic' }, plans.DEFAULT_PLAN_CATALOG, now), 0, 'Basic không nhận email ngay');
assert.equal(plans.instantAlertsPerDayFor({ plan: 'premium' }, plans.DEFAULT_PLAN_CATALOG, now), 3);
assert.equal(plans.instantAlertsPerDayFor({ plan: 'pro' }, plans.DEFAULT_PLAN_CATALOG, now), 10);
assert.equal(plans.instantAlertsPerDayFor({ plan: 'premium', plan_expires_at: '2026-11-01T00:00:00Z' }, plans.DEFAULT_PLAN_CATALOG, now), 0, 'Gói hết hạn về Basic');
assert.equal(plans.instantAlertsPerDayFor({ plan: 'pro' }, { ...plans.DEFAULT_PLAN_CATALOG, pro: { ...plans.DEFAULT_PLAN_CATALOG.pro, instantAlertsPerDay: 0 } }, now), 0, 'CRM tắt quyền của gói thì không nhận');
assert.equal(plans.instantAlertsPerDayFor({ plan: 'basic' }, { ...plans.DEFAULT_PLAN_CATALOG, basic: { ...plans.DEFAULT_PLAN_CATALOG.basic, instantAlertsPerDay: 2 } }, now), 2, 'Gói có thể được mở qua CRM');

/* ---------- 4. Tích hợp (khẳng định trên mã nguồn) ---------- */
const actions = read('app/crm/rfqs/[id]/board-actions.ts');
assert.match(actions, /if \(publish\) await afterResponse\("instant board alert", \(\) => sendInstantBoardAlerts\(store, rfqId\)\);/,
  'Chỉ gửi khi duyệt đăng, sau khi trả kết quả');
const publishIdx = actions.indexOf('board_post_published');
assert.ok(actions.indexOf('sendInstantBoardAlerts(store, rfqId)') < publishIdx, 'Gọi trước nhật ký, sau khi lưu bài và đổi trạng thái');

const inst = read('lib/rfq/instant-alert.ts');
assert.match(inst, /if \(!settings\.enabled\) return \{ \.\.\.report, disabled: true \};/, 'Tắt thì thoát ngay');
assert.match(inst, /instantAlertsPerDayFor\(supplier, catalog, now\)/, 'Hạn mức lấy từ gói của nhà cung cấp');
assert.match(inst, /readPlanCatalog\(\)/, 'Đọc bảng gói từ CRM');
assert.match(inst, /demoRfqIds\(store, \[\{ post, rfq \}\]\)/, 'Bỏ RFQ demo');
assert.match(inst, /isOpenPolicyRfq\(rfq\)/, 'Chỉ RFQ chung');
assert.match(inst, /if \(!db\) return report;/, 'Bản cục bộ không gửi');
assert.match(inst, /delete\(\)\.eq\("supplier_id", supplier\.id\)\.eq\("post_id", post\.id\)/, 'Gửi lỗi thì xoá ghi nhận');
assert.match(inst, /readInstantAlertSettings/, 'Đọc cấu hình, lỗi thì coi như tắt');
assert.match(inst, /return INSTANT_ALERT_DEFAULTS;/, 'Lỗi đọc cấu hình trả về mặc định tắt');
assert.doesNotMatch(inst, /settings\.maxPerSupplierPerDay/, 'Không còn hạn mức chung');
assert.doesNotMatch(inst, /settings\.maxPerSupplierPerDay/, 'Không còn hạn mức chung');

const digest = read('lib/rfq/board-mail.ts');
assert.match(digest, /posts\.filter\(\(p\) => !alerted\.has\(p\.id\)\)/, 'Digest bỏ bài đã gửi ngay');

const page = read('app/crm/settings/page.tsx');
assert.match(page, /href: "\/crm\/settings\/rfq-alerts"[^}]*show: admin/, 'Thẻ cài đặt chỉ admin thấy');

const rfqMail = read('lib/email/rfq.ts');
assert.match(rfqMail, /action: result\.ok \? "internal_notice_sent" : "internal_notice_failed"/, 'Thư nội bộ được ghi nhật ký');
assert.match(rfqMail, /if \(!result\.ok\) throw new Error/, 'Thư nội bộ lỗi thì báo lỗi');

const actionsCrm = read('app/crm/settings/rfq-alerts/actions.ts');
assert.match(actionsCrm, /user\.role !== "admin"/, 'Chỉ admin đang hoạt động được lưu');

const migration = read('supabase/migrations/20270115_rfq_instant_alerts.sql');
const planMigration = read('supabase/migrations/20270116_plan_instant_rfq_alerts.sql');
assert.match(planMigration, /instant_alerts_per_day integer not null default 0/, 'Mặc định gói không nhận ngay');
assert.match(planMigration, /set instant_alerts_per_day = 3 where plan = 'premium'/);
assert.match(planMigration, /set instant_alerts_per_day = 10 where plan = 'pro'/);
const editor = read('app/crm/plans/catalog-editor.tsx');
assert.match(editor, /name="instant_alerts_per_day"/, 'CRM gói có ô hạn mức email ngay');
assert.match(read('app/crm/plans/actions.ts'), /instant_alerts_per_day: instantAlertsPerDay/, 'Lưu hạn mức vào bảng gói');
assert.match(migration, /instant_enabled boolean not null default false/, 'Migration mặc định tắt');
assert.match(migration, /primary key \(supplier_id, post_id\)/, 'Khoá chống gửi trùng');
assert.match(migration, /revoke all on public\.rfq_alert_settings, public\.rfq_instant_alerts from public, anon, authenticated/, 'Không lộ cho anon');

console.log('✅ RFQ instant alert: tắt mặc định, hạn mức theo ngày VN, đúng ngành, không gửi trùng, digest bỏ bài đã gửi, nhật ký thư nội bộ.');

/* ---------- 6. Công tắc của nhà cung cấp trong cổng ---------- */
const mig2 = read('supabase/migrations/20270117_supplier_instant_alert_opt_out.sql');
assert.match(mig2, /add column if not exists rfq_instant_alerts_off boolean not null default false/, 'Mặc định là đang nhận');
const boardActions = read('app/supplier/portal/board/actions.ts');
assert.match(boardActions, /export async function saveInstantAlertOptAction/, 'Có action bật/tắt');
assert.match(boardActions, /instantAlertsPerDayFor\(access\.supplier, catalog, new Date\(\)\) <= 0/, 'Gói 0 không đổi được ở server');
assert.match(boardActions, /setSupplierRfqInstantAlertsOff\(access\.supplier\.id, !on\)/, 'Chỉ đổi cờ của chính nhà cung cấp');
const boardPage = read('app/supplier/portal/board/page.tsx');
assert.match(boardPage, /id="instant"/, 'Có mục trong cổng');
assert.match(boardPage, /name="instant"/, 'Có ô bật/tắt');
assert.match(boardPage, /instantLocked \?/, 'Gói không đủ thì hiện thông báo nâng cấp');
const dbSupabase = read('lib/db/supabase.ts');
assert.match(dbSupabase, /setSupplierRfqInstantAlertsOff/, 'Lưu trong Supabase');
assert.match(read('lib/db/local.ts'), /setSupplierRfqInstantAlertsOff/, 'Lưu trong bản local');

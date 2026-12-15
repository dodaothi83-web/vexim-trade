// node --experimental-strip-types --no-warnings scripts/check-supplier-account-state.mjs
// Trang Người dùng & phân quyền: mỗi tài khoản nhà cung cấp có nhãn trạng thái hồ sơ.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { supplierAccountState as state, matchesSupplierAccountFilter as match } from '../lib/supplier-portal/account-state.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const sup = (over) => ({ id: 's1', name: 'Dong Nai Cashew', onboarding_status: 'approved', status: 'published', ...over });

assert.equal(state({ supplier_id: 's1' }, sup()).label, 'Đã mở cổng');
assert.equal(state({ supplier_id: 's1' }, sup()).supplierId, 's1', 'Đã duyệt thì có link hồ sơ');
assert.equal(state({ supplier_id: 's1' }, sup({ onboarding_status: 'pending' })).label, 'Chờ Vexim xác nhận');
assert.equal(state({ supplier_id: 's1' }, sup({ onboarding_status: 'changes_requested' })).label, 'Chờ nhà cung cấp bổ sung');
assert.equal(state({ supplier_id: 's1' }, sup({ onboarding_status: 'not_started' })).label, 'Chưa nộp hồ sơ');
assert.equal(state({ supplier_id: 's1' }, sup({ onboarding_status: undefined })).key, 'no_profile', 'Thiếu trạng thái không được coi là đã duyệt');
for (const status of ['suspended', 'paused', 'archived']) assert.equal(state({ supplier_id: 's1' }, sup({ status })).tone, 'stop', `${status} là tạm ngưng`);
assert.equal(state({ supplier_id: null }, null).label, 'Chưa nộp hồ sơ', 'Đăng ký chưa gửi hồ sơ');
assert.equal(state({ supplier_id: null }, null, { at: '2026-12-15', name: 'Old Co' }).label, 'Hồ sơ đã xoá');
assert.equal(state({ supplier_id: null }, null, { at: '2026-12-15', name: 'Old Co' }).supplierName, 'Old Co');
assert.equal(state({ supplier_id: 'gone' }, undefined).key, 'deleted', 'Trỏ tới hồ sơ không còn là đã xoá');

assert.equal(match(state({ supplier_id: 's1' }, sup()), 'approved'), true);
assert.equal(match(state({ supplier_id: null }, null), 'waiting'), true);
assert.equal(match(state({ supplier_id: 's1' }, sup({ status: 'archived' })), 'stopped'), true);
assert.equal(match(state({ supplier_id: 's1' }, sup()), 'waiting'), false);

const page = read('app/crm/settings/users/page.tsx');
assert.match(page, /listSupplierProfileDeletions\(\)/);
assert.match(page, /if \(suppliers\) for \(const user of supplierLogins\)/, 'Không đọc được nhà cung cấp thì không đoán trạng thái');
const ui = read('components/user-manager.tsx');
assert.match(ui, /title=\{supplierState\.hint\}>\{supplierState\.label\}/, 'Nhãn trạng thái cạnh tên tài khoản');
assert.match(ui, /href=\{`\/crm\/suppliers\/\$\{supplierState\.supplierId\}`\}/, 'Link sang hồ sơ nhà cung cấp');
assert.match(ui, /aria-pressed=\{supplierFilter === f\.key\}/, 'Bộ lọc theo trạng thái');
const actions = read('app/actions.ts');
assert.match(actions, /entity: "user", entity_id: login\.id, action: "supplier\.profile_deleted"/, 'Xoá hồ sơ ghi lại theo tài khoản');
assert.match(actions, /await store\.updateUser\(login\.id, \{ is_active: false \}\)/, 'Xoá hồ sơ thì khoá tài khoản đăng nhập');
assert.ok(actions.indexOf('getUserBySupplierId(id)') < actions.indexOf('await store.deleteSupplier(id);'), 'Tìm tài khoản trước khi xoá (sau khi xoá supplier_id đã về null)');
assert.match(read('components/supplier-actions.tsx'), /Tài khoản đăng nhập của nhà cung cấp này \(nếu có\) sẽ bị khoá\./, 'Hộp xác nhận báo trước việc khoá');
for (const store of ['lib/db/local.ts', 'lib/db/supabase.ts']) assert.match(read(store), /async listSupplierProfileDeletions\(\)/, store);
console.log('✅ Tài khoản nhà cung cấp: nhãn đã mở cổng, chờ duyệt, chưa nộp, tạm ngưng, đã xoá; lọc và link hồ sơ.');

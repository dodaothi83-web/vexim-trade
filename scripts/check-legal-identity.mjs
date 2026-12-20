// node scripts/check-legal-identity.mjs — L1 xác minh pháp nhân thay cho bắt buộc tải giấy ĐKKD.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const load = (path, sandboxRequire = () => null) => {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: sandboxRequire });
  return exports;
};
const types = load('../lib/types.ts');
const verification = load('../lib/verification.ts', (path) => (path === './types' ? types : null));

// 1. Căn cứ xác minh: phải đủ cách, nguồn, kết quả và thời điểm.
const complete = { method: 'registry_lookup', source: 'dangkykinhdoanh.gov.vn, 20/12/2026', result: 'Khớp tên và địa chỉ', checked_at: '2026-12-20T06:00:00Z', checked_by: 'u1' };
assert.equal(verification.identityCheckComplete(complete), true);
assert.equal(verification.identityCheckComplete(null), false, 'Không có căn cứ thì không đủ');
assert.equal(verification.identityCheckComplete({ ...complete, source: '   ' }), false, 'Nguồn trống không được tính');
assert.equal(verification.identityCheckComplete({ ...complete, result: '' }), false, 'Kết quả trống không được tính');
assert.equal(verification.identityCheckComplete({ ...complete, method: 'by_tax_number_only' }), false, 'Cách lạ không được tính');
assert.equal(verification.identityCheckComplete({ ...complete, checked_at: '' }), false, 'Thiếu thời điểm không được tính');

// 2. Đạt chỉ khi nhân viên đánh dấu VÀ có căn cứ. Mã số thuế không tự kích hoạt.
assert.equal(verification.identityVerified({ checklist: { legal_identity: true, tax_certificate: true }, identity_check: complete }), true);
assert.equal(verification.identityVerified({ checklist: { legal_identity: true, tax_certificate: true }, identity_check: null }), false, 'Đánh dấu Đạt không kèm căn cứ thì chưa đủ');
assert.equal(verification.identityVerified({ checklist: { tax_certificate: true, legal_identity: null }, identity_check: complete }), false, 'Có căn cứ nhưng chưa đánh dấu thì chưa đủ');
assert.equal(verification.identityVerified({ checklist: { business_license: true }, identity_check: null }), false, 'Giấy ĐKKD cũ không còn là bằng chứng duy nhất');

// 3. Mục L1: legal_identity bắt buộc; giấy ĐKKD là mục tùy chọn; không còn mục tải lên cho legal_identity.
const items = verification.auditItems(1);
assert.equal(items.map((item) => item.key).join(','), 'legal_identity,business_license,tax_certificate,bank_letter');
const required = verification.requiredAuditItems(1).map((item) => item.key);
assert.ok(required.includes('legal_identity'), 'Xác minh pháp nhân là mục bắt buộc');
assert.ok(required.includes('tax_certificate'), 'Mã số thuế vẫn là mục bắt buộc');
assert.ok(!required.includes('business_license'), 'Giấy ĐKKD không còn bắt buộc');
assert.equal(verification.auditUploadKind(1, 'legal_identity'), null, 'Không tải tệp cho mục xác minh');
assert.equal(verification.auditUploadKind(1, 'business_license'), 'file', 'Bản scan ĐKKD vẫn nhận được khi dùng làm căn cứ');

// 4. Ràng buộc và trigger ở tầng DB.
const migration = read('../supabase/migrations/20270119_l1_legal_identity_check.sql');
assert.match(migration, /add column if not exists identity_check jsonb/);
assert.match(migration, /method' in \('registry_lookup', 'document_copy', 'other_basis'\)/, 'Ràng buộc cách xác minh ở DB');
assert.match(migration, /guard_l1_identity_before_approval/);
assert.match(migration, /new\.checklist->>'legal_identity', ''\) <> 'true' or new\.identity_check is null/, 'DB chặn duyệt L1 khi thiếu căn cứ');
assert.match(migration, /before update of status on public\.verifications/);

// 5. Điều kiện duyệt phía server: đối chiếu bản scan chỉ khi chọn cách đó.
const actions = read('../app/crm/suppliers/[slug]/verification-actions.ts');
assert.match(actions, /if \(!identityVerified\(before\)\)/, 'Duyệt L1 cần xác minh pháp nhân');
assert.match(actions, /before\.identity_check\?\.method === "document_copy"/, 'Bản scan chỉ bắt buộc khi là căn cứ đã chọn');
assert.doesNotMatch(actions, /businessLicenseVerified/, 'Không còn điều kiện cũ theo giấy ĐKKD');
assert.match(actions, /checked_by: \(await getSession\(\)\)\?\.uid/, 'Ghi nhận người xác minh');

// 6. Hồ sơ nhà cung cấp không còn chặn khi thiếu giấy ĐKKD.
assert.doesNotMatch(read('../app/api/supplier-portal/profile/route.ts'), /Cần tải Giấy chứng nhận/);
assert.doesNotMatch(read('../app/supplier/portal/supplier-profile-form.tsx'), /noCoreDoc|CORE_DOC_KEYS/);

// 7. Màn kiểm nhân viên có đủ trường căn cứ.
const auditForm = read('../app/crm/suppliers/[slug]/audit/[step]/audit-form.tsx');
for (const field of ['identity_method', 'identity_source', 'identity_result']) assert.match(auditForm, new RegExp(`name="${field}"`));

console.log('✅ Xác minh pháp nhân L1: căn cứ bắt buộc, giấy ĐKKD tùy chọn, duyệt chặn ở server và DB.');

// node scripts/check-supplier-verification-progress.mjs
// Khối xác thực trên trang tổng quan và “Hồ sơ doanh nghiệp” phải nói đúng dữ liệu:
// không tự cấp huy hiệu khi mới tải tệp, không lộ dữ liệu NCC khác, mỗi bước một trạng thái.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, mocks = {}) {
  const output = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(output, {
    module: mod, exports: mod.exports, process, console, Date, Map, Set, Object,
    require: (key) => {
      if (key === 'server-only') return {};
      assert.ok(key in mocks, `Unexpected ${key} in ${path}`);
      return mocks[key];
    },
  }, { filename: path });
  return mod.exports;
}

const types = load('../lib/types.ts');
const policy = load('../lib/supplier-portal/policy.ts', {
  '@/lib/types': types,
  '@/lib/verification': { auditUploadKind: () => null },
});
const scope = load('../lib/l2-scope.ts');
const { buildVerificationProgress } = load('../lib/supplier-portal/verification-progress.ts', {
  '@/lib/types': types,
  '@/lib/l2-scope': scope,
  './policy': policy,
});

const supplierId = 'sup-1';
const empty = { supplierId, supplierType: 'manufacturer', reviews: [], submissions: [], requests: [], documents: [] };
const review = (over = {}) => ({
  id: 'v1', supplier_id: supplierId, target_level: 1, status: 'in_progress', return_reason: null,
  created_at: '2026-10-20T00:00:00Z', updated_at: '2026-10-20T00:00:00Z', ...over,
});
const submission = (over = {}) => ({
  id: 'sub-2', supplier_id: supplierId, target_level: 2, status: 'draft', review_note: null,
  created_at: '2026-10-21T00:00:00Z', updated_at: '2026-10-21T00:00:00Z', ...over,
});
const item = (submissionId, key) => ({ submission_id: submissionId, checklist_key: key, media_id: 'm-1', storage_path: 'p-1' });
const doc = (key, createdBy = 'usr-1') => ({ storage_path: 'p-1', checklist_key: key, created_by: createdBy });

// 1. Chưa có dữ liệu: cả ba bước “chưa bắt đầu”, bước tiếp theo là giấy tờ.
const none = buildVerificationProgress(empty);
assert.equal(none.approvedCount, 0);
assert.equal(none.currentLevel, 1);
assert.equal(none.percent, 0);
assert.equal(none.steps.map((s) => s.state).join(','), 'not_started,not_started,not_started');
assert.match(none.headline, /Việc tiếp theo: Xác thực doanh nghiệp/);
assert.doesNotMatch(none.headline, /Bước \d/, 'Không đánh số bước');
assert.equal(none.steps[0].href, '/supplier/portal/documents#xac-thuc-doanh-nghiep');
// Thứ tự hiển thị: doanh nghiệp, lịch sử xuất khẩu (mã 3), nhà máy (mã 2).
assert.equal(none.steps[1].href, '/supplier/portal/verification/export', 'Xuất khẩu có trang riêng');
assert.equal(none.steps[2].href, '/supplier/portal/verification/factory', 'Nhà máy có trang riêng');

// Tìm bước theo mã level (thứ tự hiển thị đã đổi: 1, 3, 2).
function lvl(progress, level) { return progress.steps.find((step) => step.level === level); }

// 2. L1 được trả hồ sơ: NCC thấy đúng lý do và màu cảnh báo, không phải “chờ duyệt”.
const returned = buildVerificationProgress({ ...empty, reviews: [review({ status: 'returned', return_reason: 'Ảnh giấy phép bị mờ' })] });
assert.equal(returned.steps[0].state, 'action');
assert.equal(returned.steps[0].tone, 'rose');
assert.match(returned.steps[0].note, /Ảnh giấy phép bị mờ/);
assert.equal(returned.steps[0].status, 'Cần bổ sung');
assert.match(returned.headline, /chờ bạn làm tiếp/);

// 3. L1 đã duyệt: phần trăm và bước hiện tại chuyển sang L2.
const l1Done = buildVerificationProgress({ ...empty, reviews: [review({ status: 'approved' })] });
assert.equal(l1Done.steps[0].state, 'approved');
assert.equal(l1Done.approvedCount, 1);
assert.equal(l1Done.percent, 33);
assert.equal(l1Done.currentLevel, 3, 'Sau giấy tờ là bước 2 hiển thị: lịch sử xuất khẩu (mã 3)');
assert.equal(l1Done.steps[0].status, 'Đã xác thực');
assert.equal(l1Done.steps[0].statusEn, 'Verified');
assert.equal(l1Done.steps[0].metric, 'Đã duyệt', 'Mục đã duyệt không hiện “Chưa có giấy tờ”');
const l1Dated = buildVerificationProgress({ ...empty, reviews: [review({ status: 'approved', approved_at: '2026-10-21T03:00:00Z' })] });
assert.equal(l1Dated.steps[0].metric, 'Duyệt ngày 21/10/2026');

// 4. Hồ sơ tự gửi L2 đang chờ xét: không phải huy hiệu, nhưng đúng trạng thái chờ.
const photos = types.L2_FACTORY_PHOTO_ITEMS.map((photo) => item('sub-2', photo.key));
const l2Pending = buildVerificationProgress({
  ...empty,
  submissions: [submission({ status: 'pending_review' })],
  submissionItems: { 'sub-2': photos },
});
assert.equal(lvl(l2Pending, 2).state, 'reviewing');
assert.equal(lvl(l2Pending, 2).status, 'Đang kiểm tra');
assert.equal(lvl(l2Pending, 2).statusEn, 'In review');
assert.equal(l2Pending.approvedCount, 0, 'Nộp đủ ảnh không tự thành huy hiệu');
assert.equal(l2Pending.currentLevel, 1, 'Bước 1 còn trống nên vẫn là bước cần làm trước');
assert.match(l2Pending.headline, /Việc tiếp theo: Xác thực doanh nghiệp/);

// 5. Một chứng từ L3 đủ để nộp; chưa phải được duyệt.
const l3Draft = buildVerificationProgress({
  ...empty,
  submissions: [submission({ id: 'sub-3', target_level: 3 })],
  submissionItems: { 'sub-3': [item('sub-3', 'bill_of_lading')] },
});
assert.equal(lvl(l3Draft, 3).state, 'action');
assert.equal(lvl(l3Draft, 3).metric, 'Đã tải 1 loại chứng từ');
assert.match(lvl(l3Draft, 3).note, /Bấm gửi/);
assert.equal(lvl(l3Draft, 3).action, 'Gửi chứng từ');
assert.equal(l3Draft.approvedCount, 0);
const l3Empty = buildVerificationProgress({ ...empty, submissions: [submission({ id: 'sub-3', target_level: 3 })] });
assert.match(lvl(l3Empty, 3).note, /ít nhất một chứng từ/);

// 6. Yêu cầu kiểm định đã được liên hệ: nói rõ là liên hệ lên kế hoạch, vẫn mời tự nộp.
const contacted = buildVerificationProgress({ ...empty, requests: [{ supplier_id: supplierId, target_level: 2, status: 'contacted' }] });
assert.equal(lvl(contacted, 2).state, 'action');
assert.equal(lvl(contacted, 2).status, 'Đã liên hệ');
assert.match(lvl(contacted, 2).note, /lên kế hoạch/);

// 7. Hai bước đã duyệt: 67%, bước còn lại là lịch sử giao hàng.
const twoDone = buildVerificationProgress({ ...empty, reviews: [review({ status: 'approved' }), review({ id: 'v2', target_level: 2, status: 'approved' })] });
assert.equal(twoDone.approvedCount, 2);
assert.equal(twoDone.percent, 67);
assert.equal(twoDone.currentLevel, 3);
const allDone = buildVerificationProgress({
  ...empty,
  reviews: [1, 2, 3].map((level) => review({ id: `v${level}`, target_level: level, status: 'approved' })),
});
assert.equal(allDone.approvedCount, 3);
assert.equal(allDone.percent, 100);
assert.equal(allDone.currentLevel, null);
assert.match(allDone.headline, /đủ các mục xác thực/);

// 8. Đợt kiểm đã duyệt thắng hồ sơ nháp mới hơn: không hạ huy hiệu đã có.
const approvedWins = buildVerificationProgress({
  ...empty,
  reviews: [review({ id: 'v2', target_level: 2, status: 'approved' })],
  submissions: [submission({ status: 'returned', updated_at: '2026-10-22T00:00:00Z' })],
});
assert.equal(lvl(approvedWins, 2).state, 'approved');

// 9. Chỉ dữ liệu của đúng NCC: đợt kiểm, hồ sơ và tệp của doanh nghiệp khác không lọt vào.
const foreign = buildVerificationProgress({
  ...empty,
  reviews: [review({ supplier_id: 'sup-2', status: 'approved' })],
  submissions: [submission({ id: 'sub-x', supplier_id: 'sup-2', status: 'pending_review' })],
  submissionItems: { 'sub-x': photos },
  requests: [{ supplier_id: 'sup-2', target_level: 3, status: 'contacted' }],
  documents: [doc('business_license', 'usr-2'), doc('food_safety', 'usr-2')],
  userId: 'usr-1',
});
assert.equal(foreign.approvedCount, 0);
assert.equal(foreign.steps.map((s) => s.state).join(','), 'not_started,not_started,not_started');
assert.equal(foreign.steps[0].status, 'Chưa gửi hồ sơ');

// 10. Đếm giấy tờ L1 theo mục (không đếm trùng tệp) và chỉ tệp của chính tài khoản.
const docs = buildVerificationProgress({
  ...empty,
  documents: [doc('business_license'), doc('business_license'), doc('food_safety', 'usr-2')],
  userId: 'usr-1',
});
// Giấy ĐKKD không bắt buộc: tải giấy không tự đưa hồ sơ vào hàng đợi; chỉ khi đã gửi hồ sơ mới "đã nhận".
assert.equal(docs.steps[0].state, 'not_started');
assert.equal(docs.steps[0].metric, '', 'Chưa gửi hồ sơ: không hiển thị số đếm giấy tờ');
assert.equal(docs.steps[0].action, 'Tải giấy tờ');
const certificateOnly = buildVerificationProgress({ ...empty, documents: [doc('food_safety')] });
assert.equal(certificateOnly.steps[0].state, 'not_started', 'Quality certificates do not count as business registration');
assert.equal(certificateOnly.steps[0].status, 'Chưa gửi hồ sơ');
assert.equal(certificateOnly.steps[0].metric, '', 'Chưa bắt đầu: một nhãn, không kèm câu đếm');

// 11. Nhãn tiếng Anh đủ để “Hồ sơ doanh nghiệp” không trộn ngôn ngữ.
for (const step of none.steps) {
  assert.ok(step.titleEn && step.statusEn && step.actionEn, `Bước ${step.level} có nhãn tiếng Anh`);
}
assert.equal(lvl(none, 3).title, 'Xác thực lịch sử xuất khẩu', 'Mã 3 là lịch sử xuất khẩu');
assert.equal(lvl(none, 3).status, 'Chưa gửi hồ sơ');
assert.equal(lvl(none, 2).status, 'Chưa đăng ký xác thực');
assert.equal(lvl(l3Draft, 3).status, 'Chưa xác thực', 'Đã bắt đầu nhưng chưa duyệt');
assert.equal(lvl(none, 2).title, 'Xác thực nhà máy', 'Mã 2 là nhà máy');
assert.equal(lvl(none, 3).actionEn, 'Upload documents');
assert.equal(lvl(none, 2).actionEn, 'Book a video call');
for (const step of none.steps) assert.doesNotMatch(`${step.action} ${step.actionEn}`, /step \d|bước \d/i, 'Nút nói việc cụ thể, không đánh số bước');

// 12. Dòng chứng nhận: chỉ khi trang truyền danh sách; còn hạn và đã duyệt mới là "Đã có".
assert.equal(none.certificate, null, 'Không truyền chứng nhận thì không có dòng chứng nhận');
assert.equal(none.total, 3);
const cert = (over = {}) => ({ id: 'c1', supplier_id: supplierId, name: 'HACCP', review_status: 'approved', publicly_visible: true,
  valid_until: '2027-12-31', superseded_by_certificate_id: null, staff_hidden: false, ...over });
const noCert = buildVerificationProgress({ ...empty, certificates: [], today: '2026-12-07' });
assert.equal(noCert.certificate.status, 'Chưa gửi hồ sơ');
assert.equal(noCert.certificate.href, '/supplier/portal/documents?view=certificates#chung-nhan');
assert.equal(noCert.total, 4);
const liveCert = buildVerificationProgress({ ...empty, today: '2026-12-07',
  certificates: [cert(), cert({ id: 'c2', name: 'ISO 22000' }), cert({ id: 'c3', name: 'Expired', valid_until: '2026-01-01' }),
    cert({ id: 'c4', name: 'Hidden', staff_hidden: true }), cert({ id: 'c5', supplier_id: 'sup-2', name: 'Foreign' })] });
assert.equal(liveCert.certificate.status, 'Đã xác thực');
assert.equal(liveCert.certificate.metric, 'HACCP, ISO 22000', 'Chỉ chứng nhận còn hạn, không ẩn, đúng NCC');
assert.equal(liveCert.haveCount, 1);
assert.equal(liveCert.approvedCount, 0, 'Chứng nhận không làm thay đổi số bước đã duyệt');
const pendingCert = buildVerificationProgress({ ...empty, today: '2026-12-07', certificates: [cert({ review_status: 'pending' })] });
assert.equal(pendingCert.certificate.status, 'Đang kiểm tra');
const returnedCert = buildVerificationProgress({ ...empty, today: '2026-12-07', certificates: [cert({ review_status: 'changes_requested' })] });
assert.equal(returnedCert.certificate.status, 'Cần bổ sung');
assert.equal(returnedCert.certificate.tone, 'rose');

// 13. Chữ theo CLEAR: không L1/L2/L3, không "huy hiệu", không dấu gạch dài.
for (const progress of [none, returned, l1Done, l2Pending, l3Draft, contacted, allDone, liveCert, pendingCert, returnedCert]) {
  for (const row of [...progress.steps, ...(progress.certificate ? [progress.certificate] : [])]) {
    const text = [row.title, row.description, row.note, row.metric, row.status, row.action, row.titleEn, row.statusEn, row.metricEn, row.actionEn].join(' ');
    assert.doesNotMatch(text, /\bL[123]\b|huy hiệu|badge|xác minh|còn thiếu|—/i, `Chữ sạch: ${text}`);
  }
}

console.log('✅ Verification progress: đúng mục, đúng trạng thái Đã xác thực/Chưa xác thực, dòng chứng nhận, không tự cấp nhãn, tách dữ liệu NCC.');

// Loại hình quyết định đúng luồng; lịch sử nhà máy không được chuyển thành đối tác.
const partner = buildVerificationProgress({ ...empty, supplierType: 'trading',
  reviews: [review({ target_level: 2, status: 'approved', l2_scope: null })],
  submissions: [submission({ l2_scope: 'partner_contract' })],
  submissionItems: { 'sub-2': [item('sub-2', 'partner_factory_contract')] },
});
assert.notEqual(lvl(partner, 2).state, 'approved', 'Duyệt nhà máy cũ không là duyệt đối tác');
assert.match(lvl(partner, 2).title, /đối tác/i);
assert.match(lvl(partner, 2).metric, /hợp đồng/i);
const missingType = buildVerificationProgress({ ...empty, supplierType: null, reviews: [review({ target_level: 2, status: 'approved' })] });
assert.doesNotMatch(lvl(missingType, 2).description, /9 ảnh|Chín ảnh|nhà máy/i, 'Không mặc định nội dung nhà máy khi chưa rõ loại hình');
assert.match(lvl(missingType, 2).description, /loại hình/i);
assert.notEqual(lvl(missingType, 2).state, 'approved');
assert.match(lvl(missingType, 2).note, /loại hình/i);

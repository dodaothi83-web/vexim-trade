// node --experimental-strip-types scripts/check-rfq-channel.mjs
// Sàn B2B: RFQ gửi tới một nhà cung cấp cụ thể đi thẳng; yêu cầu không chọn nhà cung cấp là RFQ chung,
// Vexim chỉ duyệt đăng lên bảng. Không còn yêu cầu tìm nguồn viết tự do hay chuyển đổi sang RFQ.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
import ts from "typescript";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
function load(file, mocks) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: mod, exports: mod.exports, Date, Number, Set, console: { ...console, error() {} },
      require: (id) => { assert.ok(id in mocks, `Unexpected ${id} in ${file}`); return mocks[id]; } });
  return mod.exports;
}

const channel = load("lib/rfq/channel.ts", {});
const base = { source_page: "/rfq", specs: {}, preferred_supplier_ids: [], source_product_id: null };
assert.equal(channel.rfqChannel(base), "sourcing", "form /rfq chung không chọn nhà cung cấp → Tìm nguồn");
assert.equal(channel.rfqChannel({ ...base, source_product_id: "p1", preferred_supplier_ids: ["s1"] }), "direct", "từ trang sản phẩm → thẳng nhà cung cấp");
assert.equal(channel.rfqChannel({ ...base, preferred_supplier_ids: ["s1"] }), "direct", "từ trang nhà cung cấp → thẳng nhà cung cấp");
assert.equal(channel.rfqChannel({ ...base, source_page: "/rfq?intent=question", preferred_supplier_ids: ["s1"] }), "question");
assert.equal(channel.rfqChannel({ ...base, specs: { inquiry_kind: "supplier_question" } }), "question");
assert.equal(channel.rfqChannel({ ...base, specs: { sourcing_request_id: "req-1" }, preferred_supplier_ids: ["s1"] }), "direct",
  "Dấu vết yêu cầu tìm nguồn cũ không còn đổi luồng");
assert.equal(channel.rfqChannel({ ...base, preferred_supplier_ids: null }), "sourcing", "dữ liệu cũ thiếu mảng vẫn phân loại được");

const contact = load("lib/rfq/buyer-contact.ts", {});
for (const gone of ["lib/sourcing/to-rfq.ts", "app/crm/sourcing/actions.ts", "lib/db/sourcing.ts"]) {
  assert.equal(fs.existsSync(new URL(`../${gone}`, import.meta.url)), false, `${gone}: đã bỏ`);
}
assert.equal(contact.sourcingInviteConsent, undefined, "Vexim không mời nhà cung cấp thay người mua");

// Support may read direct RFQs, but staff cannot convert, release or manage them.
const staff = load('lib/rfq/staff-access.ts', { './channel': channel });
const supportStore = { getRfq: async (id) => ({ ...base, id, preferred_supplier_ids: id === 'direct' ? ['s1'] : [] }) };
await assert.rejects(staff.assertStaffMayProcessRfq(supportStore, 'direct'), /chỉ được xem/);
assert.equal((await staff.assertStaffMayProcessRfq(supportStore, 'sourcing')).id, 'sourcing');
assert.equal(fs.existsSync(new URL('../lib/rfq/release-after-review.ts', import.meta.url)), false,
  'No staff approval endpoint may turn a held direct RFQ into staff sourcing');

// Phân luồng trong giao diện và huy hiệu.
const layout = read("app/crm/layout.tsx");
assert.match(layout, /countOpenRfqsAwaitingReview\(store\)/, "huy hiệu RFQ chung đếm bài chờ duyệt đăng");
assert.doesNotMatch(layout, /pendingRfqs|UNCLAIMED_RFQ_STATUSES/, "RFQ trực tiếp và câu hỏi cũ không tạo việc CRM");
const queue = read("lib/rfq/review-queue.ts");
assert.match(queue, /rfqChannel\(r\) === "sourcing" && isOpenPolicyRfq\(r\) && !decided\.has\(r\.id\)/);
assert.doesNotMatch(read("components/sidebar.tsx"), /pendingRfqs|RFQ chờ tiếp nhận|Tìm nguồn/);
assert.match(read("app/crm/rfqs/page.tsx"), /rfqChannel\(r\) !== "sourcing"/, "hộp thư RFQ chỉ còn RFQ trực tiếp và câu hỏi");
const inbox = read("app/crm/sourcing/page.tsx");
assert.match(inbox, /rfqChannel\(r\) === "sourcing"/, "hộp RFQ chung");
assert.doesNotMatch(inbox, /startSourcingMatchAction|SourcingRequest/);

console.log("✅ RFQ channels: direct/question/sourcing routing, review badge, no free-form sourcing requests.");

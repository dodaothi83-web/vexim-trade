// node --experimental-strip-types scripts/check-managed-rfq.mjs
// RFQ nhờ Vexim tìm: không bao giờ lên bảng hay tới nhà cung cấp, không nhảy cóc giai đoạn, đóng được khi cần.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as managed from "../lib/rfq/managed.ts";
import * as contact from "../lib/rfq/buyer-contact.ts";
import * as channel from "../lib/rfq/channel.ts";
import { rfqFormCopy, localizedServerMessage } from "../lib/i18n/rfq-form.ts";
import { whatsappLink } from "../lib/whatsapp.ts";
import { buyerManagedStage, managedBuyerCopy } from "../lib/i18n/managed-rfq.ts";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
function load(file, mocks) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: mod, exports: mod.exports, Date, Number, Set, Math, console, require: (id) => { assert.ok(id in mocks, `Unexpected ${id}`); return mocks[id]; } });
  return mod.exports;
}

const buyer = { company: "ACME", contact_name: "A", email: "a@acme.test", phone: null, country: null, website: null, business_type: null };
const specs = { rfq_route: channel.MANAGED_RFQ_ROUTE, ...contact.managedContactConsentSpec(buyer, new Date().toISOString()) };
const rfq = { id: "r1", status: "new", source_page: "/rfq", specs, preferred_supplier_ids: [], source_product_id: null, created_at: new Date().toISOString() };

// Phân luồng: dấu của server thắng cả khi dữ liệu có lẫn nhà cung cấp.
assert.equal(channel.rfqChannel(rfq), "managed");
assert.equal(channel.rfqChannel({ ...rfq, preferred_supplier_ids: ["s1"] }), "managed");
assert.equal(channel.rfqChannel({ ...rfq, specs: { rfq_route: "public" } }), "sourcing");

// Mọi cửa cho nhà cung cấp đều đóng.
assert.equal(contact.isOpenPolicyRfq(rfq), false, "hàm SQL claim_rfq_quote_slot chỉ nhận rfq_open_v1");
assert.equal(contact.rfqBuyerContact(rfq, "s1"), null);
const board = load("lib/rfq/board.ts", { "@/lib/rfq/channel": channel, "@/lib/rfq/buyer-contact": contact, "@/lib/buyer/request-summary": {}, "@/lib/countries": {}, "@/lib/public/country": {}, "@/lib/rfq/buyer-labels": {} });
assert.equal(board.rfqBoardEligible(rfq), false, "không đăng bảng được");
const staff = load("lib/rfq/staff-access.ts", { "./channel": channel });
const store = { getRfq: async (id) => (id === "r1" ? rfq : { ...rfq, id, specs: {} }) };
await assert.rejects(staff.assertStaffMayProcessRfq(store, "r1"), "các nút duyệt đăng từ chối RFQ này");
assert.equal((await staff.assertStaffMayHandleManagedRfq(store, "r1")).id, "r1");
await assert.rejects(staff.assertStaffMayHandleManagedRfq(store, "public"));
assert.equal(load("lib/rfq/buyer-files.ts", { "./channel": channel }).rfqAcceptsBuyerFiles(rfq), true);

// Giai đoạn: tuần tự, có căn cứ khi nhận tiền và khi đóng, không ghi đè thao tác của người khác.
const { checkManagedMove: move } = managed;
assert.equal(managed.managedStage(rfq), "new");
assert.equal(managed.managedStage({ specs: { managed: { stage: "bogus" } } }), "new");
assert.equal(move("new", "new", "consulted", ""), null);
assert.equal(move("new", "new", "searching", "x"), "invalid", "chưa nhận tiền thì không tìm");
assert.equal(move("consulted", "consulted", "searching", "x"), "invalid");
assert.equal(move("consulted", "consulted", "paid", " "), "note");
assert.equal(move("consulted", "consulted", "paid", "500 USD, 23/12"), null);
assert.equal(move("searching", "searching", "paid", ""), null, "lùi một bước để sửa nhầm");
assert.equal(move("paid", "consulted", "paid", "x"), "stale");
assert.equal(move("new", "new", "closed", ""), "note");
assert.equal(move("closed", "closed", "new", "x"), "invalid");
assert.deepEqual(managed.MANAGED_STAGES.map(managed.managedRfqStatus), ["new", "in_progress", "in_progress", "in_progress", "in_progress", "lost"]);

// Mở mặc định, đặt false thì đóng, và server tự chặn chứ không dựa vào form.
delete process.env.VEXIM_MANAGED_SOURCING;
assert.equal(managed.managedSourcingEnabled(), true);
process.env.VEXIM_MANAGED_SOURCING = "false";
assert.equal(managed.managedSourcingEnabled(), false);
const submit = read("lib/rfq/submit.ts");
assert.ok(submit.indexOf("managed && !managedSourcingEnabled()") > 0 && submit.indexOf("managed && !managedSourcingEnabled()") < submit.indexOf("store.createRfq("));

// Chữ: đủ hai ngôn ngữ, thông báo lỗi có bản dịch.
const managedErrors = [...submit.matchAll(/if \(managed &&[^\n]*\n\s*return \{ ok: false, message: "([^"]*)"/g)].map((m) => m[1]);
assert.equal(managedErrors.length, 3);
for (const message of managedErrors) assert.notEqual(localizedServerMessage(message, "vi"), message);
for (const lang of ["en", "vi"]) {
  assert.ok(rfqFormCopy[lang].form.managed.label && rfqFormCopy[lang].form.consentManaged.length);
  assert.deepEqual(Object.keys(managedBuyerCopy[lang].stages), managed.MANAGED_STAGES.filter((s) => s !== "paid"));
  assert.doesNotMatch(JSON.stringify(managedBuyerCopy[lang].stages), /payment|thanh toán/i, "sàn không thu phí nên người mua không thấy bước tiền");
}
assert.equal(buyerManagedStage("paid"), "consulted");

// Nút WhatsApp: chỉ mở khi chắc mã nước, điền sẵn mã RFQ.
const wa = (phone, country = "Germany") => whatsappLink(phone, country, "Ref RFQ-1");
assert.equal(wa("+49 (0)151 234-56789"), "https://wa.me/4915123456789?text=Ref%20RFQ-1");
assert.equal(wa("0049 15123456789"), "https://wa.me/4915123456789?text=Ref%20RFQ-1");
assert.equal(wa("0865 334 593", "Vietnam"), "https://wa.me/84865334593?text=Ref%20RFQ-1");
assert.equal(wa("+1 415 555 0100 / +44 20 7946 0000"), "https://wa.me/14155550100?text=Ref%20RFQ-1");
for (const bad of [null, "", "0151 23456789", "4155550100", "+49 12", "+49 151 2345678 ext 5", "javascript:alert(1)"]) assert.equal(wa(bad), null, String(bad));

console.log("✅ RFQ nhờ Vexim tìm: riêng tư, đi đúng giai đoạn, đóng được khi cần.");

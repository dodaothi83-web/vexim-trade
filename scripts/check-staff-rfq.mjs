// node scripts/check-staff-rfq.mjs
// RFQ nhân viên Vexim nhập thay người mua: với nhà cung cấp giống RFQ người mua tự gửi (cùng kênh tìm nguồn,
// cùng source_page), liên hệ không bao giờ chia sẻ, mời được NCC; nguồn nội bộ chỉ nằm trong CRM.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as buyerLabelsModule from "../lib/rfq/buyer-labels.ts";

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
function load(file, mocks) {
  const mod = { exports: {} };
  vm.runInNewContext(ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: mod, exports: mod.exports, Date, Number, Set, Map, Math, RegExp, JSON, Error, URL, console,
      require: (id) => { assert.ok(id in mocks, `Unexpected ${id} in ${file}`); return mocks[id]; } });
  return mod.exports;
}

const channel = load("lib/rfq/channel.ts", {});
const summary = load("lib/buyer/request-summary.ts", {});
const contact = load("lib/rfq/buyer-contact.ts", {});
const shipping = load("lib/rfq/shipping.ts", {});
const countries = load("lib/countries.ts", {});
const publicCountry = load("lib/public/country.ts", { "@/lib/countries": countries });
const board = load("lib/rfq/board.ts", { "@/lib/rfq/channel": channel, "@/lib/rfq/buyer-contact": contact, "@/lib/buyer/request-summary": summary, "@/lib/countries": countries, "@/lib/public/country": publicCountry, "@/lib/rfq/buyer-labels": buyerLabelsModule });
const rfqLib = { generateAccessToken: () => "tok", isLikelyWebmail: (e) => /@gmail\.com$/.test(e), rfqDayKey: () => "20261215", generateRfqCode: (n, d) => `RFQ-${d}-${String(n).padStart(5, "0")}` };
const intake = load("lib/rfq/staff-intake.ts", { "./incoterms": load("lib/rfq/incoterms.ts", {}) });
const boardDisplay = load("lib/rfq/board-display.ts", {});
const staff = load("lib/rfq/staff-create.ts", {
  "@/lib/rfq/staff-intake": intake, "@/lib/rfq": rfqLib, "@/lib/buyer/request-summary": summary, "@/lib/rfq/shipping": shipping, "@/lib/rfq/payment-terms": load("lib/rfq/payment-terms.ts", {}), "@/lib/rfq/buyer-contact": contact,
  "@/lib/rfq/board-display": boardDisplay, "@/lib/countries": countries,
});

function fakeStore(existingBuyer = null) {
  const state = { buyers: existingBuyer ? [existingBuyer] : [], rfqs: [], audit: [] };
  return {
    state,
    async getCategoryBySlug(slug) { return slug === "cashew" ? { id: "cat-1", slug } : null; },
    async getBuyerByEmail(email) { return state.buyers.find((b) => b.email === email) ?? null; },
    async updateBuyer(id, patch) { const b = state.buyers.find((x) => x.id === id); Object.assign(b, patch); return b; },
    async createBuyer(input) { const b = { id: `b-${state.buyers.length + 1}`, ...input }; state.buyers.push(b); return b; },
    async listRfqs() { return [{ code: "RFQ-20261215-00003" }]; },
    async createRfq(input) { const r = { id: "r-1", created_at: "2026-12-15T00:00:00Z", ...input }; state.rfqs.push(r); return r; },
    async addAuditLog(entry) { state.audit.push(entry); return entry; },
  };
}
const base = {
  company: "Hamburg Foods GmbH", contact_name: "Anna Weber", email: "Anna@HamburgFoods.de", phone: "+49 40 1234", country: "Germany",
  product_name: "Cashew kernels W320", contact_agreed: false,
  product_text: "Cashew kernels W320 for Hamburg Foods GmbH snack line", category_slug: "cashew", grade: "W320", packaging: "Vacuum 2x10kg",
  certifications: "HACCP", quantity: "18", unit: "MT", frequency: "Monthly", destination_country: "Germany", destination_port: "Hamburg",
  incoterm: "CIF", shipment_month: "2027-03", shipping_method: "sea_fcl", payment_terms: "lc_sight", target_price: "6.5", target_price_currency: "USD", target_price_unit: "kg",
  notes: "Gặp ở Gulfood", channel: "trade_fair", intake_note: "Gulfood 2027", send_ack: false,
};
const actor = { id: "u-staff", email: "staff@vexim.test", ownerName: "Nguyễn Sale" };

// Kiểm tra dữ liệu
assert.match(staff.validateStaffRfq({ ...base, email: "x" }), /email/);
assert.match(staff.validateStaffRfq({ ...base, quantity: "0" }), /số lượng/);
assert.match(staff.validateStaffRfq({ ...base, channel: "" }), /kênh/);
assert.match(staff.validateStaffRfq({ ...base, destination_country: "Chennai" }), /quốc gia nhập khẩu trong danh sách/);
assert.match(staff.validateStaffRfq({ ...base, country: "Đức" }), /quốc gia người mua trong danh sách/);
assert.equal(staff.validateStaffRfq({ ...base, destination_country: "germany", country: "usa" }), null, "Tên khác quen dùng được nhận");
assert.match(staff.validateStaffRfq({ ...base, destination_country: " " }), /quốc gia nhập khẩu/);
assert.equal(staff.validateStaffRfq(base), null);
assert.match(staff.validateStaffRfq({ ...base, website: "+18445506200" }), /Website/, "Số điện thoại không phải website");
assert.equal(staff.validateStaffRfq({ ...base, website: "https://hamburgfoods.de/en" }), null);

// Đơn vị lệch với thư người mua: "500 kg" mà chọn 500 MT thì sai gấp 1.000 lần.
const letter = { ...base, product_text: "Could you price 500 kg of organic cassia powder? 60 mesh please." };
assert.match(staff.validateStaffRfq({ ...letter, quantity: "500", unit: "MT" }), /500 kg/);
assert.equal(staff.validateStaffRfq({ ...letter, quantity: "500", unit: "kg" }), null);
assert.equal(staff.validateStaffRfq({ ...letter, quantity: "0.5", unit: "MT" }), null, "Quy đổi đúng thì nhận");
assert.equal(intake.quantityConflict("Trial 20 kg, then 20 MT per month", 20, "MT"), null, "Có chỗ khớp thì không báo");
assert.equal(intake.quantityConflict("We need 1,200 kg", 1200, "MT"), "1,200 kg");
assert.equal(intake.quantityConflict("Cần 5 tấn hạt điều", 5, "kg"), "5 tấn");
assert.equal(intake.quantityConflict("700 cartons, 22.68 kg bag, 15.876 MT in total", 15.876, "MT"), null);
assert.equal(intake.quantityConflict("No amount given", 5, "MT"), null);

// Tạo RFQ
const store = fakeStore();
const result = await staff.createStaffRfq(store, base, actor);
assert.equal(result.ok, true);
const rfq = result.rfq;
assert.equal(rfq.code, "RFQ-20261215-00004", "Mã tiếp theo trong ngày");
assert.equal(rfq.source_page, "/rfq", "Cùng nguồn với RFQ người mua tự gửi");
assert.equal(channel.rfqChannel(rfq), "sourcing", "RFQ chung, lên bảng sau khi duyệt");
assert.deepEqual([...rfq.preferred_supplier_ids], []);
assert.equal(rfq.status, "new", "SLA áp dụng như RFQ mới");
assert.equal(rfq.assigned_to, "u-staff", "Người nhập chủ trì");
assert.equal(rfq.category_id, "cat-1");
assert.equal(rfq.specs.share_target_price, false, "Giá mục tiêu không chia sẻ cho NCC");
assert.equal(rfq.specs.staff_intake.channel, "trade_fair");
assert.equal(rfq.specs.staff_intake.by_email, "staff@vexim.test");
assert.equal(result.buyer.email, "anna@hamburgfoods.de");
assert.equal(result.buyer.source, "crm_staff");
assert.equal(result.buyer.owner, "Nguyễn Sale", "Phụ trách ghi theo tên, không phải mã tài khoản");
assert.equal(store.state.audit[0].action, "staff_create");

// Liên hệ: RFQ chung theo chính sách mở. Vexim không mời NCC và không chia sẻ liên hệ thay người mua.
assert.equal(rfq.specs.buyer_contact_policy_version, contact.RFQ_OPEN_POLICY_VERSION);
assert.equal(rfq.specs.buyer_contact_consent_source, "staff_entry");
assert.equal(contact.sourcingInviteConsent, undefined, "Không còn mời nhà cung cấp");
assert.equal(contact.authorizedBuyerContact(rfq.specs, "s-1"), null, "Chưa được người mua chia sẻ");
assert.equal(contact.rfqBuyerContact(rfq, "s-1"), null, "NCC không nhận liên hệ người mua");
assert.equal(contact.addContactShare(rfq, { supplier_id: "s-1", at: "2026-12-15T00:00:00Z", by: "staff", note: "Người mua đồng ý qua điện thoại" }).ok, false,
  "Nhân viên không chia sẻ liên hệ thay người mua, kể cả khi ghi chú kênh");
assert.throws(() => contact.buyerContactConsentSpec({ company: "X", email: "x@y.z" }, "2026-12-15T00:00:00Z", "staff_entry", false));

// Người mua chưa đồng ý: chờ xác nhận, nhà cung cấp chưa mở được, chưa ghi đồng ý thay người mua.
assert.equal(contact.awaitingBuyerConfirm(rfq), true);
assert.equal(rfq.specs.buyer_contact_consent_at, null, "Không ghi đồng ý thay người mua");
assert.equal(contact.openRevealConsented(rfq), false);
const confirmed = { ...rfq, specs: contact.buyerConfirmedSpecs(rfq.specs, "2026-12-26T00:00:00Z") };
assert.equal(contact.awaitingBuyerConfirm(confirmed), false, "Người mua xác nhận thì thành RFQ thường");
assert.equal(contact.openRevealConsented(confirmed), true);
assert.equal(confirmed.specs.buyer_contact_consent_at, "2026-12-26T00:00:00Z");
const verified = { ...rfq, specs: contact.staffVerifiedSpecs(rfq.specs, "staff@vexim.test", "2026-12-26T00:00:00Z") };
assert.equal(contact.awaitingBuyerConfirm(verified), false, "Nhân viên xác thực với người mua thì nhà cung cấp mở được");
assert.equal(contact.openRevealConsented(verified), true);
assert.equal(verified.specs.buyer_contact_consent_source, "staff_entry", "Không ghi thành người mua tự xác thực email");
assert.equal(boardDisplay.buyerCompanyCheck?.(verified)?.by ?? verified.specs.buyer_company_checked.by, "staff@vexim.test", "Có badge người mua đã được kiểm tra");
for (const file of ["app/(public)/buying-requests/page.tsx", "lib/i18n/portal/board.ts"]) assert.doesNotMatch(read(file), /sưu tầm|Collected by/, `${file}: RFQ Vexim nhập hiện như RFQ thường`);
// Tin từ sàn khác: bắt buộc link và ngày; luôn chờ xác nhận, kể cả khi ô đồng ý bị tích.
const site = { ...base, channel: "b2b_site", intake_note: "", source_url: "https://www.b2b.test/rfq/9?utm_source=x", source_posted_on: "2026-12-01", contact_agreed: true };
assert.match(staff.validateStaffRfq({ ...site, source_url: "" }), /link tin gốc/);
assert.match(staff.validateStaffRfq({ ...site, source_url: "javascript:alert(1)" }), /link tin gốc/);
assert.match(staff.validateStaffRfq({ ...site, source_posted_on: "" }), /ngày đăng/);
assert.match(staff.validateStaffRfq({ ...site, email: "" }), /email/, "Email luôn bắt buộc");
assert.match(staff.validateStaffRfq({ ...base, intake_note: "" }), /nguồn/);
assert.match(staff.validateStaffRfq({ ...base, product_name: "" }), /tên sản phẩm/);
assert.match(staff.validateStaffRfq({ ...base, product_text: "Cashew" }), /ít nhất 20/);
const siteStore = fakeStore();
const siteRfq = (await staff.createStaffRfq(siteStore, site, actor)).rfq;
assert.equal(contact.awaitingBuyerConfirm(siteRfq), true);
siteStore.listRfqs = async () => siteStore.state.rfqs;
assert.match((await staff.createStaffRfq(siteStore, { ...site, source_url: "http://b2b.test/rfq/9/" }, actor)).error, new RegExp(`đã được nhập ở ${siteRfq.code}`), "Một tin gốc chỉ nhập một lần");
const agreed = (await staff.createStaffRfq(fakeStore(), { ...base, contact_agreed: true }, actor)).rfq;
assert.equal(contact.awaitingBuyerConfirm(agreed), false, "Đã đồng ý trực tiếp thì không cần xác nhận lại");
// Cửa mở RFQ, email mời và bài công khai đều tôn trọng dấu chờ xác nhận.
for (const file of ["app/supplier/portal/board/actions.ts", "lib/db/local.ts", "lib/rfq/instant-alert.ts", "lib/rfq/board-feed.ts", "lib/rfq/buyer-notify.ts"]) {
  assert.match(read(file), /awaitingBuyerConfirm\(rfq\)/, `${file} phải chặn khi người mua chưa xác nhận`);
}
assert.match(read("lib/rfq/board-mail.ts"), /!post\.awaiting_buyer/);
assert.match(read("app/(public)/buying-requests/page.tsx"), /post\.awaiting_buyer/);

// Bảng yêu cầu: mọi RFQ chung đủ điều kiện; bản nháp không có tên công ty / người liên hệ
assert.equal(board.rfqBoardEligible(rfq), true);
const draft = board.draftBoardPost(rfq, "cashew");
assert.doesNotMatch(JSON.stringify(draft), /Hamburg Foods|Anna|staff_intake|Gulfood|trade_fair|staff@vexim/, "Bản nháp ẩn danh, không có nguồn nội bộ");
assert.doesNotMatch(read("lib/rfq/staff-create.ts"), /board_opt_in/, "Không còn ô chọn đăng bảng");

// Người mua đã có trong CRM: giữ nguyên hồ sơ
const existing = { id: "b-old", email: "anna@hamburgfoods.de", company: "Old name", source: "rfq_form" };
const store2 = fakeStore(existing);
const second = await staff.createStaffRfq(store2, { ...base, company: "New name" }, actor);
assert.equal(second.buyer.id, "b-old");
assert.equal(store2.state.buyers.length, 1);
assert.equal(store2.state.buyers[0].company, "Old name", "Không ghi đè hồ sơ người mua");
assert.equal(store2.state.buyers[0].phone, "+49 40 1234", "Ô liên hệ còn trống thì điền từ RFQ");
const typed = await staff.createStaffRfq(fakeStore(), { ...base, website: "hamburgfoods.de", business_type: "Wholesaler" }, actor);
assert.equal(typed.buyer.website, "hamburgfoods.de");
assert.equal(typed.buyer.business_type, "Wholesaler");
assert.equal(typed.rfq.specs.buyer_contact.business_type, "Wholesaler");

// Sửa số lượng RFQ nhân viên nhập nhầm
const edit = load("lib/rfq/quantity-edit.ts", { "@/lib/rfq/board": board, "@/lib/rfq/staff-intake": intake });
const wrong = { ...rfq, quantity: 500, unit: "MT", product_text: letter.product_text };
assert.equal(edit.rfqQuantityLock(wrong, []), null);
assert.equal(edit.rfqQuantityLock({ ...wrong, specs: {} }, []), "buyer_entered", "Không sửa thay RFQ người mua tự gửi");
assert.equal(edit.rfqQuantityLock(wrong, [{ id: "m-1" }]), "claimed", "Có nhà cung cấp nhận chỗ thì khoá");
assert.equal(edit.rfqQuantityLock({ ...wrong, status: "won" }, []), "closed");
assert.equal(edit.parseRfqQuantity(wrong, "500", "kg").unit, "kg");
assert.equal(edit.parseRfqQuantity(wrong, "500", "MT").error, "conflict");
for (const bad of ["", "0", "-1", "abc"]) assert.equal(edit.parseRfqQuantity(wrong, bad, "kg").error, "invalid");
assert.equal(edit.parseRfqQuantity(wrong, "5", "carton").error, "invalid");
assert.equal(edit.nextBoardQuantityLabel(wrong, { quantity_label: "Trên 500 MT" }, { quantity: 500, unit: "kg" }), "Dưới 1 MT");
assert.equal(edit.nextBoardQuantityLabel(wrong, { quantity_label: "2 container" }, { quantity: 500, unit: "kg" }), null, "Giữ khoảng nhân viên tự viết");
assert.equal(edit.nextBoardQuantityLabel(wrong, null, { quantity: 500, unit: "kg" }), null);
assert.equal(edit.isSameQuantityText("15.876 MT", { quantity: 15.88, unit: "MT" }), true);
assert.equal(edit.isSameQuantityText("15 MT", { quantity: 5, unit: "MT" }), false, "Hồ sơ ghi số của RFQ khác thì giữ nguyên");
const quantityAction = read("app/crm/rfqs/[id]/quantity-action.ts");
assert.match(quantityAction, /guard\("rfq\.manage"\)/);
assert.match(quantityAction, /assertStaffMayProcessRfq/);
assert.match(quantityAction, /rfqQuantityLock\(rfq, await store\.listRfqMatches/, "Kiểm tra khoá ở server");

// Nguồn nội bộ không có trong dữ liệu gửi nhà cung cấp (Supabase và kho local)
const supabase = read("lib/db/supabase.ts");
const projection = supabase.slice(supabase.indexOf("async listSupplierRfqInvitations"), supabase.indexOf("async listSupplierRfqInvitations") + 3000);
assert.ok(projection.includes("specs->>grade") && !projection.includes("staff_intake") && !/specs[,)]/.test(projection), "Phép chiếu Supabase liệt kê từng trường, không có nguồn nội bộ");
const local = read("lib/db/local.ts");
const localProjection = local.slice(local.indexOf("async listSupplierRfqInvitations"), local.indexOf("async listSupplierRfqInvitations") + 3500);
assert.ok(!localProjection.includes("staff_intake") && !/\.\.\.specs|\.\.\.r\.specs/.test(localProjection), "Kho local không trải toàn bộ specs");
for (const file of ["lib/rfq/board.ts", "lib/rfq/board-feed.ts", "lib/rfq/board-mail.ts", "app/(public)/buying-requests/page.tsx", "lib/email/rfq.ts"]) {
  if (fs.existsSync(new URL(`../${file}`, import.meta.url))) assert.doesNotMatch(read(file), /staff_intake|staff_entry/, `${file} không đọc nguồn nội bộ`);
}
for (const dir of ["app/supplier", "lib/supplier-portal"]) {
  for (const f of fs.readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true })) {
    if (/\.(ts|tsx)$/.test(f)) assert.doesNotMatch(read(`${dir}/${f}`), /staff_intake|staffIntake|STAFF_INTAKE|staff_entry/, `${dir}/${f} không đọc nguồn nội bộ`);
  }
}

// CRM: nút Tạo RFQ chỉ cho người có quyền quản lý; trang chi tiết hiện nguồn nội bộ
const sourcingPage = read("app/crm/sourcing/page.tsx");
assert.match(sourcingPage, /\{manage && <Link href="\/crm\/sourcing\/new"/);
assert.match(read("app/crm/sourcing/new/page.tsx"), /requirePagePermission\("rfq\.manage"/);
assert.match(read("app/crm/sourcing/new/actions.ts"), /guard\("rfq\.manage"\)/);
assert.match(read("app/crm/rfqs/[id]/page.tsx"), /staffIntakeOf\(rfq\)/);
assert.doesNotMatch(read("app/crm/sourcing/new/staff-rfq-form.tsx"), /staff-create/, "Form trình duyệt chỉ import hằng số");

console.log("Staff-created RFQ checks passed.");

#!/usr/bin/env node
/**
 * Kiểm tra logic nhập sản phẩm từ Excel: sinh mẫu theo danh mục, đọc file,
 * kiểm lỗi theo dòng và chuyển dòng hợp lệ thành dữ liệu sản phẩm nháp.
 * Chạy: node --experimental-strip-types --no-warnings scripts/check-product-excel-import.mjs
 */
import assert from "node:assert/strict";
import * as XLSX from "xlsx";

import { productImportMessages } from "../lib/i18n/portal/product-import.ts";
import { preparedByVexim, productStage } from "../lib/supplier-portal/product-view.ts";
import { buildTemplateWorkbook, FIXED_COLUMNS, flagExistingProducts, parseImportWorkbook, rowToProductRaw, SUPPLIER_IMPORT, workbookToBuffer } from "../lib/products/excel-import.ts";

const categoryFields = [
  { key: "grade", label: "Grade", type: "select", options: ["W240", "W320", "W450"], filterable: true },
  { key: "origin_note", label: "Ghi chú xuất xứ", type: "text", options: [] },
];

// 1. File mẫu có đủ cột cố định và cột thuộc tính sinh theo danh mục.
const template = buildTemplateWorkbook(categoryFields);
assert.deepEqual(template.SheetNames, ["Sản phẩm", "Hướng dẫn", "Ví dụ"]);
const headers = XLSX.utils.sheet_to_json(template.Sheets["Sản phẩm"], { header: 1 })[0];
assert.ok(headers.includes("Tên sản phẩm"), "thiếu cột tên");
assert.ok(headers.includes("Grade [grade]"), "thiếu cột thuộc tính grade");
assert.ok(headers.includes("Ghi chú xuất xứ [origin_note]"), "thiếu cột thuộc tính text");

// 2. Đọc file điền sẵn: một dòng đúng, ba dòng lỗi khác nhau.
const wb = XLSX.utils.book_new();
const rows = [
  headers,
  ["Hạt điều W320", "Mô tả", "W320", "5 MT", "MT", "30", "Thùng 50lb", "200 MT/tháng", "Có", "Không", "Có", "HACCP", "Cát Lái", "1.250,50", "", "w320", "Bình Phước"],
  ["", "Thiếu tên", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["Hạt điều lỗi grade", "", "", "", "", "ba mươi", "", "", "Có lẽ", "", "", "", "", "abc", "", "W999", ""],
  ["Hạt điều W320", "Trùng tên dòng 2", "", "", "", "", "", "", "", "", "", "", "", "", "", "W240", ""],
];
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Sản phẩm");
const parsed = parseImportWorkbook(workbookToBuffer(wb), categoryFields);
assert.equal(parsed.fatalError, null);
assert.equal(parsed.rows.length, 4);

const [ok, noName, bad, dup] = parsed.rows;
assert.deepEqual(ok.errors, []);
assert.equal(ok.productAttributes.grade, "W320"); // viết thường vẫn khớp giá trị chuẩn
assert.ok(noName.errors.some((e) => e.includes("Thiếu tên")));
assert.ok(bad.errors.some((e) => e.includes("Thời gian giao hàng")));
assert.ok(bad.errors.some((e) => e.includes("Giá tham khảo")));
assert.ok(bad.errors.some((e) => e.includes("OEM")));
assert.ok(bad.errors.some((e) => e.includes("W999")));
assert.ok(dup.warnings.some((w) => w.includes("Trùng tên")));

// 3. Dòng hợp lệ chuyển thành dữ liệu sản phẩm đúng định dạng.
const raw = rowToProductRaw(ok, "sup-1", "cashew");
assert.equal(raw.supplier_id, "sup-1");
assert.equal(raw.category, "cashew");
assert.equal(raw.lead_time_days, 30);
assert.equal(raw.ref_price, 1250.5);
assert.equal(raw.currency, "USD");
assert.equal(raw.price_valid_until, undefined, "không còn hạn giá");
assert.deepEqual(raw.product_attributes, { grade: "W320", origin_note: "Bình Phước" });

// 4. File không đúng mẫu phải chờ ghép cột thay vì nhập bừa.
const junk = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(junk, XLSX.utils.aoa_to_sheet([["Cột lạ"], ["x"]]), "Sheet1");
const badFile = parseImportWorkbook(workbookToBuffer(junk), categoryFields);
assert.equal(badFile.needsMapping, true);
assert.equal(badFile.rows.length, 0);
assert.deepEqual(badFile.mapping, {});

// 5. Giá, số ngày và tiền tệ không được đọc sai âm thầm.
const sheetOf = (items) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([FIXED_COLUMNS.map((c) => c.header),
    ...items.map((item) => FIXED_COLUMNS.map((c) => item[c.key] ?? ""))]), "Sản phẩm");
  return parseImportWorkbook(workbookToBuffer(book), []).rows;
};
const one = (item) => sheetOf([{ name: "SP", ...item }])[0];
assert.equal(one({ ref_price: 1.125 }).price, 1.125, "ô số 1.125 không được thành 1125");
assert.equal(one({ ref_price: "1.250" }).price, 1250);
assert.equal(one({ ref_price: "1.250" }).warnings.length, 1, "chuỗi mơ hồ phải có cảnh báo");
for (const bad of ["1000-1200", "-5", "1250/MT", -5]) assert.equal(one({ ref_price: bad }).errors.length, 1, `giá ${bad} phải báo lỗi`);
assert.equal(one({ lead_time_days: 30 }).leadTimeDays, 30);
assert.equal(one({ lead_time_days: "30 ngày" }).leadTimeDays, 30);
for (const bad of ["30-45 ngày", "4 tuần", 14.5, 400, 0]) assert.equal(one({ lead_time_days: bad }).errors.length, 1, `thời gian ${bad} phải báo lỗi`);
assert.equal(one({ ref_price: 5, currency: "usd" }).currency, "USD");
assert.equal(one({ ref_price: 5, currency: "USD/kg" }).errors.length, 1, "CSDL chỉ nhận mã tiền tệ chuẩn");

// 6. Nhập lại cùng file không tạo bản trùng; khác grade thì vẫn nhập được.
const again = parseImportWorkbook(workbookToBuffer(wb), categoryFields).rows;
flagExistingProducts(again, [{ name: "hạt điều w320", spec: "W320", specs: { grade: "W320", origin_note: "Bình Phước" } }], categoryFields);
assert.ok(again[0].errors.some((e) => e.includes("Đã có sản phẩm này")));
assert.deepEqual(again[3].errors, []);
assert.ok(again[3].warnings.some((w) => w.includes("cùng tên")));

// 7. Bảng riêng của nhà cung cấp: có dòng tên công ty ở trên, tên cột khác mẫu, cột lạ.
const own = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(own, XLSX.utils.aoa_to_sheet([["Ghi chú nội bộ"]]), "Bìa");
XLSX.utils.book_append_sheet(own, XLSX.utils.aoa_to_sheet([
  ["CÔNG TY TNHH ĐIỀU BÌNH PHƯỚC"], [],
  ["STT", "Tên hàng", "Grade", "Quy cách đóng gói", "Giá FOB (VND)", "Thời gian giao", "Mã nội bộ"],
  [1, "Hạt điều A", "w240", "Thùng 50lb", 150000, 20, "X1"],
  [2, "", "", "", "", "", ""],
  [3, "Hạt điều B", "W320", "Bao 25kg", 140000, 25, "X2"],
]), "Bảng giá");
const ownBytes = workbookToBuffer(own);
const suggested = parseImportWorkbook(ownBytes, categoryFields);
assert.equal(suggested.needsMapping, true);
assert.equal(suggested.sheetName, "Bảng giá");
assert.deepEqual(suggested.mapping, { name: 1, packaging: 3, lead_time_days: 5, ref_price: 4, "attr:grade": 2 });
assert.ok(suggested.columns.some((c) => c.header === "Mã nội bộ"), "cột chưa ghép vẫn phải hiện ra");
const mapped = parseImportWorkbook(ownBytes, categoryFields, suggested.mapping);
assert.equal(mapped.fatalError, null);
assert.deepEqual(mapped.rows.map((r) => [r.rowNumber, r.name, r.price, r.currency, r.leadTimeDays, r.productAttributes.grade, r.errors.length]),
  [[4, "Hạt điều A", 150000, "VND", 20, "W240", 0], [6, "Hạt điều B", 140000, "VND", 25, "W320", 0]]);
for (const bad of [{ packaging: 3 }, { name: 1, spec: 1 }, { name: 99 }, { name: 1, supplier_id: 2 }, []]) {
  assert.ok(parseImportWorkbook(ownBytes, categoryFields, bad).fatalError, `phải từ chối ${JSON.stringify(bad)}`);
}

// 8. File của nhà cung cấp: không có cột giá, MOQ, chứng nhận; giới hạn theo form nhập tay của họ.
const supplierBook = buildTemplateWorkbook(categoryFields, SUPPLIER_IMPORT);
const supplierHeaders = XLSX.utils.sheet_to_json(supplierBook.Sheets["Sản phẩm"], { header: 1 })[0];
for (const header of ["Giá tham khảo", "Tiền tệ", "MOQ", "Đơn vị tính", "Chứng nhận (tự khai)"]) assert.ok(!supplierHeaders.includes(header), `file nhà cung cấp không có cột ${header}`);
XLSX.utils.sheet_add_aoa(supplierBook.Sheets["Sản phẩm"], [["Hạt điều W320", "", "W320"], ["ab", "", "x"], ["x".repeat(181), "", "x"], ["Chưa mô tả"]], { origin: 1 });
const en = { profile: SUPPLIER_IMPORT, copy: productImportMessages.en };
const supplierRows = parseImportWorkbook(workbookToBuffer(supplierBook), categoryFields, undefined, en);
assert.equal(supplierRows.needsMapping, false);
assert.deepEqual(supplierRows.rows.map((r) => [r.errors.length, r.warnings.length]), [[0, 0], [1, 0], [1, 0], [0, 1]]);
assert.equal(supplierRows.rows[1].errors[0], productImportMessages.en.issues.shortName, "cổng tiếng Anh báo lỗi bằng tiếng Anh");
const withPrice = parseImportWorkbook(ownBytes, categoryFields, undefined, en);
assert.deepEqual(withPrice.mapping, { name: 1, packaging: 3, lead_time_days: 5, "attr:grade": 2 }, "cột giá hiện là Không nhập");
assert.ok(parseImportWorkbook(ownBytes, categoryFields, { name: 1, ref_price: 4 }, en).fatalError, "không nhận giá gửi kèm từ trình duyệt");

// 9. Sản phẩm nhân viên nhập mà chưa đăng: CSDL ghi "approved" nhưng cổng nhà cung cấp coi là nháp.
const staffDraft = { supplier_review_status: "approved", ready_for_buyer: false, supplier_originated: false, supplier_category_proposal: null };
assert.equal(preparedByVexim(staffDraft), true);
assert.equal(productStage(staffDraft), "draft");
assert.equal(productStage({ ...staffDraft, ready_for_buyer: true }), "approved");
assert.equal(productStage({ ...staffDraft, supplier_originated: true }), "approved", "sản phẩm của nhà cung cấp đã duyệt, chờ đăng giữ nguyên");

console.log("ĐẠT: mẫu theo danh mục, kiểm lỗi theo dòng và chuyển dữ liệu nháp đều đúng.");

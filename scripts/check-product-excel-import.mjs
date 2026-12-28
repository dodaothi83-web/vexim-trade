#!/usr/bin/env node
/**
 * Kiểm tra logic nhập sản phẩm từ Excel: sinh mẫu theo danh mục, đọc file,
 * kiểm lỗi theo dòng và chuyển dòng hợp lệ thành dữ liệu sản phẩm nháp.
 * Chạy: node --experimental-strip-types --no-warnings scripts/check-product-excel-import.mjs
 */
import assert from "node:assert/strict";
import * as XLSX from "xlsx";

import { buildTemplateWorkbook, FIXED_COLUMNS, flagExistingProducts, parseImportWorkbook, rowToProductRaw, workbookToBuffer } from "../lib/products/excel-import.ts";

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

// 4. File không đúng mẫu phải báo lỗi chung thay vì nhập bừa.
const junk = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(junk, XLSX.utils.aoa_to_sheet([["Cột lạ"], ["x"]]), "Sheet1");
const badFile = parseImportWorkbook(workbookToBuffer(junk), categoryFields);
assert.ok(badFile.fatalError && badFile.fatalError.includes("Tên sản phẩm"));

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
assert.ok(again[0].errors.some((e) => e.includes("đã có sản phẩm này")));
assert.deepEqual(again[3].errors, []);
assert.ok(again[3].warnings.some((w) => w.includes("cùng tên")));

console.log("ĐẠT: mẫu theo danh mục, kiểm lỗi theo dòng và chuyển dữ liệu nháp đều đúng.");

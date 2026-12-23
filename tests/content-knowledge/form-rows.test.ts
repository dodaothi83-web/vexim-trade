import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRows, SPEC_FIELDS, SOURCE_FIELDS, productFieldSummary, summarizeChanges, valuesFromPayload, payloadFromValues } from "@/lib/content-knowledge/admin-view";
import { EMPTY_PAYLOAD } from "@/lib/content-knowledge/schema";

test("parseRows đọc hàng theo chỉ số, bỏ hàng trống, không trùng mã", () => {
  const entries: [string, string][] = [
    ["spec__2__name", "Đường kính sợi"], ["spec__2__unit", "mm"],
    ["spec__0__name", ""], // hàng trống hoàn toàn
    ["spec__5__name", "Độ bền"], ["spec__5__id", "dup"], ["spec__6__name", "Khác"], ["spec__6__id", "dup"],
    ["other__1__name", "bỏ qua"], ["spec__1__bogus", "bỏ qua trường lạ"],
  ];
  const rows = parseRows(entries, "spec", SPEC_FIELDS);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].name, "Đường kính sợi");
  assert.equal(rows[0].id, "spec-1");
  assert.equal(rows[1].id, "dup");
  assert.equal(rows[2].id, "dup-x", "mã trùng được tách ra, không ghi đè");
  assert.equal(rows.some((r) => "bogus" in r), false);
});

test("parseRows: trường không nằm trong danh sách bị loại (không nhận khóa do client tự đặt)", () => {
  const rows = parseRows([["src__0__title", "Tài liệu"], ["src__0__verification", "verified"], ["src__0__payload", "x"]], "src", SOURCE_FIELDS);
  assert.equal(rows[0].verification, "verified", "giá trị đến từ form, máy chủ vẫn kiểm lại ở workflow");
  assert.equal("payload" in rows[0], false);
});

test("Thông số sản phẩm có sẵn được hiển thị đúng kiểu, không đổi dữ liệu catalog", () => {
  const out = productFieldSummary([
    { key: "grade", label: "Grade", type: "select", options: ["W320", "W240"] },
    { key: "moisture", label: "Độ ẩm", type: "text", options: [], supplier_added: true },
  ]);
  assert.deepEqual(out.map((x) => [x.key, x.typeLabel, x.optionCount, x.supplierAdded]), [
    ["grade", "Danh sách lựa chọn", 2, false],
    ["moisture", "Văn bản", 0, true],
  ]);
});

test("Lưu rồi đọc lại nhóm hàng không mất dữ liệu; thiếu nhóm trên form thì giữ nguyên", () => {
  const base = { ...EMPTY_PAYLOAD, knowledge_specs: [{ id: "k1", name: "Thông số", name_en: "", description: "", unit: "mm", buyer_meaning: "", how_to_check: "", risk_if_unmet: "", source_ids: ["s1"], reviewed_on: "2026-12-01" }] };
  const v = valuesFromPayload(base);
  const kept = payloadFromValues(base, { ...v, specs: undefined });
  assert.equal(kept.ok, true);
  if (kept.ok) assert.equal(kept.payload.knowledge_specs[0].name, "Thông số");
  const back = payloadFromValues(base, v);
  assert.equal(back.ok, true);
  if (back.ok) assert.deepEqual(back.payload.knowledge_specs, base.knowledge_specs);
});

test("Tóm tắt thay đổi chính giữa hai phiên bản: chỉ đếm, không lộ mã", () => {
  const a = { ...EMPTY_PAYLOAD, buyer_questions: ["Q1", "Q2"], industry_overview: "Cũ" };
  const b = { ...EMPTY_PAYLOAD, buyer_questions: ["Q2", "Q3", "Q4"], industry_overview: "Mới" };
  const s = summarizeChanges(a, b);
  assert.equal(s.overviewChanged, true);
  assert.deepEqual(s.sections, [{ label: "Câu hỏi người mua nên đặt ra", added: 2, removed: 1 }]);
  const text = JSON.stringify(s);
  assert.equal(/[a-f0-9]{16,}|spec-|src-/.test(text), false);
});

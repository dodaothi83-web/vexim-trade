import { test } from "node:test";
import assert from "node:assert/strict";
import { specLinks, linkableFields } from "@/lib/content-knowledge/spec-links";
import { payloadFromValues, valuesFromPayload, LIST_FIELDS } from "@/lib/content-knowledge/admin-view";
import { EMPTY_PAYLOAD, type CategoryKnowledgePayload, type KnowledgeSpec } from "@/lib/content-knowledge/schema";

/**
 * A3 — thông số động gắn với product_field. Kiểm trên trường hợp thật: đổi tên, xóa, nhà cung cấp thêm,
 * thông số bổ sung, lưu lại từ form. Không ghi vào product_fields.
 */

const spec = (id: string, field_key: string | null, over: Partial<KnowledgeSpec> = {}): KnowledgeSpec => ({
  id, name: `Thông số ${id}`, name_en: "", description: "Mô tả", unit: "gsm", buyer_meaning: "Ý nghĩa", how_to_check: "Cách kiểm",
  risk_if_unmet: "Rủi ro", source_ids: [], reviewed_on: null, field_key, impact: "Tác động", supplier_questions: ["Hỏi gì?"], scope: "Phạm vi",
  ...over,
} as KnowledgeSpec);

test("Liên kết theo khóa ổn định: đổi tên trường vẫn liên kết, nhãn lấy từ catalog hiện tại", () => {
  const fields = [{ key: "paper_gsm", label: "Định lượng giấy (đã đổi tên)", type: "text" }];
  const [link] = specLinks([spec("gsm", "paper_gsm")], fields);
  assert.equal(link.state, "linked");
  assert.equal(link.fieldLabel, "Định lượng giấy (đã đổi tên)");
});

test("Xóa trường sản phẩm: kiến thức vẫn còn, trạng thái là thiếu trường và có hướng xử lý", () => {
  const [link] = specLinks([spec("gsm", "paper_gsm")], []);
  assert.equal(link.state, "missing_field");
  assert.match(link.message, /Kiến thức vẫn được giữ/);
});

test("Trường do nhà cung cấp thêm không phải trường chính thức: không liên kết được, kiến thức không mất", () => {
  const fields = [{ key: "supplier_gsm", label: "GSM NCC", type: "text", supplier_added: true }];
  const [link] = specLinks([spec("gsm", "supplier_gsm")], fields);
  assert.equal(link.state, "missing_field");
  assert.equal(linkableFields(fields).length, 0);
});

test("Thông số bổ sung (không khóa) là trạng thái riêng, không cảnh báo", () => {
  const [link] = specLinks([spec("custom", null)], [{ key: "paper_gsm", label: "GSM", type: "text" }]);
  assert.equal(link.state, "unlinked");
});

test("Liên kết và thuộc tính mới không đổi hash của payload cũ (khóa tùy chọn)", async () => {
  const { contentHash } = await import("@/lib/content-knowledge/workflow");
  const legacy = { ...EMPTY_PAYLOAD, industry_overview: "Tổng quan mẫu", terminology: [{ term: "A", definition: "B", protected: false }] };
  assert.equal(contentHash(legacy as CategoryKnowledgePayload), "1076abfaeb3f660e2db719f6fb4f9e59a01aefef4febdad3ae04e55e5f4c34dc");
});

test("Vòng lưu từ form: liên kết, mô tả và câu hỏi NCC được giữ; trường đã mất không bị xóa âm thầm", () => {
  const current = { ...EMPTY_PAYLOAD, knowledge_specs: [spec("gsm", "paper_gsm"), spec("missing", "field_da_xoa")] } as CategoryKnowledgePayload;
  const values = valuesFromPayload(current);
  assert.equal(values.specs?.[1].field_key, "field_da_xoa", "form phải mang đúng khóa đã mất để không bị mất liên kết");
  const built = payloadFromValues(current, {
    industry_overview: "", terminology: "", lists: Object.fromEntries(LIST_FIELDS.map((f) => [f.key, ""])) as never,
    specs: values.specs,
  });
  assert.ok(built.ok, built.ok ? "" : built.errors.join(" | "));
  const [a, b] = built.payload.knowledge_specs;
  assert.equal(a.field_key, "paper_gsm");
  assert.equal(b.field_key, "field_da_xoa", "kiến thức của trường đã mất vẫn được giữ");
  assert.deepEqual(a.supplier_questions, ["Hỏi gì?"]);
  assert.equal(a.impact, "Tác động");
  assert.equal(a.scope, "Phạm vi");
});

test("Chọn 'không liên kết' trên form: thông số trở thành bổ sung, không xóa dòng", () => {
  const current = { ...EMPTY_PAYLOAD, knowledge_specs: [spec("gsm", "paper_gsm")] } as CategoryKnowledgePayload;
  const built = payloadFromValues(current, {
    industry_overview: "", terminology: "", lists: Object.fromEntries(LIST_FIELDS.map((f) => [f.key, ""])) as never,
    specs: [{ id: "gsm", name: "Thông số gsm", field_key: "", unit: "gsm" }],
  });
  assert.ok(built.ok);
  assert.equal(built.payload.knowledge_specs.length, 1);
  assert.ok(!built.payload.knowledge_specs[0].field_key, "không còn khóa liên kết");
  assert.equal(specLinks(built.payload.knowledge_specs, [])[0].state, "unlinked");
});

import { test } from "node:test";
import assert from "node:assert/strict";

import { parseManualTopic } from "@/lib/content-opportunities/topic-input";

const known = new Set(["raw-cashew-kernels", "black-pepper"]);

test("Thêm chủ đề thủ công: hợp lệ, tự phân loại mục đích", () => {
  const r = parseManualTopic({ query: "W320 cashew MOQ Vietnam", categorySlug: "raw-cashew-kernels", intent: "auto", format: "guide", buyerQuestion: "Can I place a trial order?" }, known);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.intent, "PURCHASE_PREPARATION");
    assert.equal(r.value.categorySlug, "raw-cashew-kernels");
  }
});

test("Từ khóa quá ngắn hoặc trống: báo lỗi có việc cần làm", () => {
  const r = parseManualTopic({ query: "ab" }, known);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0], /ít nhất 3 ký tự/);
});

test("Ngành hàng không có trong danh mục đã xuất bản: từ chối", () => {
  const r = parseManualTopic({ query: "star anise grades", categorySlug: "khong-co" }, known);
  assert.equal(r.ok, false);
});

test("Mục đích hoặc định dạng lạ: từ chối, không tự đoán", () => {
  assert.equal(parseManualTopic({ query: "black pepper", intent: "KEYWORD_VOLUME" }, known).ok, false);
  assert.equal(parseManualTopic({ query: "black pepper", format: "video" }, known).ok, false);
});

test("Chuỗi quá dài bị từ chối; khoảng trắng được gọn lại", () => {
  const long = parseManualTopic({ query: "x".repeat(200) }, known);
  assert.equal(long.ok, false);
  const spaced = parseManualTopic({ query: "  black   pepper   ASTA " }, known);
  assert.equal(spaced.ok, true);
  if (spaced.ok) assert.equal(spaced.value.query, "black pepper ASTA");
});

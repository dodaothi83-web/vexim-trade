import { test } from "node:test";
import assert from "node:assert/strict";

import { assessFreshness, FRESHNESS_POLICY } from "@/lib/content-opportunities/freshness";

const NOW = new Date("2026-12-18T00:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

test("Chính sách đúng giá trị đề xuất", () => {
  assert.equal(FRESHNESS_POLICY.market_price.reviewAfterDays, 7);
  assert.equal(FRESHNESS_POLICY.moq.reviewAfterDays, 30);
  assert.equal(FRESHNESS_POLICY.lead_time.reviewAfterDays, 30);
  assert.equal(FRESHNESS_POLICY.product_spec.reviewAfterDays, 60);
  assert.equal(FRESHNESS_POLICY.supplier_info.reviewAfterDays, 30);
  assert.equal(FRESHNESS_POLICY.harvest_calendar.reviewAfterDays, 180);
  assert.equal(FRESHNESS_POLICY.technical_knowledge.reviewAfterDays, 365);
});

test("Giá thị trường 10 ngày trước: đến hạn kiểm tra lại và chặn khẳng định cốt lõi", () => {
  const r = assessFreshness({ kind: "market_price", retrievedAt: daysAgo(10), now: NOW });
  assert.equal(r.state, "review_due");
  assert.equal(r.blocksCoreClaim, true);
});

test("Thông số sản phẩm 30 ngày trước: còn hiệu lực, không chặn", () => {
  const r = assessFreshness({ kind: "product_spec", retrievedAt: daysAgo(30), now: NOW });
  assert.equal(r.state, "current");
  assert.equal(r.blocksCoreClaim, false);
});

test("Đến hạn kiểm tra lại không đồng nghĩa sai: ghi rõ trong ghi chú", () => {
  const r = assessFreshness({ kind: "technical_knowledge", retrievedAt: daysAgo(400), now: NOW });
  assert.equal(r.state, "review_due");
  assert.equal(r.blocksCoreClaim, false);
  assert.match(r.note, /Chưa có nghĩa là sai/);
});

test("Ngày nguồn cập nhật ưu tiên hơn ngày truy xuất", () => {
  const r = assessFreshness({ kind: "moq", retrievedAt: daysAgo(2), sourceUpdatedAt: daysAgo(45), now: NOW });
  assert.equal(r.state, "review_due");
});

test("Chứng nhận đã hết hạn: expired và chặn", () => {
  const r = assessFreshness({ kind: "certificate", retrievedAt: daysAgo(5), expiresAt: daysAgo(1), now: NOW });
  assert.equal(r.state, "expired");
  assert.equal(r.blocksCoreClaim, true);
});

test("Chứng nhận còn hạn: không chặn", () => {
  const future = new Date(NOW.getTime() + 90 * 86_400_000).toISOString();
  const r = assessFreshness({ kind: "certificate", retrievedAt: daysAgo(5), expiresAt: future, now: NOW });
  assert.equal(r.state, "current");
  assert.equal(r.blocksCoreClaim, false);
});

test("Quy định: luôn đối chiếu trước khi xuất bản", () => {
  const r = assessFreshness({ kind: "regulation", retrievedAt: daysAgo(1), now: NOW });
  assert.equal(r.state, "review_before_publish");
  assert.equal(r.blocksCoreClaim, true);
});

test("Thiếu ngày nguồn với thông tin thương mại: không đoán, báo cần xác định ngày", () => {
  const r = assessFreshness({ kind: "lead_time", retrievedAt: "không phải ngày", now: NOW });
  assert.equal(r.state, "unknown_date");
  assert.equal(r.blocksCoreClaim, true);
});

test("Giá thị trường trong 7 ngày: còn hiệu lực nhưng vẫn đối chiếu lại trước khi xuất bản", () => {
  const r = assessFreshness({ kind: "market_price", retrievedAt: daysAgo(3), now: NOW });
  assert.equal(r.state, "current");
  assert.equal(r.blocksCoreClaim, false);
});

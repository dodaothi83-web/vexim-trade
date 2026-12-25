import { test } from "node:test";
import assert from "node:assert/strict";
import { applyDepthCaps, assessDepth, DEPTH_PROFILES } from "@/lib/content-studio/depth";
import type { Scores } from "@/lib/content-studio/editorial-rules";

const GENERIC = "Hemp fibre is a natural plant fibre used in many textiles. It is strong and breathable.";
const DEEP = `Before you decide on a trial order, compare each supplier on the same spec: 250 gsm, 1.5 m width, 500 m per lot.
MOQ is 1,000 pcs per SKU and lead time is 35 days FOB. Freight and printing are extra.
Risk: a shortfall of 200 pcs x 3 lots = 600 pcs delays the shipment.
Ask each supplier: what is the moisture level? Can you confirm the carton size?
Next step: send the shortlist to your buyer and confirm the sample approval.`;
const ALL_TWO: Scores = { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 2, practical_value: 2, reading_experience: 2 };

test("nội dung định nghĩa chung dưới ngưỡng của fallback", () => {
  assert.equal(assessDepth(GENERIC, null).shallow, true);
});

test("nội dung có bối cảnh mua hàng đạt fallback", () => {
  assert.equal(assessDepth(DEEP, null).shallow, false);
});

test("ngưỡng theo mục đích: cùng một văn bản, mục đích khác có kết quả khác", () => {
  // Văn bản có ba tín hiệu: đủ cho so sánh (ngưỡng 3) nhưng thiếu cho chuẩn bị mua hàng (ngưỡng 4).
  const text = "Compare each supplier on the same spec: 250 gsm, 1.5 m width. MOQ is 1,000 pcs per SKU.";
  const comparison = assessDepth(text, "PRODUCT_COMPARISON");
  const purchase = assessDepth(text, "PURCHASE_PREPARATION");
  assert.equal(comparison.shallow, false, `present=${comparison.present.join(",")}`);
  assert.equal(purchase.shallow, true);
  assert.equal(purchase.minimum, DEPTH_PROFILES.PURCHASE_PREPARATION.minimum);
});

test("intent không hợp lệ hoặc thiếu dùng fallback B2B chung", () => {
  const a = assessDepth(DEEP, "NOT_A_REAL_INTENT" as never);
  const b = assessDepth(DEEP, null);
  assert.equal(a.profile, "FALLBACK");
  assert.equal(a.minimum, b.minimum);
  assert.equal(a.shallow, b.shallow);
});

test("nội dung chung bị hạ các tiêu chí chiều sâu xuống tối đa 1, tiêu chí bằng chứng giữ nguyên", () => {
  const out = applyDepthCaps({ ...ALL_TWO }, GENERIC, null);
  assert.equal(out.scores.buyer_decision, 1);
  assert.equal(out.scores.practical_value, 1);
  assert.equal(out.scores.industry_knowledge, 1);
  assert.equal(out.scores.evidence_quality, 2);
  assert.equal(out.scores.reading_experience, 2);
  assert.deepEqual(out.capped.sort(), ["buyer_decision", "industry_knowledge", "practical_value"]);
  assert.ok(out.hintsVi.length > 0);
  assert.ok(out.hintsVi.every((h) => /[À-ỹ]/.test(h)), "gợi ý phải là tiếng Việt");
});

test("cap không bao giờ tăng điểm và giữ điểm 0", () => {
  const out = applyDepthCaps({ buyer_decision: 0, evidence_quality: 0, industry_knowledge: 0, practical_value: 1, reading_experience: 0 }, GENERIC, null);
  assert.equal(out.scores.buyer_decision, 0);
  assert.equal(out.scores.practical_value, 1);
  assert.deepEqual(out.capped, []);
});

test("nội dung đủ chiều sâu không bị hạ điểm", () => {
  const out = applyDepthCaps({ ...ALL_TWO }, DEEP, null);
  assert.deepEqual(out.capped, []);
  assert.equal(out.scores.buyer_decision, 2);
});

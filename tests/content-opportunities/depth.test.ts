import { test } from "node:test";
import assert from "node:assert/strict";
import { applyDepthCaps, depthReport, DEPTH_MIN_SIGNALS } from "@/lib/content-studio/depth";

const GENERIC = "Hemp fibre is a natural plant fibre used in many textiles. It is strong and breathable.";
const DEEP = `Before you commit to a trial order, decide whether the spec fits your procurement plan.
Compare each supplier on the same spec: 250 gsm, 1.5 m width, 500 m per lot.
MOQ is 1,000 pcs per SKU and lead time is 35 days FOB. Freight and printing are extra.
Risk: a shortfall of 200 pcs x 3 lots = 600 pcs delays the shipment.
Ask each supplier: what is the moisture level? Can you confirm the carton size?
Next step: send the shortlist to your buyer and confirm the sample approval.`;

test("nội dung định nghĩa chung có ít tín hiệu chiều sâu", () => {
  const r = depthReport(GENERIC);
  assert.ok(r.present.length < DEPTH_MIN_SIGNALS);
});

test("nội dung có bối cảnh mua hàng đạt ngưỡng", () => {
  const r = depthReport(DEEP);
  assert.ok(r.present.length >= DEPTH_MIN_SIGNALS, `present=${r.present.join(",")}`);
});

test("nội dung chung bị hạ các tiêu chí chiều sâu xuống tối đa 1", () => {
  const scores = { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 2, practical_value: 2, reading_experience: 2 } as const;
  const out = applyDepthCaps({ ...scores }, GENERIC);
  assert.equal(out.scores.buyer_decision, 1);
  assert.equal(out.scores.practical_value, 1);
  assert.equal(out.scores.industry_knowledge, 1);
  assert.equal(out.scores.evidence_quality, 2, "tiêu chí bằng chứng không bị hạ");
  assert.equal(out.scores.reading_experience, 2);
});

test("cap không bao giờ tăng điểm và giữ điểm 0", () => {
  const scores = { buyer_decision: 0, evidence_quality: 0, industry_knowledge: 0, practical_value: 1, reading_experience: 0 };
  const out = applyDepthCaps(scores, GENERIC);
  assert.equal(out.scores.buyer_decision, 0);
  assert.equal(out.scores.practical_value, 1);
});

test("nội dung đủ chiều sâu không bị hạ điểm", () => {
  const scores = { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 2, practical_value: 2, reading_experience: 2 };
  const out = applyDepthCaps(scores, DEEP);
  assert.deepEqual(out.capped, []);
  assert.equal(out.scores.buyer_decision, 2);
});

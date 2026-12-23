import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";

import { CTA_OPTIONS, ctaLabelIsB2B, recommendCta } from "@/lib/content-studio/cta";
import { runDeterministicChecks, computeClaimStatus, type ReviewInput, type ReviewIssue } from "@/lib/content-studio/editorial-rules";

// ---- CTA (§5) ----
test("Mỗi mục đích tìm kiếm có đúng một CTA chính", () => {
  assert.equal(recommendCta("comparison")?.id, "compare");
  assert.equal(recommendCta("purchase")?.id, "quote");
  assert.equal(recommendCta("trial_order")?.id, "quote");
  assert.equal(recommendCta("sourcing")?.id, "buying_requests");
  assert.equal(recommendCta("general"), null, "không gán CTA khi mục đích chung chung");
});

test("Mọi CTA trỏ tới trang có thật trong app/(public); không tạo đường dẫn không tồn tại", () => {
  for (const c of CTA_OPTIONS) {
    const file = path.join(process.cwd(), "app", "(public)", c.page, "page.tsx");
    assert.ok(existsSync(file), `thiếu trang ${c.page} cho CTA ${c.id}`);
  }
});

test("Không dùng ngôn ngữ bán lẻ trong CTA", () => {
  for (const c of CTA_OPTIONS) assert.equal(ctaLabelIsB2B(c.label), true, c.label);
  assert.equal(ctaLabelIsB2B("Buy Now"), false);
  assert.equal(ctaLabelIsB2B("Flash Sale"), false);
});

// ---- Đa ngành (§7): fixture không dùng logic nông sản cho ngành khác ----
const SOURCES = [{ id: "P1", url: "https://www.veximtrade.com/products/x", state: "checked" as const }];
const CTA_URL = "https://www.veximtrade.com/products/x";

function industry(title: string, text: string, claimScope = "This listing only"): ReviewInput {
  const claims = [{ statement: text.split(".")[0], source_id: "P1", scope: claimScope, status: computeClaimStatus({ source_id: "P1", scope: claimScope }, SOURCES) }];
  return {
    title, excerpt: "Check the listing terms before a first order.", metaTitle: title, metaDescription: "Check the listing terms before a first order.",
    slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), blocks: [{ location: "Đoạn 1", kind: "paragraph", text }],
    ctaUrl: CTA_URL, allowedUrls: new Set([CTA_URL]), claims, sources: SOURCES, expertApproved: false,
  };
}

const FIXTURES: { name: string; input: ReviewInput; expectNoBlock: boolean }[] = [
  { name: "cashew", expectNoBlock: true, input: industry("Raw cashew kernel MOQ check", "The listing states a MOQ of 1000 kg for W320 kernels. Ask whether the minimum applies per pack size.") },
  { name: "black pepper", expectNoBlock: true, input: industry("Black pepper spec check", "The listing states a 500 g/L density for this pepper lot. Ask for the sampling method before a trial order.") },
  { name: "seafood (frozen shrimp)", expectNoBlock: true, input: industry("Frozen shrimp count checklist", "The listing states a count of 16/20 per pound and a glaze of 10 percent. Ask whether the glaze is included in the net weight.") },
  { name: "furniture (oak chair)", expectNoBlock: true, input: industry("Oak chair sourcing checklist", "The listing states frame dimensions of 450 mm by 520 mm. Ask for the finish sample and the packing per set.") },
  { name: "textile (cotton fabric)", expectNoBlock: true, input: industry("Cotton fabric GSM checklist", "The listing states a weight of 180 gsm and a width of 150 cm. Ask for the shrinkage test report before you order.") },
];

for (const f of FIXTURES) {
  test(`Ngành ${f.name}: quy tắc chung không chặn nhầm nội dung hợp lệ`, () => {
    const issues = runDeterministicChecks(f.input);
    const blocks = issues.filter((i: ReviewIssue) => i.severity === "BLOCK");
    assert.equal(blocks.length === 0, f.expectNoBlock, JSON.stringify(blocks.map((b) => b.code)));
  });
}

test("Đơn vị theo ngành không bị nhầm: gsm, mm, count per pound đều không kích hoạt lỗi đổi đơn vị", () => {
  for (const f of FIXTURES.slice(2)) {
    const codes = runDeterministicChecks(f.input).map((i) => i.code);
    assert.equal(codes.includes("UNIT_CONVERSION"), false, f.name);
  }
});

test("Ngành thực phẩm/pháp lý vẫn cần chuyên gia; ngành nội thất thì không bị coi là pháp lý", () => {
  const seafoodFood = industry("Seafood import rules", "Check the food safety rules and the import ban list for frozen shrimp before you order.");
  assert.equal(runDeterministicChecks(seafoodFood).some((i) => i.code === "EXPERT_TOPIC" && i.severity === "BLOCK"), true);
  const furniture = FIXTURES[3].input;
  assert.equal(runDeterministicChecks(furniture).some((i) => i.code === "EXPERT_TOPIC"), false);
});

test("Thiếu tri thức ngành: quy tắc không suy ra đặc tính của ngành khác (không dùng logic hạt điều cho nội thất)", () => {
  const issues = runDeterministicChecks(FIXTURES[3].input).map((i) => i.code);
  assert.equal(issues.some((c) => /ORGANIC|CASHEW|PEPPER|W320/.test(c)), false);
});

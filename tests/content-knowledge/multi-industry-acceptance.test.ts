import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { resolveFromStoredData, renderKnowledgeForPrompt } from "@/lib/content-knowledge/adapter";
import { EMPTY_PAYLOAD, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import type { Category } from "@/lib/types";
import type { CategoryKnowledgeVersionRow } from "@/lib/db/types";

/**
 * Nghiệm thu đa ngành: hai ngành HOÀN TOÀN MỚI (không có trong seed hay fixture cũ) đi qua cùng đường
 * resolver → prompt như ngành khác. Dữ liệu là fixture kiểm thử, không phải production.
 */

const T = (id: string, parent: string | null, name: string, status = "published", isPublished = true, extra: Record<string, unknown> = {}) =>
  ({ id, slug: name.toLowerCase().replace(/\s+/g, "-"), parent_id: parent, status, is_published: isPublished, name_i18n: { en: name }, product_fields: [], ...extra }) as unknown as Category;

const CATS: Category[] = [
  T("c-packaging", null, "Packaging TEST"),
  T("c-kraft", "c-packaging", "Kraft Paper Bags TEST"),
  T("c-kraft-window", "c-kraft", "Kraft Bags With Window TEST"),
  T("c-toys", null, "Wooden Toys TEST"),
];

function row(id: string, categoryId: string, state: string, payload: Partial<CategoryKnowledgePayload>, version = 1): CategoryKnowledgeVersionRow {
  // Phân loại công khai tường minh cho các nhóm dùng trong nghiệm thu (dữ liệu cũ chưa phân loại không gửi AI).
  const section_usage = { overview: "public", buyer_questions: "public", experiences: "public", classifications: "public" } as const;
  return {
    id, category_id: categoryId, version, revision: 1, state, origin: "manual", payload: { ...EMPTY_PAYLOAD, section_usage, ...payload },
    content_hash: `h-${id}`, change_reason: "fixture", created_by: "x", updated_by: null, created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z", submitted_by: null, submitted_at: null, approved_by: state === "APPROVED" ? "reviewer" : null,
    approved_at: state === "APPROVED" ? "2026-12-02T00:00:00Z" : null, approved_hash: state === "APPROVED" ? `h-${id}` : null,
    approval_scope: state === "APPROVED" ? "general" : null,
  } as unknown as CategoryKnowledgeVersionRow;
}

const KRAFT_MARK = "KRAFT-ONLY-MARK-4B2";
const TOYS_MARK = "TOYS-ONLY-MARK-4B2";

const VERSIONS = [
  row("v-kraft", "c-kraft", "APPROVED", {
    industry_overview: "Túi giấy kraft dùng cho bán lẻ và thực phẩm khô.",
    buyer_questions: ["Định lượng giấy là bao nhiêu gsm?", KRAFT_MARK],
    commercial_experiences: [{ id: "k1", title: "MOQ in logo", context: "", buyer_problem: "", cause: "", experience: "In logo làm MOQ tăng.", buyer_impact: "", recommendation: "Hỏi MOQ theo mẫu in.", supplier_questions: [], evidence_basis: "", scope: "Túi kraft in 1 màu", reviewed_on: null, usage: "public", confirmation: "confirmed", confirmed_by: "r", is_sample: false }],
  } as never),
  row("v-toys", "c-toys", "APPROVED", { industry_overview: "Đồ chơi gỗ cho trẻ em.", buyer_questions: [TOYS_MARK] }),
];

function run(categoryId: string) {
  const { result, aiExperiences } = resolveFromStoredData({
    categories: CATS, versionRows: VERSIONS,
    request: { categoryId, taskType: "CONTENT_BRIEF", language: "en", searchIntent: "commercial", audience: "internal" },
  });
  return { result, text: renderKnowledgeForPrompt(result, undefined, aiExperiences).text, aiExperiences };
}

test("Ngành mới hoàn toàn: nhận diện, kế thừa từ cha, không lẫn kiến thức ngành khác", () => {
  const kraft = run("c-kraft");
  assert.ok(kraft.text.includes(KRAFT_MARK), "kiến thức riêng của ngành được đưa vào");
  assert.equal(kraft.text.includes(TOYS_MARK), false, "không lẫn sang ngành đồ chơi");
  assert.ok(kraft.text.includes("In logo làm MOQ tăng."), "kinh nghiệm công khai, đã xác nhận được đưa vào");
});

test("Ngành con kế thừa kiến thức đã duyệt của ngành cha; không ghi kiến thức cha vào cha", () => {
  const sub = run("c-kraft-window");
  assert.ok(sub.result.categoryPath.length >= 2, "có chuỗi cha");
  assert.ok(sub.text.includes(KRAFT_MARK), "con thấy câu hỏi người mua đã duyệt của cha (kế thừa thật)");
  assert.ok(sub.text.includes("kraft"), "con thấy tổng quan cha qua resolver");
  assert.equal(sub.text.includes(TOYS_MARK), false);
  assert.ok(sub.aiExperiences.every((e) => e.inherited === true), "kinh nghiệm của cha được gắn nhãn kế thừa");
});

test("Ngành không có kiến thức đã duyệt: không lấy kiến thức ngành khác; báo thiếu, không bịa", () => {
  const none = run("c-packaging");
  assert.equal(none.text.includes(KRAFT_MARK), false, "cha không có bản đã duyệt không kéo kiến thức con");
  assert.equal(none.text.includes(TOYS_MARK), false);
  assert.ok(none.text.includes("Missing knowledge") || none.result.missingKnowledge.length > 0);
  assert.equal(none.aiExperiences.length, 0);
});

test("Code resolver và luồng AI không chứa danh sách ngành hay slug cố định", () => {
  const root = process.cwd();
  const files = [
    "lib/content-knowledge/resolver.ts", "lib/content-knowledge/adapter.ts", "lib/content-knowledge/schema.ts",
    "lib/content-knowledge/workflow.ts", "lib/content-knowledge/hierarchy.ts", "lib/content-knowledge/merge.ts",
  ];
  // "packaging" không cấm: đây là nhóm đơn vị đo (DIMENSIONS), không phải tên ngành.
  const forbidden = /\b(kraft|pepper|cashew|seafood|furniture|textiles|coffee|shrimp)\b/i;
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), "utf8")
      .split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*\*)/.test(l)).join("\n");
    assert.equal(forbidden.test(src), false, `${f} không được chứa tên ngành cố định`);
  }
});

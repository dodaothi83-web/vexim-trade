import { test } from "node:test";
import assert from "node:assert/strict";
import { selectAiExperiences } from "@/lib/content-knowledge/adapter";
import { EMPTY_PAYLOAD } from "@/lib/content-knowledge/schema";
import type { Category } from "@/lib/types";
import type { CategoryKnowledgeVersionRow } from "@/lib/db/types";

/**
 * Bộ lọc AI (allowlist) trên dữ liệu tổng hợp, không cần DB.
 * Mục đích: không đưa nhầm dữ liệu không công khai vào AI, kể cả khi status và is_published không nhất quán.
 */

const cat = (id: string, parent: string | null, status: string | undefined, is_published: boolean, name = id): Category =>
  ({ id, slug: id, parent_id: parent, status, is_published, name_i18n: { en: name }, product_fields: [] }) as unknown as Category;

const exp = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: `T-${id}`, context: "", buyer_problem: "", cause: "", experience: `E-${id}`, buyer_impact: "",
  recommendation: `R-${id}`, supplier_questions: [], evidence_basis: "EVIDENCE-PRIVATE", scope: `S-${id}`, reviewed_on: null,
  usage: "public", confirmation: "confirmed", confirmed_by: "private-person@example.test", is_sample: false, ...over,
});

const ver = (id: string, categoryId: string, state: string, experiences: unknown[]): CategoryKnowledgeVersionRow =>
  ({
    id, category_id: categoryId, version: 1, revision: 1, state, origin: "manual",
    // Nhóm kinh nghiệm phải được phân loại công khai; bản cũ không có quyền sẽ bị chặn (xem kiểm thử bên dưới).
    payload: { ...EMPTY_PAYLOAD, section_usage: { experiences: "public" }, commercial_experiences: experiences }, content_hash: "h", change_reason: null,
    created_by: "x", updated_by: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
    submitted_by: null, submitted_at: null, approved_by: state === "APPROVED" ? "r" : null,
    approved_at: state === "APPROVED" ? "2026-12-02T00:00:00Z" : null, approved_hash: null, approval_scope: null,
  }) as unknown as CategoryKnowledgeVersionRow;

test("Chỉ kinh nghiệm APPROVED + public + đã xác nhận + không mẫu của danh mục công khai mới được chọn", () => {
  const categories = [cat("leaf", null, "published", true)];
  const rows = [ver("v1", "leaf", "APPROVED", [
    exp("ok"),
    exp("internal", { usage: "internal" }),
    exp("unclassified", { usage: "unclassified" }),
    exp("unconfirmed", { confirmation: "unconfirmed" }),
    exp("sample", { is_sample: true }),
  ])];
  const r = selectAiExperiences({ categories, versionRows: rows, categoryId: "leaf" });
  assert.deepEqual(r.items.map((i) => i.title), ["T-ok"]);
  assert.equal(r.excluded.not_public_use, 2);
  assert.equal(r.excluded.unconfirmed, 1);
  assert.equal(r.excluded.sample, 1);
});

test("Bản nháp, chờ duyệt, đã thay thế, từ chối đều không được dùng", () => {
  const categories = [cat("leaf", null, "published", true)];
  const rows = [
    ver("d", "leaf", "DRAFT", [exp("draft")]),
    ver("p", "leaf", "PENDING_REVIEW", [exp("pending")]),
    ver("s", "leaf", "SUPERSEDED", [exp("superseded")]),
    ver("r", "leaf", "REJECTED", [exp("rejected")]),
  ];
  const r = selectAiExperiences({ categories, versionRows: rows, categoryId: "leaf" });
  assert.equal(r.items.length, 0);
  assert.equal(r.excluded.not_approved, 1, "danh mục không có bản APPROVED");
});

test("Danh mục lưu trữ (status=archived) bị loại dù is_published=true (không nhất quán)", () => {
  const categories = [cat("leaf", null, "archived", true)];
  const rows = [ver("v1", "leaf", "APPROVED", [exp("ok")])];
  const r = selectAiExperiences({ categories, versionRows: rows, categoryId: "leaf" });
  assert.equal(r.items.length, 0);
  assert.equal(r.excluded.category_archived, 1);
});

test("Danh mục chưa công khai (status=draft nhưng is_published=true) bị loại", () => {
  const categories = [cat("leaf", null, "draft", true)];
  const rows = [ver("v1", "leaf", "APPROVED", [exp("ok")])];
  const r = selectAiExperiences({ categories, versionRows: rows, categoryId: "leaf" });
  assert.equal(r.items.length, 0);
  assert.equal(r.excluded.category_unpublished, 1);
});

test("Cha đã lưu trữ: kinh nghiệm của cha không được kế thừa xuống con", () => {
  const categories = [cat("parent", null, "archived", true, "Cha"), cat("child", "parent", "published", true, "Con")];
  const rows = [ver("vp", "parent", "APPROVED", [exp("pp")]), ver("vc", "child", "APPROVED", [exp("cc")])];
  const r = selectAiExperiences({ categories, versionRows: rows, categoryId: "child" });
  assert.deepEqual(r.items.map((i) => i.title), ["T-cc"]);
});

test("Kế thừa: kinh nghiệm công khai của cha được gắn nhãn nguồn; không lẫn sang nhánh khác", () => {
  const categories = [cat("parent", null, "published", true, "Cha"), cat("child", "parent", "published", true, "Con"), cat("other", null, "published", true, "Khác")];
  const rows = [ver("vp", "parent", "APPROVED", [exp("pp")]), ver("vo", "other", "APPROVED", [exp("oo")])];
  const r = selectAiExperiences({ categories, versionRows: rows, categoryId: "child" });
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].inherited, true);
  assert.equal(r.items[0].fromCategory, "Cha");
});

test("Chỉ các trường an toàn được chọn: không có bằng chứng nội bộ, người xác nhận hay mã", () => {
  const categories = [cat("leaf", null, "published", true)];
  const r = selectAiExperiences({ categories, versionRows: [ver("v1", "leaf", "APPROVED", [exp("ok")])], categoryId: "leaf" });
  const text = JSON.stringify(r.items);
  assert.equal(text.includes("EVIDENCE-PRIVATE"), false);
  assert.equal(text.includes("private-person@example.test"), false);
  assert.equal(text.includes("\"id\""), false);
});

test("Giới hạn số mục gửi đi", () => {
  const categories = [cat("leaf", null, "published", true)];
  const many = Array.from({ length: 12 }, (_, i) => exp(`e${i}`));
  const r = selectAiExperiences({ categories, versionRows: [ver("v1", "leaf", "APPROVED", many)], categoryId: "leaf", maxItems: 6 });
  assert.equal(r.items.length, 6);
});

test("Dữ liệu cũ chưa phân loại quyền sử dụng: kinh nghiệm không đi ra AI dù đã duyệt và công khai", () => {
  const cats = [cat("root", null, "published", true), cat("pepper", "root", "published", true)];
  const legacy: CategoryKnowledgeVersionRow = {
    ...ver("v-legacy", "pepper", "APPROVED", [exp("legacy-ok")]),
    payload: { ...EMPTY_PAYLOAD, commercial_experiences: [exp("legacy-ok")] },
  } as CategoryKnowledgeVersionRow;
  const sel = selectAiExperiences({ categories: cats, versionRows: [legacy], categoryId: "pepper" });
  assert.equal(sel.items.length, 0);
});

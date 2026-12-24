import { test } from "node:test";
import assert from "node:assert/strict";
import { buildKnowledgeTree, knowledgeStatusFor, payloadFromValues, valuesFromPayload, parseTerminology, parseLines, filledSections, type CategoryLike } from "@/lib/content-knowledge/admin-view";
import { EMPTY_PAYLOAD, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import type { KnowledgeVersionRecord } from "@/lib/content-knowledge/resolver";

const cat = (id: string, name: string, parent: string | null, archived = false): CategoryLike => ({ id, name, slug: id, parent_id: parent, archived });
const ver = (id: string, cid: string, state: KnowledgeVersionRecord["state"], extra: Partial<KnowledgeVersionRecord> = {}): KnowledgeVersionRecord => ({
  id, category_id: cid, version: 1, revision: 1, state, origin: "manual", payload: EMPTY_PAYLOAD, content_hash: "h",
  change_reason: null, created_by: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z",
  approved_by: state === "APPROVED" ? "rev" : null, approved_at: state === "APPROVED" ? "2026-12-03T00:00:00Z" : null,
  approved_hash: null, approval_scope: state === "APPROVED" ? "general" : null, ...extra,
});

// Cây nhiều tầng: Bao bì → Bao bì giấy → Túi giấy Kraft; Nội thất độc lập; Cha thiếu; Vòng lặp.
const categories = [
  cat("pack", "Bao bì", null), cat("paper", "Bao bì giấy", "pack"), cat("kraft", "Túi giấy Kraft", "paper"),
  cat("furn", "Nội thất", null), cat("orphan", "Ngành có cha đã mất", "missing-id"),
  cat("loopA", "Vòng A", "loopB"), cat("loopB", "Vòng B", "loopA"), cat("old", "Ngành đã lưu trữ", null, true),
];

test("Trạng thái: chưa thiết lập, kế thừa, đang soạn, chờ duyệt, đã duyệt, cần cập nhật, lưu trữ", () => {
  const node = (id: string) => ({ id, slug: id, parent_id: null, archived: false });
  assert.equal(knowledgeStatusFor({ category: node("a"), ownVersions: [], inheritedApproved: null }).status, "NOT_SET");
  assert.equal(knowledgeStatusFor({ category: node("a"), ownVersions: [], inheritedApproved: { categoryName: "Bao bì", approvedAt: "2026-01-01" } }).status, "INHERITED");
  assert.equal(knowledgeStatusFor({ category: node("a"), ownVersions: [ver("1", "a", "DRAFT")], inheritedApproved: null }).status, "DRAFTING");
  assert.equal(knowledgeStatusFor({ category: node("a"), ownVersions: [ver("1", "a", "PENDING_REVIEW")], inheritedApproved: null }).status, "PENDING");
  assert.equal(knowledgeStatusFor({ category: node("a"), ownVersions: [ver("1", "a", "APPROVED")], inheritedApproved: null }).status, "APPROVED");
  // Ngành cha được duyệt SAU khi kiến thức riêng được duyệt → cần cập nhật.
  assert.equal(knowledgeStatusFor({ category: node("a"), ownVersions: [ver("1", "a", "APPROVED")], inheritedApproved: { categoryName: "Cha", approvedAt: "2026-12-10T00:00:00Z" } }).status, "NEEDS_UPDATE");
  assert.equal(knowledgeStatusFor({ category: { id: "a", slug: "a", parent_id: null, archived: true }, ownVersions: [], inheritedApproved: null }).status, "ARCHIVED");
});

test("Cây hiển thị nhiều tầng và nhãn 'đang kế thừa' chỉ đúng với ngành con", () => {
  const rows = buildKnowledgeTree({
    categories, expanded: new Set(["pack", "paper"]),
    versions: [ver("p", "pack", "APPROVED", { approved_at: "2026-11-01T00:00:00Z" })],
  });
  const kraft = rows.find((r) => r.id === "kraft");
  const paper = rows.find((r) => r.id === "paper");
  assert.equal(rows.find((r) => r.id === "pack")?.status, "APPROVED");
  assert.equal(paper?.status, "INHERITED");
  assert.equal(paper?.inheritedFromName, "Bao bì");
  assert.equal(kraft?.depth, 2);
  assert.equal(kraft?.inheritedFromName, "Bao bì", "kế thừa lấy ngành cha gần nhất có kiến thức đã duyệt");
  assert.equal(rows.find((r) => r.id === "furn")?.status, "NOT_SET", "ngành không liên quan không nhận kế thừa");
});

test("Không hiện nhánh con khi chưa mở; mở nhánh thì thấy con", () => {
  const closed = buildKnowledgeTree({ categories, versions: [] });
  assert.equal(closed.some((r) => r.id === "paper"), false);
  const opened = buildKnowledgeTree({ categories, versions: [], expanded: new Set(["pack"]) });
  assert.equal(opened.some((r) => r.id === "paper"), true);
});

test("Cha thiếu và vòng lặp vẫn hiện, không làm mất dòng; không lặp vô hạn", () => {
  const rows = buildKnowledgeTree({ categories, versions: [], expanded: new Set(["loopA", "loopB"]) });
  assert.ok(rows.some((r) => r.id === "orphan"), "cha thiếu: vẫn là gốc");
  assert.ok(rows.some((r) => r.id === "loopA") && rows.some((r) => r.id === "loopB"), "vòng lặp: cả hai hiện");
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length, "mỗi danh mục xuất hiện đúng một lần");
});

test("Danh mục lưu trữ có nhãn riêng; tìm kiếm giữ đường dẫn tới kết quả", () => {
  const rows = buildKnowledgeTree({ categories, versions: [] });
  assert.equal(rows.find((r) => r.id === "old")?.status, "ARCHIVED");
  const found = buildKnowledgeTree({ categories, versions: [], query: "túi giấy" });
  assert.deepEqual(found.map((r) => r.id), ["pack", "paper", "kraft"], "hiện đường dẫn cha của kết quả");
});

test("Lọc theo trạng thái", () => {
  const rows = buildKnowledgeTree({ categories, versions: [ver("f", "furn", "DRAFT")], statusFilter: "DRAFTING" });
  assert.deepEqual(rows.map((r) => r.id), ["furn"]);
});

test("Form → payload: giữ khóa không có trên form, kiểm lại, từ chối nội dung kỹ thuật", () => {
  const current: CategoryKnowledgePayload = { ...EMPTY_PAYLOAD, attribute_notes: [], approved_sources: [], industry_overview: "cũ" };
  const values = valuesFromPayload(current);
  const ok = payloadFromValues(current, { ...values, industry_overview: "Tổng quan mới", lists: { ...values.lists, buyer_questions: "Câu một\n\nCâu hai" } });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.payload.industry_overview, "Tổng quan mới");
    assert.deepEqual(ok.payload.buyer_questions, ["Câu một", "Câu hai"]);
    assert.deepEqual(ok.payload.attribute_notes, [], "khóa không hiện trên form vẫn được giữ");
  }
  const bad = payloadFromValues(current, { ...values, industry_overview: "<script>x</script>" });
  assert.equal(bad.ok, false);
});

test("Thuật ngữ nhập dạng 'Thuật ngữ | Định nghĩa'", () => {
  assert.deepEqual(parseTerminology("Lot | Lô hàng\nChỉ có tên"), [
    { term: "Lot", definition: "Lô hàng", protected: false },
    { term: "Chỉ có tên", definition: "", protected: false },
  ]);
  assert.deepEqual(parseLines("  a \n\n b\r\n"), ["a", "b"]);
});

test("Tóm tắt thông tin đang có và còn thiếu, không tính phần trăm", () => {
  const s = filledSections({ ...EMPTY_PAYLOAD, industry_overview: "Có" });
  assert.deepEqual(s.filled, ["Tổng quan ngành hàng"]);
  assert.ok(s.missing.includes("Thuật ngữ chuyên ngành"));
});

import { categoryDisplayName, toCategoryLike, knowledgeScreenAccess } from "@/lib/content-knowledge/admin-view";

test("Tên hiển thị và chuyển đổi danh mục (lưu trữ = status archived)", () => {
  assert.equal(categoryDisplayName({ slug: "x", name_i18n: { vi: "Túi giấy", en: "Kraft bags" } }), "Kraft bags");
  assert.equal(categoryDisplayName({ slug: "only-slug", name_i18n: {} }), "only-slug");
  const like = toCategoryLike({ id: "1", slug: "a", parent_id: null, name_i18n: { en: "A" }, status: "archived" });
  assert.equal(like.archived, true);
  assert.equal(toCategoryLike({ id: "2", slug: "b", parent_id: "1", status: "published" }).archived, false);
});

test("Quyền màn hình: người duyệt chỉ xem và duyệt; người không có quyền không vào", () => {
  assert.equal(knowledgeScreenAccess({ manage: true, review: false }), "full");
  assert.equal(knowledgeScreenAccess({ manage: false, review: true }), "review_only");
  assert.equal(knowledgeScreenAccess({ manage: false, review: false }), "none");
});

import { primaryActionFor } from "@/lib/content-knowledge/admin-view";

test("Mỗi trạng thái có đúng một hành động chính; người chỉ duyệt không thấy hành động viết", () => {
  const manage = { manage: true, review: false };
  const review = { manage: false, review: true };
  const none = { manage: false, review: false };
  assert.equal(primaryActionFor("NOT_SET", manage), "SETUP");
  assert.equal(primaryActionFor("INHERITED", manage), "SETUP");
  assert.equal(primaryActionFor("DRAFTING", manage), "CONTINUE_DRAFT");
  assert.equal(primaryActionFor("APPROVED", manage), "NEW_REVISION");
  assert.equal(primaryActionFor("NEEDS_UPDATE", manage), "UPDATE_FROM_PARENT");
  assert.equal(primaryActionFor("PENDING", review), "REVIEW");
  assert.equal(primaryActionFor("PENDING", manage), "WAITING", "người quản lý không có quyền duyệt chỉ thấy trạng thái chờ");
  assert.equal(primaryActionFor("DRAFTING", review), "NONE", "người duyệt không sửa bản nháp");
  assert.equal(primaryActionFor("APPROVED", none), "NONE");
  assert.equal(primaryActionFor("ARCHIVED", manage), "NONE");
});

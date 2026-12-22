import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import type { DataStore } from "@/lib/db/types";
import { EMPTY_PAYLOAD } from "@/lib/content-knowledge/schema";
import * as wf from "@/lib/content-knowledge/workflow";

let store: DataStore;
const editor = { email: "kb-manager@vexim.test", role: "admin" as const };
const blogEditor = { email: "editor@vexim.test", role: "editor" as const };
const reviewer = { email: "reviewer@vexim.test", role: "reviewer" as const };
const reviewer2 = { email: "reviewer2@vexim.test", role: "reviewer" as const };
const sales = { email: "sourcing@vexim.test", role: "sourcing" as const };

before(async () => {
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "ck-wf-")));
  store = (await import("@/lib/db/local")).localStore;
});
beforeEach(() => {
  delete (globalThis as Record<string, unknown>).__veximLocal;
  fs.rmSync(path.join(process.cwd(), "data", "local-db.json"), { force: true });
});

async function catId(slug: string) {
  const c = (await store.listCategories()).find((x) => x.slug === slug);
  assert.ok(c);
  return c.id;
}
const payload = (overview: string) => ({ ...EMPTY_PAYLOAD, industry_overview: overview });

async function draft(slug: string, text: string) {
  const r = await wf.createKnowledgeDraft(store, editor, { categoryId: await catId(slug), payload: payload(text), changeReason: "khởi tạo" });
  assert.equal(r.ok, true, r.ok ? "" : r.message);
  return (r as { ok: true; value: { id: string; revision: number } }).value;
}

test("Vai trò không có quyền biên tập không tạo được bản nháp", async () => {
  const r = await wf.createKnowledgeDraft(store, sales, { categoryId: await catId("pepper"), payload: payload("x"), changeReason: "y" });
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.code, "forbidden");
});

test("Biên tập viên bài viết (blog.manage) KHÔNG quản lý được tri thức ngành", async () => {
  const r = await wf.createKnowledgeDraft(store, blogEditor, { categoryId: await catId("pepper"), payload: payload("x"), changeReason: "y" });
  assert.equal(!r.ok && r.code, "forbidden");
  const sale = await wf.createKnowledgeDraft(store, { email: "sale@vexim.test", role: "sale" }, { categoryId: await catId("pepper"), payload: payload("x"), changeReason: "y" });
  assert.equal(!sale.ok && sale.code, "forbidden");
});

test("Một danh mục chỉ có một bản nháp/chờ duyệt cùng lúc", async () => {
  await draft("pepper", "Bản một");
  const again = await wf.createKnowledgeDraft(store, editor, { categoryId: await catId("pepper"), payload: payload("Bản hai"), changeReason: "y" });
  assert.equal(!again.ok && again.code, "open_exists");
});

test("Payload không hợp lệ (chứa mã/HTML) bị từ chối", async () => {
  const r = await wf.createKnowledgeDraft(store, editor, { categoryId: await catId("pepper"), payload: payload("<script>alert(1)</script>"), changeReason: "y" });
  assert.equal(!r.ok && r.code, "invalid");
});

test("Chỉnh sửa với revision cũ bị chặn (không ghi đè âm thầm)", async () => {
  const d = await draft("pepper", "Bản một");
  const ok = await wf.updateKnowledgeDraft(store, editor, { id: d.id, expectedRevision: d.revision, payload: payload("Bản một sửa"), changeReason: "sửa" });
  assert.equal(ok.ok, true);
  const stale = await wf.updateKnowledgeDraft(store, editor, { id: d.id, expectedRevision: d.revision, payload: payload("Đè"), changeReason: "sửa" });
  assert.equal(!stale.ok && stale.code, "stale");
});

test("Người gửi duyệt không tự duyệt được; người duyệt khác thì duyệt được và gắn đúng băm nội dung", async () => {
  const d = await draft("pepper", "Tổng quan hồ tiêu");
  const sub = await wf.submitKnowledgeDraft(store, editor, d.id, d.revision);
  assert.equal(sub.ok, true);
  const rev = (sub as { ok: true; value: { revision: number } }).value.revision;
  const notReviewer = await wf.approveKnowledgeVersion(store, blogEditor, { id: d.id, expectedRevision: rev, scope: "general" });
  assert.equal(!notReviewer.ok && notReviewer.code, "forbidden", "biên tập viên bài không có blog.expert_review");
  const selfReviewer = await wf.approveKnowledgeVersion(store, { ...reviewer, email: editor.email, role: "reviewer" }, { id: d.id, expectedRevision: rev, scope: "general" });
  assert.equal(!selfReviewer.ok && selfReviewer.code, "self_approval");
  const ok = await wf.approveKnowledgeVersion(store, reviewer, { id: d.id, expectedRevision: rev, scope: "general" });
  assert.equal(ok.ok, true);
  const row = (ok as { ok: true; value: { state: string; approved_by: string; approved_hash: string; content_hash: string } }).value;
  assert.equal(row.state, "APPROVED");
  assert.equal(row.approved_by, reviewer.email);
  assert.equal(row.approved_hash, row.content_hash);
});

test("Duyệt bản mới thay thế bản cũ: chỉ còn một bản APPROVED, bản cũ thành SUPERSEDED", async () => {
  const slug = "coffee";
  const d1 = await draft(slug, "Phiên bản một");
  const s1 = await wf.submitKnowledgeDraft(store, editor, d1.id, d1.revision);
  await wf.approveKnowledgeVersion(store, reviewer, { id: d1.id, expectedRevision: (s1 as { value: { revision: number } }).value.revision, scope: "general" });
  const d2 = await wf.createKnowledgeDraft(store, editor, { categoryId: await catId(slug), payload: payload("Phiên bản hai"), changeReason: "cập nhật" });
  assert.equal(d2.ok, true);
  const d2v = (d2 as { value: { id: string; version: number } }).value;
  assert.equal(d2v.version, 2, "số phiên bản tăng, không ghi đè bản 1");
  const s2 = await wf.submitKnowledgeDraft(store, editor, d2v.id, 1);
  await wf.approveKnowledgeVersion(store, reviewer2, { id: d2v.id, expectedRevision: (s2 as { value: { revision: number } }).value.revision, scope: "general" });
  const cid = await catId(slug);
  const rows = (await store.listCategoryKnowledgeVersions()).filter((r) => r.category_id === cid);
  assert.equal(rows.filter((r) => r.state === "APPROVED").length, 1);
  assert.equal(rows.find((r) => r.version === 1)?.state, "SUPERSEDED");
});

test("Từ chối phải có lý do; bản bị từ chối không được sửa như bản duyệt, phải tạo bản mới", async () => {
  const d = await draft("pepper", "Bản để từ chối");
  const s = await wf.submitKnowledgeDraft(store, editor, d.id, d.revision);
  const rev = (s as { value: { revision: number } }).value.revision;
  const noReason = await wf.rejectKnowledgeVersion(store, reviewer, d.id, rev, "  ");
  assert.equal(!noReason.ok && noReason.code, "reason_required");
  const rej = await wf.rejectKnowledgeVersion(store, reviewer, d.id, rev, "Thiếu nguồn cho con số");
  assert.equal(rej.ok, true);
  const edit = await wf.updateKnowledgeDraft(store, editor, { id: d.id, expectedRevision: rev + 1, payload: payload("sửa"), changeReason: "sửa" });
  assert.equal(!edit.ok && edit.code, "bad_state");
});

test("Bản đã duyệt không bị ghi đè; nội dung bị sửa ngoài luồng không duyệt được", async () => {
  const d = await draft("pepper", "Nội dung gốc");
  const s = await wf.submitKnowledgeDraft(store, editor, d.id, d.revision);
  const rev = (s as { value: { revision: number } }).value.revision;
  // Sửa trực tiếp trong kho, bỏ qua luồng: băm không còn khớp.
  await store.updateCategoryKnowledgeVersion(d.id, { payload: payload("Đã bị sửa ngoài luồng") }, rev);
  const bad = await wf.approveKnowledgeVersion(store, reviewer, { id: d.id, expectedRevision: rev + 1, scope: "general" });
  assert.equal(!bad.ok && bad.code, "invalid");
});

test("Lưu trữ không xóa dữ liệu: bản lưu trữ vẫn còn trong kho", async () => {
  const d = await draft("cashew", "Bản cần lưu trữ");
  const a = await wf.archiveKnowledgeVersion(store, editor, d.id, d.revision);
  assert.equal(a.ok, true);
  assert.ok((await store.listCategoryKnowledgeVersions()).some((r) => r.id === d.id && r.state === "ARCHIVED"));
});

test("Hai người duyệt đua nhau cùng một bản: chỉ một thắng, đúng một bản APPROVED", async () => {
  const d = await draft("pepper", "Đua duyệt");
  const s = await wf.submitKnowledgeDraft(store, editor, d.id, d.revision);
  const rev = (s as { value: { revision: number } }).value.revision;
  const [a, b] = await Promise.all([
    wf.approveKnowledgeVersion(store, reviewer, { id: d.id, expectedRevision: rev, scope: "general" }),
    wf.approveKnowledgeVersion(store, reviewer2, { id: d.id, expectedRevision: rev, scope: "general" }),
  ]);
  assert.equal([a, b].filter((r) => r.ok).length, 1);
  const cid = await catId("pepper");
  assert.equal((await store.listCategoryKnowledgeVersions()).filter((r) => r.category_id === cid && r.state === "APPROVED").length, 1);
});

test("Bản hiện hành đổi giữa lúc đọc và lúc ghi: không thay thế, không đổi trạng thái, không ghi nhật ký", async () => {
  const slug = "seafood";
  const cid = await catId(slug);
  const d1 = await draft(slug, "Bản hiện hành");
  const s1 = await wf.submitKnowledgeDraft(store, editor, d1.id, d1.revision);
  await wf.approveKnowledgeVersion(store, reviewer, { id: d1.id, expectedRevision: (s1 as { value: { revision: number } }).value.revision, scope: "general" });
  const d2 = await wf.createKnowledgeDraft(store, editor, { categoryId: cid, payload: payload("Bản mới"), changeReason: "cập nhật" });
  const d2v = (d2 as { value: { id: string } }).value;
  const s2 = await wf.submitKnowledgeDraft(store, editor, d2v.id, 1);
  const rev2 = (s2 as { value: { revision: number } }).value.revision;
  // Người duyệt đọc khi bản hiện hành còn là d1, nhưng trước khi ghi có người khác thay đổi nó.
  const staleView = {
    ...store,
    listCategoryKnowledgeVersions: async () => (await store.listCategoryKnowledgeVersions()).filter((r) => r.state !== "APPROVED"),
  } as typeof store;
  const eventsBefore = (await store.listCategoryKnowledgeEvents(cid)).length;
  const r = await wf.approveKnowledgeVersion(staleView, reviewer2, { id: d2v.id, expectedRevision: rev2, scope: "general" });
  assert.equal(!r.ok && r.code, "approved_conflict");
  const after = await store.listCategoryKnowledgeVersions();
  assert.equal(after.find((x) => x.id === d1.id)?.state, "APPROVED", "bản hiện hành vẫn được giữ");
  assert.equal(after.find((x) => x.id === d2v.id)?.state, "PENDING_REVIEW", "bản mới không được duyệt");
  assert.equal((await store.listCategoryKnowledgeEvents(cid)).length, eventsBefore, "không ghi nhật ký cho thao tác thất bại");
});

test("Duyệt thành công ghi nhật ký nhất quán: có sự kiện duyệt và sự kiện thay thế", async () => {
  const slug = "coffee";
  const cid = await catId(slug);
  const d1 = await draft(slug, "Một");
  const s1 = await wf.submitKnowledgeDraft(store, editor, d1.id, d1.revision);
  await wf.approveKnowledgeVersion(store, reviewer, { id: d1.id, expectedRevision: (s1 as { value: { revision: number } }).value.revision, scope: "general" });
  const d2 = (await wf.createKnowledgeDraft(store, editor, { categoryId: cid, payload: payload("Hai"), changeReason: "x" })) as { value: { id: string } };
  const s2 = await wf.submitKnowledgeDraft(store, editor, d2.value.id, 1);
  await wf.approveKnowledgeVersion(store, reviewer, { id: d2.value.id, expectedRevision: (s2 as { value: { revision: number } }).value.revision, scope: "general" });
  const actions = (await store.listCategoryKnowledgeEvents(cid)).map((e) => e.action).sort();
  assert.deepEqual(actions, ["approved", "approved", "superseded"]);
});

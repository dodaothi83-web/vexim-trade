import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import type { DataStore } from "@/lib/db/types";
import { EMPTY_PAYLOAD } from "@/lib/content-knowledge/schema";
import * as wf from "@/lib/content-knowledge/workflow";

let store: DataStore;
const editor = { email: "editor@vexim.test", role: "editor" as const };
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
  const self = await wf.approveKnowledgeVersion(store, editor, { id: d.id, expectedRevision: rev, scope: "general" });
  assert.equal(!self.ok && self.code, "forbidden", "editor không có blog.expert_review");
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

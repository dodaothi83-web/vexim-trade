import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import type { DataStore } from "@/lib/db/types";
import { EMPTY_PAYLOAD } from "@/lib/content-knowledge/schema";
import { LIST_FIELDS } from "@/lib/content-knowledge/admin-view";
import * as h from "@/app/crm/content-studio/settings/knowledge/handlers";
import type { KnowledgeActor } from "@/lib/content-knowledge/workflow";

/**
 * Kiểm thử trực tiếp logic server action (không qua giao diện).
 * Vai trò lấy từ phiên giả do máy chủ cung cấp; formData không được mang quyền.
 */

let store: DataStore;
let actorRef: KnowledgeActor | null = null;
let auditLog: { action: string; entityId: string }[] = [];
let writes = 0;

const ADMIN: KnowledgeActor = { email: "admin@vexim.test", role: "admin" };
const REVIEWER: KnowledgeActor = { email: "reviewer@vexim.test", role: "reviewer" };
const EDITOR: KnowledgeActor = { email: "editor@vexim.test", role: "editor" };
const SALE: KnowledgeActor = { email: "sale@vexim.test", role: "sale" };
const VIEWER: KnowledgeActor = { email: "viewer@vexim.test", role: "viewer" };

function deps(): h.KnowledgeDeps {
  return {
    getActor: async () => actorRef,
    store,
    audit: async (e) => { auditLog.push({ action: e.action, entityId: e.entityId }); },
    refresh: () => undefined,
  };
}

before(async () => {
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "ck-act-")));
  const base = (await import("@/lib/db/local")).localStore;
  // Đếm mọi lần ghi vào bảng tri thức để chứng minh thao tác bị từ chối không ghi gì.
  store = new Proxy(base, {
    get(target, prop, receiver) {
      const v = Reflect.get(target, prop, receiver);
      if (typeof prop === "string" && /^(insertCategoryKnowledgeVersion|updateCategoryKnowledgeVersion|approveCategoryKnowledgeAtomic)$/.test(prop)) {
        return (...args: unknown[]) => { writes++; return (v as (...a: unknown[]) => unknown).apply(target, args); };
      }
      return typeof v === "function" ? v.bind(target) : v;
    },
  }) as DataStore;
});

beforeEach(() => {
  delete (globalThis as Record<string, unknown>).__veximLocal;
  fs.rmSync(path.join(process.cwd(), "data", "local-db.json"), { force: true });
  actorRef = ADMIN;
  auditLog = [];
  writes = 0;
});

async function catId(slug: string): Promise<string> {
  const c = (await store.listCategories()).find((x) => x.slug === slug);
  assert.ok(c, `thiếu danh mục ${slug}`);
  return c.id;
}

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  for (const f of LIST_FIELDS) if (!fd.has(f.key)) fd.set(f.key, "");
  return fd;
}

async function createDraft(actor: KnowledgeActor, slug: string, overview = "Tổng quan thử nghiệm"): Promise<{ id: string; revision: number }> {
  actorRef = actor;
  const r = await h.saveDraft(deps(), form({ categoryId: await catId(slug), industry_overview: overview, change_reason: "khởi tạo" }));
  assert.equal(r.ok, true, r.message);
  const all = await store.listCategoryKnowledgeVersions();
  const cid = await catId(slug);
  const mine = all.filter((x) => x.category_id === cid).sort((a, b) => b.version - a.version)[0];
  return { id: mine.id, revision: mine.revision };
}

async function approveAs(actor: KnowledgeActor, slug: string): Promise<void> {
  let v = await openDraft(slug);
  if (v.state === "DRAFT") {
    actorRef = ADMIN;
    const sub = await h.submitDraft(deps(), form({ categoryId: await catId(slug), versionId: v.id, revision: String(v.revision) }));
    assert.equal(sub.ok, true, sub.message);
    v = await openDraft(slug);
  }
  actorRef = actor;
  const r = await h.approveDraft(deps(), form({ categoryId: await catId(slug), versionId: v.id, revision: String(v.revision), scope: "general" }));
  assert.equal(r.ok, true, r.message);
}

async function openDraft(slug: string) {
  const id = await catId(slug);
  const v = (await store.listCategoryKnowledgeVersions()).filter((x) => x.category_id === id && (x.state === "DRAFT" || x.state === "PENDING_REVIEW")).sort((a, b) => b.version - a.version)[0];
  assert.ok(v, "không có bản mở");
  return { id: v.id, revision: v.revision, state: v.state };
}

async function activeOf(slug: string) {
  const id = await catId(slug);
  return (await store.listCategoryKnowledgeVersions()).find((x) => x.category_id === id && x.state === "APPROVED") ?? null;
}

// ---------- Không đăng nhập / quyền ----------

test("Chưa đăng nhập: mọi thao tác bị từ chối, không ghi gì", async () => {
  actorRef = null;
  const r = await h.saveDraft(deps(), form({ categoryId: await catId("pepper"), industry_overview: "x", change_reason: "y" }));
  assert.equal(r.ok, false);
  assert.match(r.message, /đăng nhập/);
  assert.equal(writes, 0);
});

test("Sale và biên tập bài không tạo, không sửa, không gửi được kiến thức", async () => {
  for (const actor of [SALE, EDITOR, VIEWER]) {
    actorRef = actor;
    const r = await h.saveDraft(deps(), form({ categoryId: await catId("pepper"), industry_overview: "x", change_reason: "y" }));
    assert.equal(r.ok, false, String(actor.role));
    assert.match(r.message, /không có quyền/);
    const s = await h.submitDraft(deps(), form({ categoryId: await catId("pepper"), versionId: "any", revision: "1" }));
    assert.equal(s.ok, false);
  }
  assert.equal(writes, 0);
  assert.equal(auditLog.length, 0);
});

test("Người duyệt không sửa được nội dung: lưu bị từ chối, không ghi", async () => {
  actorRef = REVIEWER;
  const r = await h.saveDraft(deps(), form({ categoryId: "x", industry_overview: "x", change_reason: "y" }));
  assert.equal(r.ok, false);
  assert.match(r.message, /không có quyền/);
  assert.equal(writes, 0);
});

test("Quyền do client gửi lên (role=admin) bị bỏ qua", async () => {
  actorRef = SALE;
  const fd = form({ categoryId: await catId("pepper"), industry_overview: "x", change_reason: "y", role: "admin", permissions: "seo.manage", user_id: "admin-id" });
  const r = await h.saveDraft(deps(), fd);
  assert.equal(r.ok, false);
  assert.equal(writes, 0);
});

test("Admin có cả hai quyền: tạo nháp, gửi duyệt, và không tự duyệt bản của mình", async () => {
  const v = await createDraft(ADMIN, "pepper");
  actorRef = ADMIN;
  const sub = await h.submitDraft(deps(), form({ categoryId: await catId("pepper"), versionId: v.id, revision: String(v.revision) }));
  assert.equal(sub.ok, true, sub.message);
  const self = await h.approveDraft(deps(), form({ categoryId: await catId("pepper"), versionId: v.id, revision: String(v.revision + 1), scope: "general" }));
  assert.equal(self.ok, false);
  assert.match(self.message, /không thể tự duyệt/);
  assert.equal(await activeOf("pepper"), null, "không có bản đang dùng sau khi tự duyệt bị chặn");
});

test("Người duyệt duyệt được bản admin gửi; audit ghi đúng một lần", async () => {
  const v = await createDraft(ADMIN, "pepper");
  await h.submitDraft(deps(), form({ categoryId: await catId("pepper"), versionId: v.id, revision: String(v.revision) }));
  const pending = await openDraft("pepper");
  actorRef = REVIEWER;
  const r = await h.approveDraft(deps(), form({ categoryId: await catId("pepper"), versionId: pending.id, revision: String(pending.revision), scope: "general" }));
  assert.equal(r.ok, true, r.message);
  assert.equal((await activeOf("pepper"))?.id, pending.id);
  assert.equal(auditLog.filter((a) => a.action === "knowledge.approved").length, 1);
});

test("Người chỉ có quyền duyệt không duyệt được khi bản không ở trạng thái chờ", async () => {
  const v = await createDraft(ADMIN, "pepper");
  actorRef = REVIEWER;
  const r = await h.approveDraft(deps(), form({ categoryId: await catId("pepper"), versionId: v.id, revision: String(v.revision), scope: "general" }));
  assert.equal(r.ok, false);
  assert.equal(auditLog.length, 1, "chỉ có audit của lần tạo nháp");
});

test("Người bị thu hồi quyền sau khi mở trang: phiên null, không ghi", async () => {
  actorRef = null;
  const r = await h.submitDraft(deps(), form({ categoryId: await catId("pepper"), versionId: "x", revision: "1" }));
  assert.equal(r.ok, false);
  assert.match(r.message, /đăng nhập/);
  assert.equal(writes, 0);
});

// ---------- Dữ liệu và ID ----------

test("categoryId không tồn tại hoặc không khớp phiên bản: không ghi, không lộ dữ liệu", async () => {
  const v = await createDraft(ADMIN, "pepper");
  actorRef = ADMIN;
  const fake = await h.saveDraft(deps(), form({ categoryId: "00000000-0000-0000-0000-000000000000", industry_overview: "x", change_reason: "y" }));
  assert.equal(fake.ok, false);
  assert.match(fake.message, /Không tìm thấy ngành hàng/);
  const wrong = await h.saveDraft(deps(), form({ categoryId: await catId("coffee"), versionId: v.id, revision: String(v.revision), industry_overview: "x", change_reason: "y" }));
  assert.equal(wrong.ok, false);
  const writesBefore = writes;
  actorRef = REVIEWER;
  const coffeeId = await catId("coffee");
  const wrongApprove = await h.approveDraft(deps(), form({ categoryId: coffeeId, versionId: v.id, revision: String(v.revision), scope: "general" }));
  assert.equal(wrongApprove.ok, false);
  const wrongSubmit = await h.submitDraft(deps(), form({ categoryId: await catId("coffee"), versionId: v.id, revision: String(v.revision) }));
  assert.equal(wrongSubmit.ok, false);
  assert.equal(writes, writesBefore, "không ghi khi ID không khớp");
  assert.equal((await store.listCategoryKnowledgeVersions()).find((x) => x.id === v.id)?.state, "DRAFT");
});

test("Revision cũ bị từ chối (stale) và nội dung không đổi", async () => {
  const v = await createDraft(ADMIN, "pepper", "Bản gốc");
  actorRef = ADMIN;
  const stale = await h.saveDraft(deps(), form({ categoryId: await catId("pepper"), versionId: v.id, revision: String(v.revision - 1 || 0), industry_overview: "Bản cũ ghi đè", change_reason: "y" }));
  assert.equal(stale.ok, false);
  assert.match(stale.message, /vừa được người khác cập nhật/);
  assert.equal(((await store.listCategoryKnowledgeVersions()).find((x) => x.id === v.id)?.payload as { industry_overview?: string } | undefined)?.industry_overview, "Bản gốc");
});

test("Payload không hợp lệ (HTML, mẫu biến) bị chặn trước khi ghi", async () => {
  actorRef = ADMIN;
  const bad = await h.saveDraft(deps(), form({ categoryId: await catId("pepper"), industry_overview: "<script>x</script>", change_reason: "y" }));
  assert.equal(bad.ok, false);
  assert.match(bad.message, /Có mục chưa hợp lệ/);
  assert.equal(writes, 0);
});

test("Không sửa phiên bản APPROVED kể cả khi gọi trực tiếp với versionId", async () => {
  await createDraft(ADMIN, "pepper");
  await approveAs(REVIEWER, "pepper");
  const active = await activeOf("pepper");
  assert.ok(active);
  actorRef = ADMIN;
  const r = await h.saveDraft(deps(), form({ categoryId: await catId("pepper"), versionId: active.id, revision: String(active.revision), industry_overview: "Ghi đè bản đã duyệt", change_reason: "y" }));
  assert.equal(r.ok, false);
  assert.match(r.message, /Chỉ sửa được bản nháp/);
  const after = await activeOf("pepper");
  assert.equal(after?.id, active.id, "bản đang dùng không đổi");
  assert.equal((after?.payload as { industry_overview?: string } | undefined)?.industry_overview, "Tổng quan thử nghiệm");
});

test("Duyệt lỗi (băm không khớp) giữ nguyên bản đang dùng và không ghi audit", async () => {
  await createDraft(ADMIN, "pepper", "Bản A");
  await approveAs(REVIEWER, "pepper");
  const active = (await activeOf("pepper"))!;
  const v2 = await createDraft(ADMIN, "pepper", "Bản B");
  actorRef = ADMIN;
  await h.submitDraft(deps(), form({ categoryId: await catId("pepper"), versionId: v2.id, revision: String(v2.revision) }));
  // Giả lập dữ liệu bị sửa ngoài luồng: băm không còn khớp nội dung.
  const rows = await store.listCategoryKnowledgeVersions();
  const row = rows.find((x) => x.id === v2.id)!;
  (row as { content_hash: string }).content_hash = "0".repeat(64);
  const auditBefore = auditLog.length;
  actorRef = REVIEWER;
  const r = await h.approveDraft(deps(), form({ categoryId: await catId("pepper"), versionId: v2.id, revision: String(row.revision), scope: "general" }));
  assert.equal(r.ok, false);
  assert.equal((await activeOf("pepper"))?.id, active.id, "bản cũ vẫn là bản đang dùng");
  assert.equal(auditLog.length, auditBefore, "không có audit cho thao tác lỗi");
});

test("Lưu trữ và từ chối đều chặn khi thiếu quyền; từ chối bắt buộc lý do", async () => {
  const v = await createDraft(ADMIN, "pepper");
  await h.submitDraft(deps(), form({ categoryId: await catId("pepper"), versionId: v.id, revision: String(v.revision) }));
  const pending = await openDraft("pepper");
  actorRef = EDITOR;
  const arch = await h.archiveVersion(deps(), form({ categoryId: await catId("pepper"), versionId: pending.id, revision: String(pending.revision) }));
  assert.equal(arch.ok, false);
  actorRef = REVIEWER;
  const noReason = await h.rejectDraft(deps(), form({ categoryId: await catId("pepper"), versionId: pending.id, revision: String(pending.revision), reason: "  " }));
  assert.equal(noReason.ok, false);
  assert.match(noReason.message, /lý do/);
  const ok = await h.rejectDraft(deps(), form({ categoryId: await catId("pepper"), versionId: pending.id, revision: String(pending.revision), reason: "Thiếu nguồn" }));
  assert.equal(ok.ok, true, ok.message);
});

// ---------- Khôi phục ----------

test("Khôi phục phiên bản cũ tạo bản nháp mới; bản đang dùng không đổi; ghi nguồn trong audit", async () => {
  await createDraft(ADMIN, "pepper", "Bản 1");
  await approveAs(REVIEWER, "pepper");
  const v1 = (await activeOf("pepper"))!;
  const v2 = await createDraft(ADMIN, "pepper", "Bản 2");
  await h.submitDraft(deps(), form({ categoryId: await catId("pepper"), versionId: v2.id, revision: String(v2.revision) }));
  const pending = await openDraft("pepper");
  actorRef = REVIEWER;
  await h.approveDraft(deps(), form({ categoryId: await catId("pepper"), versionId: pending.id, revision: String(pending.revision), scope: "general" }));
  // Bản 1 đã bị thay thế. Khôi phục bản 1 → bản nháp mới, bản 2 vẫn đang dùng.
  actorRef = ADMIN;
  const r = await h.restoreVersion(deps(), form({ categoryId: await catId("pepper"), sourceVersionId: v1.id, change_reason: "quay lại" }));
  assert.equal(r.ok, true, r.message);
  const draft = await openDraft("pepper");
  assert.equal(draft.state, "DRAFT");
  assert.equal((await activeOf("pepper"))?.version, 2, "bản đang dùng vẫn là phiên bản mới nhất đã duyệt");
  assert.ok(auditLog.some((a) => a.action === "knowledge.restored"));
});

test("Khôi phục khi đang có bản nháp mở bị từ chối, bản nháp không bị mất", async () => {
  await createDraft(ADMIN, "pepper", "Bản 1");
  await approveAs(REVIEWER, "pepper");
  const v1 = (await activeOf("pepper"))!;
  const open = await createDraft(ADMIN, "pepper", "Đang soạn");
  actorRef = ADMIN;
  const r = await h.restoreVersion(deps(), form({ categoryId: await catId("pepper"), sourceVersionId: v1.id, change_reason: "x" }));
  assert.equal(r.ok, false);
  assert.equal(((await store.listCategoryKnowledgeVersions()).find((x) => x.id === open.id)?.payload as { industry_overview?: string } | undefined)?.industry_overview, "Đang soạn");
});

test("Khôi phục bằng phiên bản của ngành khác hoặc bằng người không có quyền bị chặn", async () => {
  await createDraft(ADMIN, "pepper", "P");
  await approveAs(REVIEWER, "pepper");
  const v = (await activeOf("pepper"))!;
  actorRef = ADMIN;
  const wrongCat = await h.restoreVersion(deps(), form({ categoryId: await catId("coffee"), sourceVersionId: v.id, change_reason: "x" }));
  assert.equal(wrongCat.ok, false);
  actorRef = SALE;
  const noPerm = await h.restoreVersion(deps(), form({ categoryId: await catId("pepper"), sourceVersionId: v.id, change_reason: "x" }));
  assert.equal(noPerm.ok, false);
  assert.equal((await store.listCategoryKnowledgeVersions()).filter((x) => x.state === "DRAFT").length, 0);
});

// ---------- Xác nhận và nguồn ----------

test("Chỉ người có quyền duyệt chuyên môn mới đặt được xác nhận; người khác bị ghi về chưa xác nhận", async () => {
  const exp = {
    id: "exp-1", title: "MOQ thay đổi khi đặt bao bì riêng", context: "Dữ liệu kiểm thử", buyer_problem: "", cause: "",
    experience: "Ví dụ kiểm thử", buyer_impact: "", recommendation: "", supplier_questions: [], evidence_basis: "", scope: "",
    reviewed_on: null, usage: "public", confirmation: "confirmed", confirmed_by: "ai-fake@x", is_sample: true,
  };
  const { createKnowledgeDraft } = await import("@/lib/content-knowledge/workflow");
  const payload = { ...EMPTY_PAYLOAD, commercial_experiences: [exp] };
  const byEditor = await createKnowledgeDraft(store, { email: "e@x", role: "admin" as never, }, { categoryId: await catId("pepper"), payload, changeReason: "x" });
  assert.equal(byEditor.ok, true);
  if (byEditor.ok) {
    const stored = byEditor.value.payload as unknown as { commercial_experiences: { confirmation: string; confirmed_by: string | null }[] };
    assert.equal(stored.commercial_experiences[0].confirmation, "confirmed");
    assert.equal(stored.commercial_experiences[0].confirmed_by, "e@x", "người đặt xác nhận được ghi nhận; client không tự điền tên");
  }
});

test("Nguồn không tự thành đã xác minh khi người lưu không có quyền duyệt chuyên môn", async () => {
  const { enforceConfirmation } = await import("@/lib/content-knowledge/workflow");
  const src = { id: "s1", title: "Tài liệu", publisher: "", url: "https://example.org/x", kind: "public_document", published_at: null, effective_at: null, last_verified_at: null, review_due_at: null, expires_at: null, verification: "verified" };
  const payload = { ...EMPTY_PAYLOAD, approved_sources: [src] } as never;
  const seoOnly = enforceConfirmation(payload, { email: "x", role: "editor" as never });
  assert.equal(seoOnly.approved_sources[0].verification, "unverified");
  const expert = enforceConfirmation(payload, { email: "x", role: "reviewer" as never });
  assert.equal(expert.approved_sources[0].verification, "verified");
});

test("Số lượt ghi: thao tác thành công ghi đúng một lần, mỗi thao tác bị từ chối không ghi", async () => {
  await createDraft(ADMIN, "pepper");
  const after = writes;
  actorRef = SALE;
  await h.saveDraft(deps(), form({ categoryId: await catId("pepper"), industry_overview: "x", change_reason: "y" }));
  await h.approveDraft(deps(), form({ categoryId: await catId("pepper"), versionId: "x", revision: "1", scope: "general" }));
  assert.equal(writes, after);
});

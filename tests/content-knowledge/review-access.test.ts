import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import type { DataStore } from "@/lib/db/types";
import { hasPermission } from "@/lib/auth/permissions";

type UserRole = Parameters<typeof hasPermission>[0] extends infer R ? NonNullable<R> : never;
import { toCategoryLike } from "@/lib/content-knowledge/admin-view";
import { buildReviewQueue, recentReviewDecisions, reviewQueueAccess } from "@/lib/content-knowledge/review-queue";
import * as h from "@/app/crm/content-studio/settings/knowledge/handlers";
import type { KnowledgeActor } from "@/lib/content-knowledge/workflow";
import { LIST_FIELDS } from "@/lib/content-knowledge/admin-view";

/**
 * A2 — đường vào "Kiến thức chờ duyệt" từ đăng nhập đến màn hình duyệt.
 * Không dùng trình duyệt: kiểm quyền thật theo vai trò, dữ liệu hàng đợi lấy từ store thật,
 * thao tác đi qua handler (cùng lớp với server action), và đếm số lần ghi khi bị từ chối.
 */

let store: DataStore;
let actorRef: KnowledgeActor | null = null;
let writes = 0;

const ADMIN: KnowledgeActor = { email: "admin@vexim.test", role: "admin" };
const AUTHOR: KnowledgeActor = { email: "admin@vexim.test", role: "admin" };
const REVIEWER: KnowledgeActor = { email: "reviewer@vexim.test", role: "reviewer" };
const EDITOR: KnowledgeActor = { email: "editor@vexim.test", role: "editor" };
const SALE: KnowledgeActor = { email: "sale@vexim.test", role: "sale" };

function deps(): h.KnowledgeDeps {
  return { getActor: async () => actorRef, store, audit: async () => undefined, refresh: () => undefined };
}

before(async () => {
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "ck-rev-")));
  const base = (await import("@/lib/db/local")).localStore;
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
  actorRef = null;
  writes = 0;
});

const permsOf = (role: UserRole | null) => ({
  manage: !!role && hasPermission(role, "seo.manage"),
  review: !!role && hasPermission(role, "blog.expert_review"),
});

test("Ma trận truy cập hàng đợi: chỉ người duyệt hoặc quản lý tri thức; không mở rộng quyền", () => {
  assert.equal(reviewQueueAccess(permsOf("reviewer" as UserRole)), "allowed");
  assert.equal(reviewQueueAccess(permsOf("admin" as UserRole)), "allowed");
  for (const role of ["editor", "sale", "sourcing", "supplier", "viewer"]) {
    assert.equal(reviewQueueAccess(permsOf(role as UserRole)), "denied", `${role} không được vào hàng đợi duyệt`);
  }
  assert.equal(reviewQueueAccess(permsOf(null)), "denied");
});

test("Người duyệt không có quyền quản lý: không tạo hay sửa được bản nháp (không ghi DB)", async () => {
  actorRef = REVIEWER;
  const r = await h.saveDraft(deps(), fd({ categoryId: await catId("pepper"), industry_overview: "x", change_reason: "x" }));
  assert.equal(r.ok, false);
  assert.equal(writes, 0);
});

test("Luồng đầy đủ: gửi → hàng đợi có đúng số thật → duyệt → hàng đợi trống và có lịch sử", async () => {
  const pepper = await catId("pepper");
  actorRef = AUTHOR;
  assert.equal((await h.saveDraft(deps(), fd({ categoryId: pepper, industry_overview: "Tổng quan hồ tiêu", change_reason: "khởi tạo" }))).ok, true);
  const draft = await openVersion(pepper);
  assert.equal((await h.submitDraft(deps(), fd({ categoryId: pepper, versionId: draft.id, revision: String(draft.revision) }))).ok, true);

  const queueBefore = await queue();
  assert.equal(queueBefore.total, 1, "hàng đợi phải lấy số thật từ bản chờ duyệt");
  assert.equal(queueBefore.items[0].categoryId, pepper);
  assert.equal(queueBefore.items[0].submittedBy, AUTHOR.email, "hiển thị người gửi");

  // Người gửi không tự duyệt.
  const self = await h.approveDraft(deps(), fd({ categoryId: pepper, versionId: draft.id, revision: String(draft.revision), scope: "general" }));
  assert.equal(self.ok, false, "người gửi không được tự duyệt bản của mình");
  assert.match(self.message, /không thể tự duyệt/);

  // Người duyệt quyết định.
  actorRef = REVIEWER;
  const sent = await openVersion(pepper);
  const ok = await h.approveDraft(deps(), fd({ categoryId: pepper, versionId: sent.id, revision: String(sent.revision), scope: "general" }));
  assert.equal(ok.ok, true, ok.message);

  const after = await queue();
  assert.equal(after.total, 0);
  const decisions = recentReviewDecisions({ categories: await cats(), versionRows: await store.listCategoryKnowledgeVersions() });
  assert.ok(decisions.some((d) => d.categoryId === pepper && d.outcome === "approved" && d.decidedBy === REVIEWER.email), "lịch sử phải có quyết định duyệt");
});

test("Từ chối bắt buộc lý do: thiếu lý do không ghi gì; có lý do thì bản quay lại để sửa và lý do hiện trong lịch sử", async () => {
  const coffee = await catId("coffee");
  actorRef = AUTHOR;
  assert.equal((await h.saveDraft(deps(), fd({ categoryId: coffee, industry_overview: "Tổng quan cà phê", change_reason: "khởi tạo" }))).ok, true);
  const draft = await openVersion(coffee);
  assert.equal((await h.submitDraft(deps(), fd({ categoryId: coffee, versionId: draft.id, revision: String(draft.revision) }))).ok, true);

  actorRef = REVIEWER;
  const sent = await openVersion(coffee);
  writes = 0;
  const noReason = await h.rejectDraft(deps(), fd({ categoryId: coffee, versionId: sent.id, revision: String(sent.revision), reason: "   " }));
  assert.equal(noReason.ok, false, "thiếu lý do phải bị từ chối");
  assert.equal(writes, 0, "không ghi DB khi thiếu lý do");

  const rej = await h.rejectDraft(deps(), fd({ categoryId: coffee, versionId: sent.id, revision: String(sent.revision), reason: "Thiếu nguồn cho con số." }));
  assert.equal(rej.ok, true, rej.message);
  const q = await queue();
  assert.equal(q.total, 0);
  const d = recentReviewDecisions({ categories: await cats(), versionRows: await store.listCategoryKnowledgeVersions() }).find((x) => x.categoryId === coffee);
  assert.equal(d?.outcome, "rejected");
  assert.equal(d?.reason, "Thiếu nguồn cho con số.");
  assert.equal(d?.decidedBy, REVIEWER.email);
});

test("Vai trò không duyệt (editor, sale) không duyệt và không ghi được", async () => {
  const pepper = await catId("pepper");
  actorRef = AUTHOR;
  await h.saveDraft(deps(), fd({ categoryId: pepper, industry_overview: "Tổng quan", change_reason: "khởi tạo" }));
  const draft = await openVersion(pepper);
  await h.submitDraft(deps(), fd({ categoryId: pepper, versionId: draft.id, revision: String(draft.revision) }));
  const sent = await openVersion(pepper);
  for (const actor of [EDITOR, SALE]) {
    actorRef = actor;
    writes = 0;
    const r = await h.approveDraft(deps(), fd({ categoryId: pepper, versionId: sent.id, revision: String(sent.revision), scope: "general" }));
    assert.equal(r.ok, false, `${actor.role} không được duyệt`);
    assert.equal(writes, 0);
  }
  assert.equal((await queue()).total, 1, "bản vẫn chờ duyệt");
});

test("Hàng đợi chỉ đếm bản chờ duyệt thật: bản nháp, đã duyệt, đã từ chối không được tính; ngành lưu trữ bị loại", async () => {
  const cats0 = await cats();
  const rows = await store.listCategoryKnowledgeVersions();
  const q = buildReviewQueue({ categories: cats0, versionRows: [
    { ...rows[0], id: "d1", category_id: cats0[0].id, state: "DRAFT" },
    { ...rows[0], id: "a1", category_id: cats0[0].id, state: "APPROVED" },
    { ...rows[0], id: "r1", category_id: cats0[0].id, state: "REJECTED" },
    { ...rows[0], id: "p1", category_id: cats0[0].id, state: "PENDING_REVIEW" },
    { ...rows[0], id: "p2", category_id: cats0[1].id, state: "PENDING_REVIEW" },
    { ...rows[0], id: "p3", category_id: "ngành-đã-lưu-trữ", state: "PENDING_REVIEW" },
  ] as never, industryId: cats0[1].id });
  assert.equal(q.total, 2);
  assert.equal(q.filteredTotal, 1);
  assert.equal(q.items[0].versionId, "p2");
  const archived = buildReviewQueue({ categories: [{ ...cats0[0], archived: true }], versionRows: [{ ...rows[0], id: "x", category_id: cats0[0].id, state: "PENDING_REVIEW" }] as never });
  assert.equal(archived.total, 0, "danh mục đã lưu trữ không còn để duyệt");
});

test("Mã ngành lọc lạ bị bỏ qua: hiển thị toàn bộ, không lộ dữ liệu khác", async () => {
  const cats0 = await cats();
  const rows = [{ ...(await store.listCategoryKnowledgeVersions())[0], id: "p", category_id: cats0[0].id, state: "PENDING_REVIEW" }] as never;
  const q = buildReviewQueue({ categories: cats0, versionRows: rows, industryId: "không-tồn-tại" });
  assert.equal(q.industryId, null);
  assert.equal(q.filteredTotal, 1);
});

// ---------- tiện ích ----------
async function cats() {
  return (await store.listCategories()).map(toCategoryLike);
}
async function queue() {
  return buildReviewQueue({ categories: await cats(), versionRows: await store.listCategoryKnowledgeVersions() });
}
async function catId(slug: string): Promise<string> {
  const c = (await store.listCategories()).find((x) => x.slug === slug);
  assert.ok(c, `thiếu danh mục ${slug}`);
  return c.id;
}
async function openVersion(categoryId: string) {
  const v = (await store.listCategoryKnowledgeVersions())
    .filter((x) => x.category_id === categoryId && (x.state === "DRAFT" || x.state === "PENDING_REVIEW"))
    .sort((a, b) => b.version - a.version)[0];
  assert.ok(v, "không có bản mở");
  return { id: v.id, revision: v.revision, state: v.state };
}
function fd(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  for (const field of LIST_FIELDS) if (!f.has(field.key)) f.set(field.key, "");
  return f;
}

/**
 * Kiểm quyền trực tiếp tại server action (Phase 4B.1).
 * Giả lập phiên (vai trò) qua mock.module; logic action và hasPermission là thật.
 * fetch bị chặn: không có cuộc gọi OpenAI nào. Cần cờ --experimental-test-module-mocks.
 */
import { test, before, mock } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import type { UserRole } from "@/lib/types";

type Session = { email: string; name: string | null; role: UserRole } | null;
let current: Session = null;

mock.module("next/cache", {
  namedExports: {
    revalidatePath: () => undefined,
    revalidateTag: () => undefined,
    unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
    unstable_noStore: () => undefined,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  },
});
mock.module("@/lib/auth/session", {
  namedExports: {
    guard: async (perm: string) => {
      const { hasPermission } = await import("@/lib/auth/permissions");
      if (!current) return { ok: false, message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." };
      if (!hasPermission(current.role, perm as never)) return { ok: false, message: "Tài khoản của bạn không có quyền thực hiện thao tác này." };
      return null;
    },
    getSession: async () => current,
    requireSession: async () => current,
    requirePagePermission: async () => current,
    requirePermission: async () => current,
    startSession: async () => undefined,
    endSession: async () => undefined,
    readSignedPayload: () => null,
    signPayload: () => "",
    verifySessionToken: () => null,
    createSessionToken: () => "",
    cookieSecure: async () => false,
    SESSION_COOKIE: "vexim_session",
  },
});

let store: import("@/lib/db/types").DataStore;
let drafts: typeof import("@/app/crm/content-studio/drafts/actions");
let blog: typeof import("@/app/blog-actions");
let studioSettings: typeof import("@/app/crm/content-studio/settings/actions");
let editorial: typeof import("@/lib/content-studio/editorial-service");

const ADMIN = { email: "admin@vexim.test", name: "Admin", role: "admin" as UserRole };
const SALE = { email: "sale@vexim.test", name: "Sale", role: "sale" as UserRole };
const EDITOR = { email: "editor@vexim.test", name: "Editor", role: "editor" as UserRole };
const REVIEWER = { email: "reviewer@vexim.test", name: "Reviewer", role: "reviewer" as UserRole };
const VIEWER = { email: "viewer@vexim.test", name: "Viewer", role: "viewer" as UserRole };
const DENIED_DRAFT = "Bạn chưa có quyền quản lý bản nháp.";

const BODY = "A trial order lets an importer test a product before a larger purchase. ".repeat(8).trim();

before(async () => {
  globalThis.fetch = (async () => { throw new Error("network blocked in permission tests"); }) as unknown as typeof fetch;
  delete process.env.OPENAI_API_KEY;
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "action-perm-")));
  store = (await import("@/lib/db/local")).localStore;
  drafts = await import("@/app/crm/content-studio/drafts/actions");
  blog = await import("@/app/blog-actions");
  studioSettings = await import("@/app/crm/content-studio/settings/actions");
  editorial = await import("@/lib/content-studio/editorial-service");
});

function content() {
  return JSON.stringify([{ id: "p1", type: "paragraph", data: { text: BODY } }]);
}

/** Bài AI ở trạng thái sẵn sàng, chưa có kết quả kiểm duyệt. */
async function aiDraft(tag: string) {
  return store.createPost({
    title: `Permission ${tag}`, slug: `perm-${tag}-${Date.now()}`, excerpt: "Excerpt for permission tests.", content: content(),
    category: "", featured_image: null, featured_image_alt: null, meta_title: "Permission title for the test post here",
    meta_description: "A meta description long enough to pass the length rule for the permission test post in this run.",
    focus_keyword: null, author_name: null, reviewer_name: null, status: "draft", published_at: null, origin: "ai",
    created_by: null, updated_by: null, published_by: null, ai_review: { state: "ready" },
  });
}

/** Gắn kết quả kiểm duyệt HUMAN_REVIEW đúng vân tay hiện tại (để kiểm cổng quyền, không kiểm nội dung). */
async function withReviewedHumanReview(postId: string) {
  const post = (await store.getPost(postId))!;
  const { fingerprint } = await editorial.buildReviewInput(post, store);
  const review = (post.ai_review ?? {}) as Record<string, unknown>;
  await store.updatePost(postId, {
    ai_review: {
      ...review,
      editorial: {
        decision: "HUMAN_REVIEW", fingerprint, scores: { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 2, practical_value: 2, reading_experience: 2 },
        issues: [], claim_notes: [], ai_ran: true, reviewed_at: new Date().toISOString(), reviewer_policy: "test", reviewer_prompt: "test", expert_fingerprint: null,
      },
    },
  });
}

async function reloaded(id: string) {
  return (await store.getPost(id))!;
}

test("Người chỉ xem không thể chạy kiểm tra bài, dù biết mã bài", async () => {
  current = VIEWER;
  const p = await aiDraft("viewer-review");
  const r = await drafts.reviewDraftAction(p.id);
  assert.equal(r.ok, false);
  assert.equal(r.message, DENIED_DRAFT);
  assert.equal(((await reloaded(p.id)).ai_review as Record<string, unknown>).editorial, undefined);
});

test("Không có phiên thì mọi thao tác bị từ chối", async () => {
  current = null;
  const p = await aiDraft("no-session");
  const r = await drafts.approveDraftAction(p.id);
  assert.equal(r.ok, false);
  assert.equal(((await reloaded(p.id)).ai_review as Record<string, unknown>).human_approval, undefined);
});

test("Biên tập viên (blog.manage) không tự xác nhận chuyên môn", async () => {
  current = EDITOR;
  const p = await aiDraft("editor-expert");
  await withReviewedHumanReview(p.id);
  const r = await drafts.expertApproveAction(p.id);
  assert.equal(r.ok, false);
  assert.equal(r.message, "Bạn chưa có quyền quản lý bản nháp.");
  assert.equal(((await reloaded(p.id)).ai_review as Record<string, unknown>).expert, undefined);
});

test("Người phụ trách kiểm duyệt (reviewer) và admin có quyền xác nhận chuyên môn", async () => {
  for (const who of [REVIEWER, ADMIN]) {
    current = who;
    const p = await aiDraft(`expert-${who.role}`);
    await withReviewedHumanReview(p.id);
    const r = await drafts.expertApproveAction(p.id);
    assert.equal(r.ok, true, `${who.role}: ${r.message}`);
    const expert = (await reloaded(p.id)).ai_review as { expert?: { by: string } };
    assert.equal(expert.expert?.by, who.email, "người xác nhận được ghi từ phiên, không từ form");
  }
});

test("Người duyệt biên tập được ghi theo phiên, không theo dữ liệu từ client", async () => {
  current = EDITOR;
  const p = await aiDraft("identity");
  await withReviewedHumanReview(p.id);
  const r = await drafts.approveDraftAction(p.id);
  assert.equal(r.ok, true, r.message);
  const approval = (await reloaded(p.id)).ai_review as { human_approval?: { by: string } };
  assert.equal(approval.human_approval?.by, EDITOR.email);
});

test("Vai trò không có blog.manage hoặc blog.publish không đăng được bài AI, dù đã có duyệt", async () => {
  // reviewer và viewer không có blog.manage lẫn blog.publish. Admin, sale, editor có cả hai (theo ma trận quyền hiện tại).
  current = ADMIN;
  const p = await aiDraft("no-publish-role");
  await withReviewedHumanReview(p.id);
  await drafts.approveDraftAction(p.id);
  for (const who of [REVIEWER, VIEWER]) {
    current = who;
    const r = await blog.savePostAction(p.id, { title: p.title, slug: p.slug, content: content(), status: "published" });
    assert.equal(r.ok, false, who.role);
  }
  assert.equal((await reloaded(p.id)).status, "draft");
});

test("Bài AI chưa có kiểm duyệt và duyệt thì không đăng được, kể cả người có blog.publish", async () => {
  current = SALE;
  const p = await aiDraft("sale-no-approval");
  const r = await blog.savePostAction(p.id, { title: p.title, slug: p.slug, content: content(), status: "published" });
  assert.equal(r.ok, false);
  assert.equal((await reloaded(p.id)).status, "draft");
});

test("Client không thể đổi trạng thái kiểm duyệt, nguồn bài hay vân tay qua payload", async () => {
  current = EDITOR;
  const p = await aiDraft("payload-spoof");
  await withReviewedHumanReview(p.id);
  const before = await reloaded(p.id);
  const spoofed = { origin: "manual", ai_review: { editorial: { decision: "HUMAN_REVIEW" }, human_approval: { by: "x" } }, status: "draft" };
  await blog.savePostAction(p.id, { title: p.title, slug: p.slug, content: content(), ...spoofed });
  const after = await reloaded(p.id);
  assert.equal(after.origin, "ai");
  assert.equal(JSON.stringify((after.ai_review as Record<string, unknown>).editorial), JSON.stringify((before.ai_review as Record<string, unknown>).editorial));
  assert.equal((after.ai_review as Record<string, unknown>).human_approval, undefined);
});

test("Duyệt cũ mất hiệu lực khi sửa nội dung: không đăng được cho đến khi duyệt lại", async () => {
  current = SALE;
  const p = await aiDraft("stale-approval");
  await withReviewedHumanReview(p.id);
  current = EDITOR;
  assert.equal((await drafts.approveDraftAction(p.id)).ok, true);
  current = SALE;
  const edited = await blog.savePostAction(p.id, { title: "Tiêu đề đã sửa", slug: p.slug, content: content(), status: "published" });
  assert.equal(edited.ok, false, "sửa tiêu đề sau khi duyệt phải chặn đăng");
  assert.equal((await reloaded(p.id)).status, "draft");
});

test("Admin có quyền đăng bài AI khi đã có kiểm duyệt và duyệt đúng nội dung hiện tại", async () => {
  current = ADMIN;
  const p = await aiDraft("admin-publish");
  await withReviewedHumanReview(p.id);
  assert.equal((await drafts.approveDraftAction(p.id)).ok, true);
  const post = await reloaded(p.id);
  const r = await blog.savePostAction(p.id, { title: post.title, slug: post.slug, content: post.content, excerpt: post.excerpt, status: "published" });
  assert.equal(r.ok, true, r.ok ? "" : r.message);
  assert.equal((await reloaded(p.id)).status, "published");
});

test("Quản trị AI (seo.manage) chỉ admin; biên tập viên bị từ chối", async () => {
  const form = new FormData();
  form.set("automation_paused", "on");
  current = EDITOR;
  const denied = await studioSettings.saveStudioSettingsAction({ ok: false, message: "" }, form);
  assert.equal(denied.ok, false);
  current = ADMIN;
  const allowedGate = await studioSettings.saveStudioSettingsAction({ ok: false, message: "" }, form);
  assert.notEqual(allowedGate.message, "Tài khoản của bạn không có quyền thực hiện thao tác này.");
});

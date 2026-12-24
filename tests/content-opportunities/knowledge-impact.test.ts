import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import { EMPTY_PAYLOAD, validatePayload, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import { contentHash } from "@/lib/content-knowledge/workflow";
import { publicCategoryUrl } from "@/lib/content-opportunities/topic-input";
import { gateFor, promptDigest, readKnowledgeUsage, GATE_MESSAGES_VI, type KnowledgeUsage } from "@/lib/content-opportunities/knowledge-usage";

/**
 * Nhóm 5B (hoàn thiện) — ảnh hưởng có chọn lọc của thay đổi tri thức lên đề cương.
 * Resolver thật, store Local thật, researchBrief thật với OpenAI mock (fetch giả, có đếm và ghi request).
 * Không gọi API thật.
 */

const INTERNAL_MARKER = "NOI-BO-CHI-NHAN-4471";
const ACTOR = { email: "qa@vexim.test", name: "QA" };
const REVIEWER = "reviewer@vexim.test";
const DB_FILE = path.join(process.cwd(), "data", "local-db.json");

let store: DataStore;
let svc: typeof import("@/lib/content-opportunities/service");
let KB: ReturnType<typeof import("@/lib/seo-kb/kb-loader").loadKnowledgeBase>;

before(async () => {
  svc = await import("@/lib/content-opportunities/service");
  KB = (await import("@/lib/seo-kb/kb-loader")).loadKnowledgeBase(path.join(process.cwd(), "docs/seo-knowledge-base"));
});

beforeEach(async () => {
  const g = globalThis as Record<string, unknown>;
  delete g.__veximLocal;
  delete g.__veximLocalMigrated;
  fs.rmSync(DB_FILE, { force: true });
  store = (await import("@/lib/db/local")).localStore;
});

function payload(p: { overview?: string; buyer?: string; notes?: string }): CategoryKnowledgePayload {
  const e = structuredClone(EMPTY_PAYLOAD);
  if (p.overview) e.industry_overview = p.overview;
  e.buyer_questions = [p.buyer ?? "Cần kiểm tra điều gì khi mua lô hàng này?"];
  if (p.notes) e.editorial_guidance = [p.notes];
  e.section_usage = { overview: "public", buyer_questions: "public", risks: "public", notes: "internal" };
  const checked = validatePayload(e);
  if (!checked.ok) throw new Error(`fixture sai: ${checked.errors.join("; ")}`);
  return checked.value;
}

async function draft(categoryId: string, pl: CategoryKnowledgePayload) {
  const existing = (await store.listCategoryKnowledgeVersions()).filter((v) => v.category_id === categoryId);
  const r = await store.insertCategoryKnowledgeVersion({
    category_id: categoryId, version: existing.length + 1, revision: 1, state: "PENDING_REVIEW", origin: "manual", payload: pl,
    content_hash: contentHash(pl), change_reason: "seed", created_by: "seed@vexim.test", updated_by: null,
    submitted_by: "seed@vexim.test", submitted_at: new Date().toISOString(), approved_by: null, approved_at: null, approved_hash: null, approval_scope: null,
  });
  if (!r.ok) throw new Error(`seed thất bại: ${r.reason}`);
  return r.row;
}

/** Duyệt qua đường nguyên tử thật; bản đang hoạt động được SUPERSEDED trong cùng giao dịch. */
async function approve(categoryId: string, pl: CategoryKnowledgePayload) {
  const row = await draft(categoryId, pl);
  return approveRow(row.id);
}

async function approveRow(id: string) {
  const rows = await store.listCategoryKnowledgeVersions();
  const row = rows.find((v) => v.id === id);
  if (!row) throw new Error("không thấy bản");
  const active = rows.find((v) => v.category_id === row.category_id && v.state === "APPROVED");
  const r = await store.approveCategoryKnowledgeAtomic({
    id, expectedRevision: row.revision, expectedActiveId: active?.id ?? null, expectedHash: row.content_hash,
    scope: "general", actor: REVIEWER,
  });
  if (!r.ok) throw new Error(`duyệt thất bại: ${r.reason}`);
  return r.row;
}

async function seedTree() {
  const parent = await store.createCategory({ slug: "cashew", name_i18n: { vi: "Hạt điều", en: "Cashew" }, status: "published", is_published: true, parent_id: null });
  const child = await store.createCategory({ slug: "cashew-roasted", name_i18n: { vi: "Hạt điều rang muối" }, status: "published", is_published: true, parent_id: parent.id });
  const unrelated = await store.createCategory({ slug: "pepper", name_i18n: { vi: "Tiêu đen" }, status: "published", is_published: true, parent_id: null });
  return { parent: parent.id, child: child.id, unrelated: unrelated.id };
}

async function currentUsage(categoryId: string): Promise<KnowledgeUsage | null> {
  const ctx = await svc.loadOpportunityContext(store);
  const bk = await svc.resolveBriefKnowledge(store, ctx, categoryId, "PURCHASE_PREPARATION", new Date("2026-12-18T03:00:00Z"));
  return bk.usage;
}

/** Snapshot giống hệt luồng lập đề cương: lưu vào meta như saveBrief. */
async function snapshotFor(categoryId: string) {
  const u = await currentUsage(categoryId);
  return { knowledge_usage: u } as Record<string, unknown>;
}

async function changeOf(meta: Record<string, unknown>, categoryId: string) {
  const ctx = await svc.loadOpportunityContext(store);
  return svc.briefKnowledgeChange(store, { meta, status: "PENDING_REVIEW" }, { category_id: categoryId, intent: "PURCHASE_PREPARATION" }, ctx, new Date("2026-12-18T03:00:00Z"));
}

// ---------- Ảnh hưởng có chọn lọc ----------

test("Ngành cha đổi nội dung kế thừa: đề cương ngành con được báo quan trọng", async () => {
  const { parent, child } = await seedTree();
  await approve(parent, payload({ overview: "Tổng quan hạt điều v1" }));
  const meta = await snapshotFor(child);
  assert.equal((await changeOf(meta, child)).change.level, "none");
  await approve(parent, payload({ overview: "Tổng quan hạt điều v2 đã đổi nội dung" }));
  const after = await changeOf(meta, child);
  assert.equal(after.change.level, "important");
  assert.equal(after.gates?.approval.allowed, false);
});

test("Ngành con đã ghi đè nội dung: đổi ở cha không đánh dấu sai đề cương của con", async () => {
  const { parent, child } = await seedTree();
  await approve(parent, payload({ overview: "Tổng quan cha v1" }));
  await approve(child, payload({ overview: "Tổng quan riêng của ngành con" }));
  const meta = await snapshotFor(child);
  await approve(parent, payload({ overview: "Tổng quan cha v2 khác hẳn" }));
  const result = await changeOf(meta, child);
  assert.equal(result.change.level, "none", "nội dung con đã ghi đè không được đổi theo cha");
});

test("Ngành không liên quan không bị ảnh hưởng khi ngành khác đổi", async () => {
  const { parent, unrelated } = await seedTree();
  await approve(parent, payload({ overview: "Tổng quan cha v1" }));
  await approve(unrelated, payload({ overview: "Tiêu đen v1" }));
  const meta = await snapshotFor(unrelated);
  await approve(parent, payload({ overview: "Tổng quan cha v2" }));
  assert.equal((await changeOf(meta, unrelated)).change.level, "none");
});

test("Nội dung nội bộ đổi không ảnh hưởng đề cương công khai", async () => {
  const { parent, child } = await seedTree();
  await approve(parent, payload({ overview: "Tổng quan công khai", notes: `Ghi chú nội bộ ${INTERNAL_MARKER}` }));
  const meta = await snapshotFor(child);
  await approve(parent, payload({ overview: "Tổng quan công khai", notes: `Ghi chú nội bộ đã sửa ${INTERNAL_MARKER}-2` }));
  assert.equal((await changeOf(meta, child)).change.level, "none");
});

test("Đổi metadata hoặc version ID nhưng nội dung hiệu lực giống nhau: không cảnh báo sai", async () => {
  const { parent, child } = await seedTree();
  await approve(parent, payload({ overview: "Tổng quan giữ nguyên" }));
  const meta = await snapshotFor(child);
  const before = readKnowledgeUsage(meta);
  assert.ok(before);
  // Duyệt lại đúng nội dung: version và versionId đổi, nội dung hiệu lực không đổi.
  await approve(parent, payload({ overview: "Tổng quan giữ nguyên" }));
  const now = await currentUsage(child);
  assert.ok(now);
  assert.notEqual(now.versions[0].versionId, before.versions[0].versionId, "versionId phải đã đổi để kiểm thử có ý nghĩa");
  assert.equal((await changeOf(meta, child)).change.level, "none");
});

test("Bản nháp chờ duyệt không được coi là tri thức đã dùng", async () => {
  const { parent, child } = await seedTree();
  await approve(parent, payload({ overview: "Tổng quan đã duyệt" }));
  const meta = await snapshotFor(child);
  await draft(parent, payload({ overview: "Bản chờ duyệt không được dùng" }));
  assert.equal((await changeOf(meta, child)).change.level, "none");
});

// ---------- researchBrief với OpenAI mock: đường thật ----------

interface Captured { body: string; calls: number }

function briefResponse(topicId: string, categoryUrl: string): Response {
  const payloadJson = {
    version: "1.0", topic_id: topicId, status: "HOLD", existing_url: null, category_url: categoryUrl,
    query: "cashew guide", related_queries: [], buyer: "b", decision: "d", h1: "cashew guide",
    outline: [{ heading: "Một heading thứ nhất", answer_goal: "a" }, { heading: "Heading thứ hai đủ dài", answer_goal: "b" }],
    sources: [], claims: [], cta: { label: "Xem", url: categoryUrl }, blockers: ["còn thiếu nguồn"],
  };
  return new Response(JSON.stringify({
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(payloadJson) }] }],
    usage: { input_tokens: 2000, output_tokens: 300, input_tokens_details: { cached_tokens: 0 } },
  }), { status: 200, headers: { "content-type": "application/json" } });
}

async function topicFor(slug: string, query: string): Promise<string> {
  const created = await svc.createManualTopic({ query, categorySlug: slug, format: "guide" }, ACTOR, store);
  if (!created.ok) throw new Error(created.message);
  const id = (created as unknown as { value: { id: string } }).value.id;
  const ok = await svc.setTopicStatus(id, "approved", ACTOR, store);
  assert.equal(ok.ok, true);
  return id;
}

function mockFetch(captured: Captured, onCall?: () => Promise<void>, topicId?: () => string) {
  return (async (_url: unknown, init: { body?: string } = {}) => {
    captured.calls += 1;
    captured.body = String(init.body ?? "");
    if (onCall) await onCall();
    return briefResponse(topicId?.() ?? "", publicCategoryUrl("cashew-roasted"));
  }) as unknown as typeof fetch;
}

test("researchBrief: snapshot khớp đúng đoạn tri thức gửi trong request; không lộ nội bộ", async () => {
  const { parent, child } = await seedTree();
  await approve(parent, payload({ overview: "Tổng quan công khai cho AI", notes: `Ghi chú nội bộ ${INTERNAL_MARKER}` }));
  const topicId = await topicFor("cashew-roasted", "cashew roasted guide digest");
  const captured: Captured = { body: "", calls: 0 };
  const res = await svc.researchBrief(topicId, ACTOR, { store, apiKey: "test-key", fetchImpl: mockFetch(captured, undefined, () => topicId), kb: KB, sleep: async () => undefined });
  assert.equal(res.ok, true, res.ok ? "" : res.message);
  assert.equal(captured.calls, 1, "đúng một lần gọi AI");
  assert.equal(captured.body.includes(INTERNAL_MARKER), false, "ghi chú nội bộ không được vào request");
  assert.equal(captured.body.includes("Tổng quan công khai cho AI"), true, "tri thức công khai phải vào request");

  const briefs = await store.listSeoBriefs();
  const brief = briefs.find((b) => b.topic_id === topicId);
  assert.ok(brief);
  const usage = readKnowledgeUsage(brief.meta);
  assert.ok(usage, "snapshot phải được ghi khi AI trả đề cương");
  // Digest tính lại từ đúng đoạn văn bản đã gửi (JSON của request có escape; kiểm bằng chuỗi con đã lọc).
  const ctx = await svc.loadOpportunityContext(store);
  const bk = await svc.resolveBriefKnowledge(store, ctx, child, "PURCHASE_PREPARATION", new Date());
  assert.equal(usage.promptDigest, bk.usage?.promptDigest, "snapshot phải khớp tri thức hiện tại đã lọc");
  assert.equal(promptDigest("sai") === usage.promptDigest, false);
  const stored = JSON.stringify(brief.meta);
  assert.equal(stored.includes(INTERNAL_MARKER), false, "meta không được chứa nội dung nội bộ");
  assert.equal(stored.includes("Tổng quan công khai cho AI"), false, "meta không chứa nội dung tri thức, chỉ digest");
});

test("researchBrief: tri thức đổi trong lúc AI đang chạy được phát hiện đúng", async () => {
  const { parent, child } = await seedTree();
  await approve(parent, payload({ overview: "Tổng quan trước khi AI chạy" }));
  const topicId = await topicFor("cashew-roasted", "cashew roasted guide during run");
  const captured: Captured = { body: "", calls: 0 };
  const res = await svc.researchBrief(topicId, ACTOR, {
    store, apiKey: "test-key", kb: KB, sleep: async () => undefined,
    fetchImpl: mockFetch(captured, async () => {
      // Trong lúc AI đang chạy, người duyệt đưa bản tri thức mới của ngành cha.
      await approve(parent, payload({ overview: "Tổng quan đổi giữa chừng" }));
    }, () => topicId),
  });
  assert.equal(res.ok, true, res.ok ? "" : res.message);
  const brief = (await store.listSeoBriefs()).find((b) => b.topic_id === topicId);
  assert.ok(brief);
  const ctx = await svc.loadOpportunityContext(store);
  const status = await svc.briefKnowledgeChange(store, brief, { category_id: child, intent: "PURCHASE_PREPARATION" }, ctx, new Date());
  assert.equal(status.change.level, "important", "snapshot lúc gọi AI khác tri thức hiện tại: phải báo");
  assert.equal(status.gates?.approval.allowed, false);
});

// ---------- Cổng mức C và đề cương cũ ----------

test("Mức C: thu hồi quyền, nguồn bắt buộc mất/hết hạn, ngành không công khai đều chặn; đề cương cũ chỉ bị chặn ở AI Writer", () => {
  const usage = (over: Partial<KnowledgeUsage> = {}): KnowledgeUsage => ({
    version: 3, resolvedAt: "2026-12-18T00:00:00Z", resolverVersion: "r", policyVersion: "p", promptDigest: "d1",
    sections: { terminology: "t1", buyerQuestions: "b1" }, requiredSourceIds: ["s1"],
    industry: null, category: null, path: [], versions: [{ categoryId: "cashew", versionId: "v", version: 1, contentHash: "h", name: "Hạt điều", inherited: true }],
    attributes: [], expiredSourceIds: [], permissions: { terminology: true, buyerQuestions: true }, ...over,
  });
  const stored = usage();
  const revoked = gateFor({ stored, current: usage({ sections: { buyerQuestions: "b1" }, permissions: { terminology: false, buyerQuestions: true } }), categoryPublic: true, verificationFailed: false }, "approval");
  assert.equal(revoked.allowed ? "" : revoked.reason, "usage_revoked");
  const withdrawn = gateFor({ stored, current: usage({ requiredSourceIds: [] }), categoryPublic: true, verificationFailed: false }, "approval");
  assert.equal(withdrawn.allowed ? "" : withdrawn.reason, "source_withdrawn");
  const expired = gateFor({ stored, current: usage({ expiredSourceIds: ["s1"] }), categoryPublic: true, verificationFailed: false }, "writer");
  assert.equal(expired.allowed ? "" : expired.reason, "source_expired");
  const evidence = gateFor({ stored, current: usage({ sections: { terminology: "t1" } }), categoryPublic: true, verificationFailed: false }, "approval");
  assert.equal(evidence.allowed ? "" : evidence.reason, "knowledge_changed", "mất nội dung khi quyền vẫn công khai là B: chặn duyệt đến khi rà soát, không phải C");
  const hidden = gateFor({ stored, current: stored, categoryPublic: false, verificationFailed: false }, "approval");
  assert.equal(hidden.allowed ? "" : hidden.reason, "category_not_public");
  const unknown = gateFor({ stored, current: stored, categoryPublic: true, verificationFailed: true }, "writer");
  assert.equal(unknown.allowed ? "" : unknown.reason, "verification_failed");
  const legacyApproval = gateFor({ stored: null, current: stored, categoryPublic: true, verificationFailed: false }, "approval");
  assert.equal(legacyApproval.allowed, true, "đề cương cũ vẫn duyệt được để giữ lịch sử");
  const legacyWriter = gateFor({ stored: null, current: stored, categoryPublic: true, verificationFailed: false }, "writer");
  assert.equal(legacyWriter.allowed ? "" : legacyWriter.reason, "unverified_legacy");
  const changed = gateFor({ stored, current: usage({ promptDigest: "d2" }), categoryPublic: true, verificationFailed: false }, "writer");
  assert.equal(changed.allowed ? "" : changed.reason, "knowledge_changed");
  for (const r of Object.values(GATE_MESSAGES_VI)) assert.ok(r.length > 20);
});

test("Đề cương cũ không có snapshot: không tạo snapshot giả và không báo sai", async () => {
  const { child } = await seedTree();
  const ctx = await svc.loadOpportunityContext(store);
  const status = await svc.briefKnowledgeChange(store, { meta: {}, status: "PENDING_REVIEW" }, { category_id: child, intent: "PURCHASE_PREPARATION" }, ctx, new Date());
  assert.equal(status.change.level, "unrecorded");
  assert.equal(status.stored, null);
  assert.equal(status.gates?.writer.allowed, false);
});

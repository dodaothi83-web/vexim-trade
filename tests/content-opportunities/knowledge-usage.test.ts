import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import { EMPTY_PAYLOAD, validatePayload, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import { contentHash } from "@/lib/content-knowledge/workflow";
import {
  compareKnowledgeUsage, knowledgeUsageView, readKnowledgeUsage, type KnowledgeUsage,
} from "@/lib/content-opportunities/knowledge-usage";

/**
 * Nhóm 5B: "kiến thức đã dùng" của đề cương.
 * Phần thuần kiểm snapshot và so sánh; phần store kiểm đường đi thật (Local) với resolver thật.
 * Không gọi AI. Ngành cụ thể chỉ là fixture kiểm thử.
 */

const DB_FILE = path.join(process.cwd(), "data", "local-db.json");
after(() => { fs.rmSync(DB_FILE, { force: true }); });

const NOW = new Date("2026-12-18T03:00:00Z");
const ACTOR = { email: "manager@vexim.test", name: "QA", role: "admin" };

function base(over: Partial<KnowledgeUsage> = {}): KnowledgeUsage {
  return {
    version: 1,
    resolvedAt: NOW.toISOString(),
    resolverVersion: "knowledge-resolver-4b2.1",
    policyVersion: "global-policy-4b2.1",
    fingerprint: "fp-1",
    industry: { categoryId: "cashew", name: "Hạt điều" },
    category: { categoryId: "cashew-roasted", name: "Hạt điều rang muối" },
    path: [{ categoryId: "cashew", name: "Hạt điều", archived: false }, { categoryId: "cashew-roasted", name: "Hạt điều rang muối", archived: false }],
    versions: [{ categoryId: "cashew", versionId: "v-1", version: 1, contentHash: "h1", name: "Hạt điều", inherited: true }],
    attributes: [{ key: "grade", label: "Cấp hạt", dataType: "text", unit: null, comparable: true, publicVisible: true }],
    expiredSourceIds: [],
    ...over,
  };
}

test("So sánh: không đổi thì không báo; đổi bản tri thức đang dùng thì quan trọng", () => {
  const stored = base();
  assert.equal(compareKnowledgeUsage(stored, base({ resolvedAt: "2026-12-30T00:00:00Z" })).level, "none");
  const newer = base({ fingerprint: "fp-2", versions: [{ categoryId: "cashew", versionId: "v-2", version: 2, contentHash: "h2", name: "Hạt điều", inherited: true }] });
  const change = compareKnowledgeUsage(stored, newer);
  assert.equal(change.level, "important");
  assert.ok(change.reasons.includes("versions"));
});

test("Đổi định nghĩa thuộc tính, cấu trúc danh mục, nguồn hết hạn, chính sách: đều quan trọng", () => {
  const stored = base();
  assert.equal(compareKnowledgeUsage(stored, base({ fingerprint: "x", attributes: [{ ...stored.attributes[0], label: "Hạng mới" }] })).level, "important");
  assert.equal(compareKnowledgeUsage(stored, base({ fingerprint: "x", path: [stored.path[0]] })).level, "important");
  assert.equal(compareKnowledgeUsage(stored, base({ fingerprint: "x", expiredSourceIds: ["src-1"] })).level, "important");
  assert.equal(compareKnowledgeUsage(stored, base({ fingerprint: "x", policyVersion: "global-policy-x" })).level, "important");
});

test("Fingerprint đổi nhưng các phần quan trọng giữ nguyên: chỉ là thay đổi nhỏ", () => {
  const change = compareKnowledgeUsage(base(), base({ fingerprint: "fp-other" }));
  assert.equal(change.level, "minor");
});

test("Đề cương cũ không có snapshot: không tự báo thay đổi", () => {
  assert.equal(compareKnowledgeUsage(null, base()).level, "unrecorded");
  assert.equal(readKnowledgeUsage({ kb_version: "1.0" }), null);
  assert.equal(readKnowledgeUsage({ knowledge_usage: { version: 99 } }), null);
  assert.equal(readKnowledgeUsage({ knowledge_usage: base() })?.fingerprint, "fp-1");
});

test("Dữ liệu hiển thị không chứa hash, fingerprint, ID hay tên trường nội bộ", () => {
  const view = knowledgeUsageView(base(), (iso) => `NGÀY:${iso.slice(0, 10)}`);
  assert.ok(view);
  const text = JSON.stringify(view);
  for (const banned of ["h1", "fp-1", "v-1", "cashew-roasted", "content_hash", "fingerprint", "version_id", "knowledge_usage"]) {
    assert.equal(text.includes(`"${banned}"`), false, `lộ ${banned}`);
  }
  assert.deepEqual(view.sources, [{ label: "Kế thừa từ Hạt điều", version: 1 }]);
  assert.deepEqual(view.attributes, [{ label: "Cấp hạt", unit: null }]);
});

// ---- Store Local thật + resolver thật ----

let store: DataStore;
let svc: typeof import("@/lib/content-opportunities/service");

before(async () => {
  svc = await import("@/lib/content-opportunities/service");
});

async function newStore(): Promise<DataStore> {
  const g = globalThis as Record<string, unknown>;
  delete g.__veximLocal;
  delete g.__veximLocalMigrated;
  fs.rmSync(DB_FILE, { force: true });
  store = (await import("@/lib/db/local")).localStore;
  return store;
}

function payloadWith(text: string): CategoryKnowledgePayload {
  const p = structuredClone(EMPTY_PAYLOAD);
  p.industry_overview = text;
  p.buyer_questions = ["Cần kiểm tra điều gì khi mua lô hàng này?"];
  p.section_usage = { overview: "public", buyer_questions: "public" };
  const checked = validatePayload(p);
  if (!checked.ok) throw new Error(`fixture sai: ${checked.errors.join("; ")}`);
  return checked.value;
}

/** Bản chờ duyệt (đã gửi duyệt), đúng trạng thái trước khi duyệt nguyên tử. */
async function draft(categoryId: string, text: string) {
  const existing = (await store.listCategoryKnowledgeVersions()).filter((v) => v.category_id === categoryId);
  const payload = payloadWith(text);
  const r = await store.insertCategoryKnowledgeVersion({
    category_id: categoryId, version: existing.length + 1, revision: 1, state: "PENDING_REVIEW", origin: "manual", payload,
    content_hash: contentHash(payload), change_reason: "seed", created_by: "seed@vexim.test", updated_by: null,
    submitted_by: "seed@vexim.test", submitted_at: new Date().toISOString(), approved_by: null, approved_at: null, approved_hash: null, approval_scope: null,
  });
  if (!r.ok) throw new Error(`seed thất bại: ${r.reason}`);
  return r.row;
}

/** Duyệt qua đường nguyên tử thật: bản đang hoạt động được SUPERSEDED trong cùng giao dịch. */
async function approve(categoryId: string, text: string) {
  const row = await draft(categoryId, text);
  return approveDraft(row.id);
}

async function approveDraft(id: string) {
  const rows = await store.listCategoryKnowledgeVersions();
  const row = rows.find((v) => v.id === id);
  if (!row) throw new Error("không thấy bản nháp");
  const active = rows.find((v) => v.category_id === row.category_id && v.state === "APPROVED");
  const r = await store.approveCategoryKnowledgeAtomic({
    id, expectedRevision: row.revision, expectedActiveId: active?.id ?? null, expectedHash: row.content_hash,
    scope: "general", actor: "reviewer@vexim.test",
  });
  if (!r.ok) throw new Error(`duyệt thất bại: ${r.reason}`);
  return r.row;
}

async function seedTree() {
  await newStore();
  const parent = await store.createCategory({ slug: "cashew", name_i18n: { vi: "Hạt điều", en: "Cashew" }, status: "published", is_published: true, parent_id: null });
  const child = await store.createCategory({ slug: "cashew-roasted", name_i18n: { vi: "Hạt điều rang muối" }, status: "published", is_published: true, parent_id: parent.id });
  return { parent: parent.id, child: child.id };
}

async function briefFor(categoryId: string, usage: KnowledgeUsage | null, status = "PENDING_REVIEW") {
  const topic = { category_id: categoryId, intent: "PURCHASE_PREPARATION" as const };
  return { meta: { knowledge_usage: usage }, status, topic };
}

test("Store: snapshot từ resolver thật; cập nhật bản đã duyệt thì báo quan trọng; bản nháp không báo", async () => {
  const { parent, child } = await seedTree();
  await approve(parent, "Tổng quan ngành hạt điều v1.");
  const ctx = await svc.loadOpportunityContext(store);
  // Chụp snapshot giống luồng lập đề cương (resolve lúc tạo).
  const { buildKnowledgeUsage } = await import("@/lib/content-opportunities/knowledge-usage");
  const { resolveFromStoredData } = await import("@/lib/content-knowledge/adapter");
  const versionRows = await store.listCategoryKnowledgeVersions();
  const resolved = resolveFromStoredData({ categories: ctx.categories, versionRows, products: ctx.products, request: { categoryId: child, taskType: "CONTENT_BRIEF", language: "en", searchIntent: "PURCHASE_PREPARATION", audience: "internal" } });
  const usage = buildKnowledgeUsage(resolved.result, NOW);
  assert.ok(usage);
  assert.equal(usage.versions.length, 1);
  assert.equal(usage.versions[0].inherited, true, "bản của cha phải được đánh dấu kế thừa");
  assert.equal(usage.industry?.name, svc.categoryName(ctx.categories.find((c) => c.id === parent)));

  const brief = await briefFor(child, usage);
  const same = await svc.briefKnowledgeChange(store, brief, brief.topic, ctx, NOW);
  assert.equal(same.change.level, "none");

  // Bản nháp mới của cha (chưa duyệt): không được resolve, không báo thay đổi.
  const pending = await draft(parent, "Bản nháp chưa duyệt");
  const ctx2 = await svc.loadOpportunityContext(store);
  const draftOnly = await svc.briefKnowledgeChange(store, brief, brief.topic, ctx2, NOW);
  assert.equal(draftOnly.change.level, "none");

  // Duyệt bản nháp: bản cha đang dùng đổi, đề cương phải được báo.
  await approveDraft(pending.id);
  const ctx3 = await svc.loadOpportunityContext(store);
  const changed = await svc.briefKnowledgeChange(store, brief, brief.topic, ctx3, NOW);
  assert.equal(changed.change.level, "important");
  assert.ok(changed.change.reasons.includes("versions"));
});

test("Store: đề cương đã lưu trữ không báo; đề cương cũ không có snapshot không báo", async () => {
  const { child } = await seedTree();
  const ctx = await svc.loadOpportunityContext(store);
  const archived = await svc.briefKnowledgeChange(store, await briefFor(child, null, "ARCHIVED"), { category_id: child, intent: "PURCHASE_PREPARATION" }, ctx, NOW);
  assert.equal(archived.change.level, "none");
  const legacy = await svc.briefKnowledgeChange(store, await briefFor(child, null), { category_id: child, intent: "PURCHASE_PREPARATION" }, ctx, NOW);
  assert.equal(legacy.change.level, "unrecorded");
});

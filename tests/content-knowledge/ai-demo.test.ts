import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import { EMPTY_PAYLOAD, validatePayload, type CategoryKnowledgePayload } from "@/lib/content-knowledge/schema";
import { contentHash } from "@/lib/content-knowledge/workflow";

/**
 * Demo bốn ngành ưu tiên (fixture kiểm thử, không phải dữ liệu thật) và chỉnh sửa trước khi áp dụng.
 * Chỉ mock OpenAI (fetch giả). Store Local thật.
 */

const DB_FILE = path.join(process.cwd(), "data", "local-db.json");
const ACTOR = { email: "manager@vexim.test", role: "admin" };
const NOW = new Date("2026-12-18T03:00:00Z");
let store: DataStore;
let svc: typeof import("@/lib/content-knowledge/ai-proposal-service");

before(async () => { svc = await import("@/lib/content-knowledge/ai-proposal-service"); });
after(() => { fs.rmSync(DB_FILE, { force: true }); });

async function newStore() {
  delete (globalThis as Record<string, unknown>).__veximLocal;
  delete (globalThis as Record<string, unknown>).__veximLocalMigrated;
  fs.rmSync(DB_FILE, { force: true });
  store = (await import("@/lib/db/local")).localStore;
  return store;
}

const ok = (items: unknown[]) => new Response(JSON.stringify({
  output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ items }) }] }],
  usage: { input_tokens: 1500, output_tokens: 300, input_tokens_details: { cached_tokens: 0 } },
}), { status: 200, headers: { "content-type": "application/json" } });

function mockFetch(items: unknown[]) {
  const bodies: string[] = [];
  const fetchImpl = (async (_u: string, init?: RequestInit) => { bodies.push(String(init?.body ?? "")); return ok(items); }) as unknown as typeof fetch;
  return { fetchImpl, bodies };
}
const deps = (fetchImpl: typeof fetch) => ({ store, fetchImpl, sleep: async () => {}, apiKey: "test-key", now: () => NOW });

async function approve(categoryId: string, p: Partial<CategoryKnowledgePayload>) {
  const payload = validatePayload({ ...structuredClone(EMPTY_PAYLOAD), ...p, section_usage: { overview: "public", terminology: "public", buyer_questions: "public" } });
  if (!payload.ok) throw new Error(payload.errors.join("; "));
  const version = (await store.listCategoryKnowledgeVersions()).filter((v) => v.category_id === categoryId).length + 1;
  const r = await store.insertCategoryKnowledgeVersion({
    category_id: categoryId, version, revision: 1, state: "APPROVED", origin: "manual", payload: payload.value,
    content_hash: contentHash(payload.value), change_reason: "seed", created_by: "seed", updated_by: null, submitted_by: null,
    submitted_at: null, approved_by: "reviewer@vexim.test", approved_at: NOW.toISOString(), approved_hash: contentHash(payload.value), approval_scope: "general",
  });
  if (!r.ok) throw new Error(r.reason);
}

// Bốn ngành fixture: mỗi ngành có một dấu riêng để kiểm tra không lẫn.
const INDUSTRIES = {
  cashew: { slug: "cashew", name: "Hạt điều", marker: "MARK-CASHEW-1", approved: { industry_overview: "Hạt điều nguyên nhân MARK-CASHEW-1 được phân loại theo số hạt." } },
  kraft: { slug: "kraft-bags", name: "Túi giấy kraft", marker: "MARK-KRAFT-2", approved: null },
  bamboo: { slug: "bamboo-boards", name: "Thớt tre", marker: "MARK-BAMBOO-3", approved: null },
  fasteners: { slug: "fasteners", name: "Ốc vít công nghiệp", marker: "MARK-FASTENERS-4", approved: { industry_overview: "Ốc vít công nghiệp MARK-FASTENERS-4 có nhiều cấp bền." } },
} as const;

async function seedAll() {
  await newStore();
  const ids: Record<string, string> = {};
  for (const [key, ind] of Object.entries(INDUSTRIES)) {
    const c = await store.createCategory({ slug: ind.slug, name_i18n: { vi: ind.name }, status: "published", is_published: true, parent_id: null });
    ids[key] = c.id;
    if (ind.approved) await approve(c.id, ind.approved);
  }
  return ids;
}

const itemsFor = (name: string) => [
  { section: "terminology", field: "terminology", title: `Thuật ngữ ${name}`, text: `Mô tả thuật ngữ của ${name}.`, basis: "verify", source_id: null, verify_note: "Cần đối chiếu." },
  { section: "buyer_questions", field: "buyer_questions", title: "", text: `Người mua ${name} hỏi về quy cách đóng gói?`, basis: "expert_question", source_id: null, verify_note: "" },
];

test("demo bốn ngành: mỗi ngành đề xuất riêng, request không chứa dấu của ngành khác, số lần gọi AI đúng", async () => {
  const ids = await seedAll();
  for (const [key, ind] of Object.entries(INDUSTRIES)) {
    const { fetchImpl, bodies } = mockFetch(itemsFor(ind.name));
    const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: ids[key], scope: ind.approved ? "missing" : "overall", requestId: `demo-${key}-0001` });
    assert.equal(out.ok, true, `${key}: ${JSON.stringify(out)}`);
    if (!out.ok) continue;
    assert.equal(bodies.length, 1, `${key}: đúng một lần gọi AI`);
    assert.equal(out.job.status, "succeeded");
    assert.equal(out.job.result!.items.length, 2);
    for (const [other, o] of Object.entries(INDUSTRIES)) {
      if (other === key) continue;
      assert.ok(!bodies[0].includes(o.marker), `${key} không được gửi dấu của ${other}`);
    }
    if (ind.approved) assert.ok(bodies[0].includes(ind.marker), `${key} gửi kiến thức công khai của chính mình`);
  }
  // Đếm reserve/settle: mỗi ngành một dòng ok (một reserve, một settle).
  const rows = (await store.listAiUsage({ limit: 100 })).filter((r) => r.feature === "knowledge");
  assert.equal(rows.length, 4);
  assert.ok(rows.every((r) => r.status === "ok"));
});

test("demo: danh mục Ốc vít công nghiệp (thiếu kiến thức) chỉ đề xuất nhóm còn thiếu; áp dụng vào bản nháp có tách mục", async () => {
  const ids = await seedAll();
  const { fetchImpl, bodies } = mockFetch(itemsFor(INDUSTRIES.fasteners.name));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: ids.fasteners, scope: "missing", requestId: "demo-fast-0002" });
  if (!out.ok) throw new Error("setup");
  const req = JSON.parse(JSON.parse(bodies[0]).input) as { requested_sections: string[] };
  assert.ok(!req.requested_sections.includes("overview"), "tổng quan đã có nên không đề xuất lại");
  const applied = await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: ids.fasteners, jobId: out.job.id, itemIds: ["p0"] });
  assert.equal(applied.ok, true);
  const draft = (await store.listCategoryKnowledgeVersions()).find((v) => v.category_id === ids.fasteners && v.state === "DRAFT")!;
  assert.equal((draft.payload as CategoryKnowledgePayload).terminology.length, 1);
  assert.equal((draft.payload as CategoryKnowledgePayload).industry_overview, INDUSTRIES.fasteners.approved.industry_overview, "không ghi đè tổng quan đã duyệt");
});

test("chỉnh sửa trước khi áp dụng: nội dung đã sửa được áp dụng; sửa thành chứa tự xác nhận hoặc kinh nghiệm Vexim thì bị chặn", async () => {
  const ids = await seedAll();
  const { fetchImpl } = mockFetch(itemsFor(INDUSTRIES.bamboo.name));
  const out = await svc.requestProposal(deps(fetchImpl), ACTOR, { categoryId: ids.bamboo, scope: "overall", requestId: "demo-bamboo-0003" });
  if (!out.ok) throw new Error("setup");

  const bad = await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: ids.bamboo, jobId: out.job.id, itemIds: ["p1"], edits: { p1: { text: "Đã được xác minh bởi chuyên gia." } } });
  assert.equal(bad.ok, false);
  const bad2 = await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: ids.bamboo, jobId: out.job.id, itemIds: ["p1"], edits: { p1: { text: "Vexim đã giao hàng cho khách này." } } });
  assert.equal(bad2.ok, false);
  assert.equal((await store.listCategoryKnowledgeVersions()).filter((v) => v.state === "DRAFT").length, 0, "lỗi kiểm tra không tạo bản nháp");

  const good = await svc.applyProposal(deps(fetchImpl), ACTOR, { categoryId: ids.bamboo, jobId: out.job.id, itemIds: ["p1"], edits: { p1: { text: "Người mua thớt tre hỏi về xử lý bề mặt trước khi đóng gói?" } } });
  assert.equal(good.ok, true);
  const draft = (await store.listCategoryKnowledgeVersions()).find((v) => v.category_id === ids.bamboo && v.state === "DRAFT")!;
  const questions = (draft.payload as CategoryKnowledgePayload).buyer_questions;
  assert.ok(questions.some((q) => q.includes("xử lý bề mặt")), "nội dung đã sửa vào bản nháp");
  assert.ok(!questions.some((q) => q.includes("quy cách đóng gói")), "nội dung gốc không được dùng khi đã sửa");
});

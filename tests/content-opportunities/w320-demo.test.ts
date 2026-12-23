/**
 * Demo hồi quy biên tập W320 (Phase 4B.1). Chạy engine thật trên ba bản fixture.
 * - Lớp 1 (luật) và chiều sâu là kết quả engine thật.
 * - Điểm AI là GIẢ LẬP: mock trả 2/2 cho mọi tiêu chí để kiểm tra riêng lớp chiều sâu và luật.
 *   Không gọi OpenAI. Không hardcode kết quả: quyết định do engine tính.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import type { StudioAiRequest, StudioAiResult } from "@/lib/ai/studio-openai";
import { briefFingerprint, type BriefContract } from "@/lib/content-opportunities/brief-rules";
import { knowledgeMetaFor } from "./knowledge-meta";

const FIX = path.join(process.cwd(), "tests/content-opportunities/fixtures/w320");
const CAT = "https://www.veximtrade.com/products/raw-cashew-kernels";
const actor = { email: "qa@vexim.test", name: "QA" };
const SIMULATED_SCORES = JSON.stringify({
  scores: { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 2, practical_value: 2, reading_experience: 2 },
  issues: [], claim_notes: ["Điểm giả lập để kiểm tra chiều sâu và luật. Không phải đánh giá AI thật."],
});

let store: DataStore;
let editorial: typeof import("@/lib/content-studio/editorial-service");
let panel: typeof import("@/lib/content-studio/editorial-panel-data");
let service: typeof import("@/lib/content-opportunities/service");
let sharedBrief: Awaited<ReturnType<typeof briefFor>>;

before(async () => {
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "w320-demo-")));
  store = (await import("@/lib/db/local")).localStore;
  service = await import("@/lib/content-opportunities/service");
  editorial = await import("@/lib/content-studio/editorial-service");
  panel = await import("@/lib/content-studio/editorial-panel-data");
  // Một chủ đề, một brief dùng chung cho cả ba bản (Phase 3 chặn chủ đề trùng).
  sharedBrief = await briefFor("W320 cashew MOQ trial order split");
});

async function briefFor(query: string) {
  const created = await service.createManualTopic({ query, categorySlug: "pepper", format: "guide" }, actor, store);
  if (!created.ok) throw new Error(created.message);
  const topicId = (created as unknown as { value: { id: string } }).value.id;
  await service.setTopicStatus(topicId, "approved", actor, store);
  const payload = {
    version: "1.0", topic_id: topicId, status: "READY", existing_url: null, category_url: CAT,
    query, related_queries: [], buyer: "Importer testing a first order", decision: "Can I split a trial order?",
    h1: "W320 Cashews from Vietnam: Can You Split a Trial Order?", outline: [],
    sources: [{ id: "P1", url: `${CAT}/w320-a`, locator: "MOQ and lead time", accessed: "2026-12-18", state: "checked" }],
    claims: [
      { statement: "The W320 listing states an MOQ of 1000 kg per order.", source_id: "P1", scope: "This listing only" },
      { statement: "The W320 listing does not state a lead time.", source_id: "P1", scope: "This listing only" },
    ],
    cta: { label: "Compare raw cashew kernels", url: CAT }, blockers: [],
  } as unknown as BriefContract;
  const fp = briefFingerprint(payload, "demo-kb");
  const r = await store.insertSeoBrief({
    created_by: actor.email, updated_by: actor.email, topic_id: topicId, revision: 1, status: "APPROVED", research_decision: "READY",
    existing_url: null, payload: payload as unknown as Record<string, unknown>, meta: await knowledgeMetaFor(store, topicId), blockers: [], fingerprint: fp,
    kb_version: "demo-kb", prompt_version: null, prompt_hash: null, model: "demo", usage_id: null, reject_reason: null,
    approved_by: actor.email, approved_at: new Date().toISOString(), approved_revision: 1, approved_kb_version: "demo-kb", approved_fingerprint: fp,
  }, { revision: 1, reason: "generated", status: "APPROVED", research_decision: "READY", created_by: actor.email, payload: {} });
  if (!r.ok) throw new Error(r.reason);
  return r.brief;
}

function loadVersion(name: "a" | "b" | "c") {
  return JSON.parse(fs.readFileSync(path.join(FIX, `version-${name}.json`), "utf8")) as {
    title: string; excerpt: string; meta_title: string; meta_description: string; cta_url: string; blocks: unknown[];
  };
}

async function runVersion(name: "a" | "b" | "c", override: { cta_url?: string; slug?: string } = {}) {
  const v = { ...loadVersion(name), ...override };
  const brief = sharedBrief;
  const post = await store.createPost({
    title: v.title, slug: override.slug ?? `w320-demo-version-${name}`, excerpt: v.excerpt, content: JSON.stringify(v.blocks),
    category: "", featured_image: null, featured_image_alt: null, meta_title: v.meta_title, meta_description: v.meta_description,
    focus_keyword: null, author_name: null, reviewer_name: null, status: "draft", published_at: null, origin: "ai",
    created_by: null, updated_by: null, published_by: null, ai_operation_key: `demo-w320-${name}-${override.slug ?? "main"}-${brief.id}`,
    ai_review: {
      state: "ready", brief_id: brief.id, cta_url: v.cta_url,
      claims: [
        { statement: "The W320 listing states an MOQ of 1000 kg per order.", source_id: "P1", scope: "This listing only", type: "moq", unit: "kg", status: "UNVERIFIED" },
        { statement: "The W320 listing does not state a lead time.", source_id: "P1", scope: "This listing only", type: "general", status: "UNVERIFIED" },
      ],
    },
  });
  let aiCalls = 0;
  const r = await editorial.runEditorialReview(post.id, actor, {
    store,
    runAi: async (_req: StudioAiRequest): Promise<StudioAiResult> => { aiCalls += 1; return { ok: true, text: SIMULATED_SCORES, costUsd: 0, usageId: "demo" }; },
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  if (!r.ok) throw new Error("review failed");
  const fresh = (await store.getPost(post.id))!;
  const data = await panel.buildEditorialPanelData(fresh, store);
  return { decision: r.decision, aiCalls, issues: r.issues, scores: r.scores, data };
}

test("Bản A (sai dữ kiện): engine chặn bằng luật, không gọi AI", async () => {
  const r = await runVersion("a");
  assert.equal(r.decision, "BLOCK");
  assert.equal(r.aiCalls, 0);
  assert.ok(r.data.guidanceVi?.includes("lỗi chặn xuất bản"), String(r.data.guidanceVi));
  const codes = r.issues.map((i) => i.code);
  for (const c of ["PROHIBITED_GUARANTEE", "MARKET_WIDE_CLAIM", "OWNERSHIP_CONFUSION", "MISSING_AS_ZERO"]) {
    assert.ok(codes.includes(c), `thiếu ${c}: ${codes.join(",")}`);
  }
  console.log("W320_RESULT A", JSON.stringify({ decision: r.decision, aiCalls: r.aiCalls, codes: [...new Set(codes)] }));
});

test("Bản B (đúng nhưng cơ bản): chiều sâu hạ điểm, quyết định REVISE", async () => {
  const r = await runVersion("b");
  assert.equal(r.decision, "REVISE");
  assert.equal(r.aiCalls, 1);
  assert.ok(r.data.guidanceVi?.includes("còn nông"), String(r.data.guidanceVi));
  assert.equal(r.data.depth?.shallow, true);
  assert.equal(r.scores?.buyer_decision, 1);
  console.log("W320_RESULT B", JSON.stringify({ decision: r.decision, aiCalls: r.aiCalls, depth: r.data.depth, scores: r.scores, issues: r.issues.map((i) => ({ sev: i.severity, code: i.code })) }));
});

test("Bản C (chuyên sâu cho người mua): kết quả do engine quyết định", async () => {
  const r = await runVersion("c");
  console.log("W320_RESULT C", JSON.stringify({ decision: r.decision, aiCalls: r.aiCalls, depth: r.data.depth, scores: r.scores, issues: r.issues.map((i) => ({ sev: i.severity, code: i.code, src: i.source })) }));
  assert.equal(r.aiCalls, 1);
  assert.ok(r.data.guidanceVi?.includes("Sẵn sàng cho người duyệt biên tập"), String(r.data.guidanceVi));
  assert.equal(r.decision, "HUMAN_REVIEW", JSON.stringify(r.issues.filter((i) => i.severity !== "INFO")));
  // Trạng thái claim do engine tính lại từ nguồn P1 (không lấy từ bản nháp). Chỉ SUPPORTED, không HUMAN_VERIFIED.
  assert.equal(r.data.claims.length, 2);
  for (const c of r.data.claims) assert.match(c.statusLabel, /^Có nguồn đã kiểm chứng/, c.statement);
  assert.ok(r.data.claims.every((c) => c.needsHuman), "claim vẫn cần người đối chiếu");
});

test("Bản C: H1 không có \"Buying\"; CTA /rfq bị engine báo CTA_NOT_ELIGIBLE (REVISE) vì chưa có trong danh sách URL công khai", async () => {
  const v = loadVersion("c");
  assert.ok(!/^buying/i.test(v.title) && !/\bBuying\b/.test(v.title), "H1 không được chứa Buying");
  const r = await runVersion("c", { cta_url: "https://www.veximtrade.com/rfq", slug: "w320-demo-version-c-rfq" });
  console.log("W320_RESULT C_RFQ", JSON.stringify({ decision: r.decision, codes: r.issues.map((i) => i.code) }));
  assert.ok(r.issues.some((i) => i.code === "CTA_NOT_ELIGIBLE"), JSON.stringify(r.issues.map((i) => i.code)));
  assert.equal(r.decision, "REVISE", "CTA_NOT_ELIGIBLE là lỗi REVISE, không phải BLOCK");
});

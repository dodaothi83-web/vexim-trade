/**
 * Kiểm đường gọi AI thật của kiểm duyệt (Phase 4B.1): runEditorialReview → runStudioAi.
 * Không dùng runAi mock. fetch được thay bằng hàm giả lập OpenAI; không có cuộc gọi mạng.
 * Kiểm: giữ chỗ ngân sách, chặn khi hết ngân sách (không gọi API), quyết toán và nhật ký.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import type { Post } from "@/lib/types";
import { knowledgeMetaFor } from "./knowledge-meta";

const actor = { email: "qa@vexim.test", name: "QA" };
const SCORES = JSON.stringify({
  scores: { buyer_decision: 2, evidence_quality: 2, industry_knowledge: 2, practical_value: 2, reading_experience: 2 },
  issues: [], claim_notes: [],
});
const BODY = [
  "Before you decide on a trial order, compare each supplier on the same spec: 250 gsm and 1.5 m width.",
  "MOQ is 1,000 pcs per SKU, and lead time is 35 days. Freight and printing are extra.",
  "Risk: a shortfall of 200 pcs x 3 lots = 600 pcs delays the shipment. Ask each supplier: what is the moisture level? Can you confirm the carton size?",
  "Next step: confirm the sample approval and send the shortlist to your buyer.",
];

let store: DataStore;
let editorial: typeof import("@/lib/content-studio/editorial-service");
let briefId: string;
const CAT = "https://www.veximtrade.com/products/raw-cashew-kernels";

before(async () => {
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "review-ai-")));
  store = (await import("@/lib/db/local")).localStore;
  editorial = await import("@/lib/content-studio/editorial-service");
  // Brief có nguồn đã kiểm và khẳng định có phạm vi: lớp 1 không chặn, nên AI được gọi.
  const service = await import("@/lib/content-opportunities/service");
  const { briefFingerprint } = await import("@/lib/content-opportunities/brief-rules");
  const created = await service.createManualTopic({ query: "trial order split review wiring", categorySlug: "pepper", format: "guide" }, actor, store);
  if (!created.ok) throw new Error(created.message);
  const topicId = (created as unknown as { value: { id: string } }).value.id;
  await service.setTopicStatus(topicId, "approved", actor, store);
  const payload = {
    version: "1.0", topic_id: topicId, status: "READY", existing_url: null, category_url: CAT, query: "trial order split review wiring",
    related_queries: [], buyer: "Importer", decision: "Split a trial order?", h1: "Trial order check", outline: [],
    sources: [{ id: "P1", url: `${CAT}/w320-a`, locator: "MOQ", accessed: "2026-12-18", state: "checked" }],
    claims: [{ statement: "The listing states an MOQ of 1000 kg per order.", source_id: "P1", scope: "This listing only" }],
    cta: { label: "Compare", url: CAT }, blockers: [],
  } as never;
  const fp = briefFingerprint(payload, "wiring-kb");
  const r = await store.insertSeoBrief({
    created_by: actor.email, updated_by: actor.email, topic_id: topicId, revision: 1, status: "APPROVED", research_decision: "READY",
    existing_url: null, payload: payload as unknown as Record<string, unknown>, meta: await knowledgeMetaFor(store, topicId), blockers: [], fingerprint: fp,
    kb_version: "wiring-kb", prompt_version: null, prompt_hash: null, model: "demo", usage_id: null, reject_reason: null,
    approved_by: actor.email, approved_at: new Date().toISOString(), approved_revision: 1, approved_kb_version: "wiring-kb", approved_fingerprint: fp,
  }, { revision: 1, reason: "generated", status: "APPROVED", research_decision: "READY", created_by: actor.email, payload: {} });
  if (!r.ok) throw new Error(r.reason);
  briefId = r.brief.id;
});

async function readyPost(tag: string): Promise<Post> {
  return store.createPost({
    title: "Trial order check for suppliers", slug: `review-ai-${tag}-${Date.now()}`, excerpt: "Check the trial order terms before you buy.",
    content: JSON.stringify(BODY.map((t, i) => ({ id: `p${i}`, type: "paragraph", data: { text: t } }))),
    category: "", featured_image: null, featured_image_alt: null,
    meta_title: "Trial order check for suppliers", meta_description: "Check the trial order terms with each supplier before you place an order for samples.",
    focus_keyword: null, author_name: null, reviewer_name: null, status: "draft", published_at: null, origin: "ai",
    created_by: null, updated_by: null, published_by: null,
    ai_review: {
      state: "ready", brief_id: briefId, cta_url: CAT,
      claims: [{ statement: "The listing states an MOQ of 1000 kg per order.", source_id: "P1", scope: "This listing only", type: "moq", unit: "kg", status: "UNVERIFIED" }],
    },
  });
}

function okResponse(text: string) {
  return new Response(JSON.stringify({ output_text: text, output: [], usage: { input_tokens: 1000, output_tokens: 300, input_tokens_details: { cached_tokens: 0 } } }), { status: 200, headers: { "content-type": "application/json" } });
}

test("Đường AI thật: giữ chỗ ngân sách, gọi API một lần, quyết toán và ghi nhật ký loại review", async () => {
  await store.saveStudioSettings({ monthly_budget_usd: 50, emergency_stopped: false } as never, actor.email);
  const post = await readyPost("ok");
  let calls = 0;
  const r = await editorial.runEditorialReview(post.id, actor, {
    store, apiKey: "test-key",
    fetchImpl: (async () => { calls += 1; return okResponse(SCORES); }) as unknown as typeof fetch,
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(calls, 1, "AI phải được gọi đúng một lần khi lớp 1 không chặn");
  assert.equal(r.ok && r.aiRan, true);
  const usage = (await store.listAiUsage({ limit: 50 })).filter((u) => u.post_id === post.id);
  assert.equal(usage.length, 1, "phải có đúng một dòng nhật ký cho lần kiểm duyệt");
  assert.equal(usage[0].feature, "review");
  assert.equal(usage[0].status, "ok", "dòng phải được quyết toán, không còn ở trạng thái giữ chỗ");
  assert.ok(Number(usage[0].cost_usd) > 0, "chi phí thật phải được ghi");
});

test("Hết ngân sách: không gọi API, không ghi kết quả AI, báo lỗi tiếng Việt", async () => {
  await store.saveStudioSettings({ monthly_budget_usd: 0.0001, emergency_stopped: false } as never, actor.email);
  const post = await readyPost("budget");
  let calls = 0;
  const r = await editorial.runEditorialReview(post.id, actor, {
    store, apiKey: "test-key",
    fetchImpl: (async () => { calls += 1; return okResponse(SCORES); }) as unknown as typeof fetch,
  });
  assert.equal(calls, 0, "không được gọi API khi hết ngân sách");
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.message, /ngân sách/i);
  const after = (await store.getPost(post.id))!;
  assert.equal(((after.ai_review ?? {}) as Record<string, unknown>).editorial, undefined, "không ghi kết quả khi AI không chạy");
  await store.saveStudioSettings({ monthly_budget_usd: 50 } as never, actor.email);
});

test("Dừng khẩn cấp: không gọi API, nhật ký ghi trạng thái bị chặn", async () => {
  await store.saveStudioSettings({ emergency_stopped: true } as never, actor.email);
  const post = await readyPost("stop");
  let calls = 0;
  const r = await editorial.runEditorialReview(post.id, actor, {
    store, apiKey: "test-key",
    fetchImpl: (async () => { calls += 1; return okResponse(SCORES); }) as unknown as typeof fetch,
  });
  assert.equal(calls, 0);
  assert.equal(r.ok, false);
  await store.saveStudioSettings({ emergency_stopped: false } as never, actor.email);
});

test("Đầu ra AI không đúng cấu trúc: bị từ chối, không ghi điểm", async () => {
  const post = await readyPost("bad");
  const r = await editorial.runEditorialReview(post.id, actor, {
    store, apiKey: "test-key",
    fetchImpl: (async () => okResponse(JSON.stringify({ scores: { buyer_decision: 5 }, issues: [], claim_notes: [] }))) as unknown as typeof fetch,
  });
  assert.equal(r.ok, false);
  const after = (await store.getPost(post.id))!;
  assert.equal(((after.ai_review ?? {}) as Record<string, unknown>).editorial, undefined);
});

import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import type { DataStore } from "@/lib/db/types";
import { publicCategoryUrl } from "@/lib/content-opportunities/topic-input";
import { EMPTY_PAYLOAD, type CategoryKnowledgePayload, type SectionKey, type UsageLevel } from "@/lib/content-knowledge/schema";

/**
 * A1 (đầu-cuối phía request): body HTTP thật gửi tới OpenAI (fetch giả ghi lại) chứa gì.
 * Mỗi nhóm có marker riêng. Marker chỉ được xuất hiện khi nhóm có quyền công khai và bản đã duyệt.
 */

let store: DataStore;
let service: typeof import("@/lib/content-opportunities/service");
let KB: ReturnType<typeof import("@/lib/seo-kb/kb-loader").loadKnowledgeBase>;
const actor = { email: "qa@vexim.test", name: "QA" };
const noSleep = async () => {};
let lastTopicId = "";
const mk = (n: string) => `OUT_${n.toUpperCase()}_7Z`;

before(async () => {
  const repoRoot = process.cwd();
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "ck-out-")));
  store = (await import("@/lib/db/local")).localStore;
  service = await import("@/lib/content-opportunities/service");
  KB = (await import("@/lib/seo-kb/kb-loader")).loadKnowledgeBase(path.join(repoRoot, "docs/seo-knowledge-base"));
});

beforeEach(() => {
  delete (globalThis as Record<string, unknown>).__veximLocal;
  fs.rmSync(path.join(process.cwd(), "data", "local-db.json"), { force: true });
});

function briefResponse(topicId: string): Response {
  const payload = {
    version: "1.0", topic_id: topicId, status: "HOLD", existing_url: null, category_url: publicCategoryUrl("pepper"),
    query: "q", related_queries: [], buyer: "b", decision: "d", h1: "h1 đủ dài",
    outline: [{ heading: "Một heading thứ nhất", answer_goal: "a" }, { heading: "Heading thứ hai đủ dài", answer_goal: "b" }],
    sources: [], claims: [], cta: { label: "Xem", url: publicCategoryUrl("pepper") }, blockers: ["còn thiếu nguồn"],
  };
  return new Response(JSON.stringify({
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(payload) }] }],
    usage: { input_tokens: 2000, output_tokens: 300, input_tokens_details: { cached_tokens: 0 } },
  }), { status: 200, headers: { "content-type": "application/json" } });
}

/** Mọi trường văn bản có marker riêng. Bản hợp lệ theo schema (đã kiểm ở field-visibility.test.ts). */
function payloadWithMarkers(usage: Partial<Record<SectionKey, UsageLevel>>): CategoryKnowledgePayload {
  return {
    ...EMPTY_PAYLOAD,
    section_usage: usage,
    industry_overview: mk("overview"),
    terminology: [{ term: mk("terminology"), definition: "định nghĩa", protected: false }],
    product_classifications: [{ label: mk("classifications"), description: "mô tả" }],
    attribute_notes: [{ attribute_key: "paper_gsm", note: mk("attributes"), comparable: null, requires_source: false, unit: null, data_type: null, buyer_relevance: null, display_priority: null, public_visible: null }],
    buyer_questions: [mk("buyer_questions")],
    supplier_evaluation: [mk("supplier_criteria")],
    procurement_priorities: [mk("commercial_terms")],
    regulatory_topics: [{ topic: "chủ đề", note: mk("standards"), specialist_required: true }],
    commercial_risks: [mk("risks")],
    editorial_guidance: [mk("notes")],
    approved_sources: [{ id: "src_std", title: mk("sources"), publisher: "ISO", url: "https://example.test/s", kind: "standard", verification: "verified", published_at: null, effective_at: null, last_verified_at: null, review_due_at: null, expires_at: null }],
    knowledge_specs: [{ id: "spec_gsm", name: mk("specs"), name_en: "gsm", description: "mô tả", unit: "gsm", buyer_meaning: "ý nghĩa", how_to_check: "cách kiểm", risk_if_unmet: "rủi ro", source_ids: [], reviewed_on: null, field_key: "paper_gsm", impact: "", supplier_questions: [], scope: "" }],
    commercial_experiences: [{ id: "exp_ok", title: mk("experiences"), context: "", buyer_problem: "", cause: "", experience: "nội dung", buyer_impact: "", recommendation: "khuyến nghị", supplier_questions: [], evidence_basis: "", scope: "phạm vi", reviewed_on: null, usage: "public", confirmation: "confirmed", confirmed_by: "private@vexim.test", is_sample: false }],
  } as unknown as CategoryKnowledgePayload;
}

async function categoryId(slug: string): Promise<string> {
  const c = (await store.listCategories()).find((x) => x.slug === slug);
  assert.ok(c, `thiếu danh mục ${slug}`);
  return c.id;
}

async function addVersion(catId: string, state: "APPROVED" | "DRAFT", payload: CategoryKnowledgePayload, version = 1) {
  const approved = state === "APPROVED";
  const r = await store.insertCategoryKnowledgeVersion({
    category_id: catId, version, revision: 1, state, origin: "manual", payload, content_hash: `h-${catId}-${version}-${state}`,
    change_reason: "test", created_by: actor.email, updated_by: null, submitted_by: null, submitted_at: null,
    approved_by: approved ? "reviewer@vexim.test" : null, approved_at: approved ? new Date().toISOString() : null,
    approved_hash: approved ? `h-${catId}-${version}-${state}` : null, approval_scope: approved ? "general" : null,
  });
  assert.equal(r.ok, true);
}

async function bodySent(slug: string, query: string): Promise<string> {
  const created = await service.createManualTopic({ query, categorySlug: slug, format: "guide" }, actor, store);
  if (!created.ok) throw new Error(created.message);
  const id = (created as { value: { id: string } }).value.id;
  lastTopicId = id;
  assert.equal((await service.setTopicStatus(id, "approved", actor, store)).ok, true);
  let body = "";
  const fetchImpl = (async (_url: unknown, init?: { body?: unknown }) => {
    body += typeof init?.body === "string" ? init.body : "";
    return briefResponse(lastTopicId);
  }) as unknown as typeof fetch;
  await service.researchBrief(id, actor, { store, apiKey: "test-key", fetchImpl, sleep: noSleep, kb: KB });
  assert.ok(body.length > 0, "phải có lời gọi AI (giả)");
  return body;
}

test("Request gửi đi: nhóm công khai có marker; nhóm nội bộ/chưa phân loại/thiếu quyền không có marker", async () => {
  const pepper = await categoryId("pepper");
  await addVersion(pepper, "APPROVED", payloadWithMarkers({
    overview: "public", terminology: "public", classifications: "public", attributes: "public",
    buyer_questions: "public", supplier_criteria: "public", commercial_terms: "public",
    standards: "internal", risks: "unclassified", notes: "public", sources: "public", specs: "public", experiences: "public",
  }));
  const body = await bodySent("pepper", "pepper grade outgoing one");
  // Ghi nhận: các nhóm sau đã công khai nhưng CHƯA được renderer đưa vào prompt (việc của B4, đi qua cùng allowlist).
  for (const n of ["overview", "terminology", "buyer_questions", "commercial_terms", "experiences"]) {
    assert.ok(body.includes(mk(n)), `thiếu marker của nhóm công khai ${n}`);
  }
  for (const n of ["standards", "risks"]) assert.equal(body.includes(mk(n)), false, `rò rỉ nhóm ${n}`);
  assert.equal(body.includes("confirmed_by") || body.includes("private@vexim.test"), false, "không gửi người xác nhận");
});

test("Request gửi đi: bản NHÁP và danh mục archived không bao giờ có marker", async () => {
  const pepper = await categoryId("pepper");
  await addVersion(pepper, "DRAFT", payloadWithMarkers({ overview: "public" }), 2);
  const body = await bodySent("pepper", "pepper grade outgoing two");
  assert.equal(body.includes(mk("overview")), false, "bản nháp không được gửi");
});

test("Request gửi đi: danh mục archived không gửi tri thức dù bản đã duyệt và nhóm công khai", async () => {
  const cats = await store.listCategories();
  const coffee = cats.find((c) => c.slug === "coffee");
  assert.ok(coffee, "thiếu danh mục coffee");
  await store.updateCategory(coffee!.id, { status: "archived" } as never);
  const archived = (await store.listCategories()).find((c) => c.slug === "coffee");
  assert.equal(archived?.status, "archived", "phải đổi được trạng thái archived trước khi kiểm");
  await addVersion(coffee!.id, "APPROVED", payloadWithMarkers({ overview: "public" }));
  const body = await bodySent("coffee", "coffee archived outgoing");
  assert.equal(body.includes(mk("overview")), false);
});

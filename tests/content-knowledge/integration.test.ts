import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import { publicCategoryUrl } from "@/lib/content-opportunities/topic-input";
import { EMPTY_PAYLOAD } from "@/lib/content-knowledge/schema";

/**
 * Kiểm chứng tích hợp thật: researchBrief (Content Opportunities → Content Brief Engine)
 * phải gọi resolver theo categoryId và đưa đúng tri thức đã DUYỆT vào prompt gửi AI.
 * Không gọi API thật: fetch giả ghi lại nội dung gửi đi.
 */

let store: DataStore;
let service: typeof import("@/lib/content-opportunities/service");
let KB: ReturnType<typeof import("@/lib/seo-kb/kb-loader").loadKnowledgeBase>;
const actor = { email: "qa@vexim.test", name: "QA" };
const noSleep = async () => {};
const APPROVED_MARKER = "ZETA-APPROVED-4B2";
const DRAFT_MARKER = "OMEGA-DRAFT-4B2";
let lastTopicId = "";

before(async () => {
  const repoRoot = process.cwd();
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "ck-int-")));
  store = (await import("@/lib/db/local")).localStore;
  service = await import("@/lib/content-opportunities/service");
  KB = (await import("@/lib/seo-kb/kb-loader")).loadKnowledgeBase(path.join(repoRoot, "docs/seo-knowledge-base"));
});

beforeEach(() => {
  delete (globalThis as Record<string, unknown>).__veximLocal;
  fs.rmSync(path.join(process.cwd(), "data", "local-db.json"), { force: true });
});

function briefResponse(): Response {
  const payload = {
    version: "1.0", topic_id: lastTopicId, status: "HOLD", existing_url: null,
    category_url: publicCategoryUrl("pepper"),
    query: "grade guide", related_queries: [], buyer: "b", decision: "d", h1: "grade guide",
    outline: [{ heading: "Một heading thứ nhất", answer_goal: "a" }, { heading: "Heading thứ hai đủ dài", answer_goal: "b" }],
    sources: [], claims: [], cta: { label: "Xem", url: publicCategoryUrl("pepper") }, blockers: ["còn thiếu nguồn"],
  };
  return new Response(JSON.stringify({
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(payload) }] }],
    usage: { input_tokens: 2000, output_tokens: 300, input_tokens_details: { cached_tokens: 0 } },
  }), { status: 200, headers: { "content-type": "application/json" } });
}

async function categoryId(slug: string): Promise<string> {
  const c = (await store.listCategories()).find((x) => x.slug === slug);
  assert.ok(c, `thiếu danh mục seed ${slug}`);
  return c.id;
}

async function addVersion(catId: string, state: "APPROVED" | "DRAFT", marker: string) {
  const payload = { ...EMPTY_PAYLOAD, industry_overview: `Tổng quan ${marker}`, terminology: [{ term: marker, definition: "thuật ngữ thử nghiệm", protected: false }] };
  const approved = state === "APPROVED";
  const r = await store.insertCategoryKnowledgeVersion({
    category_id: catId, version: 1, revision: 1, state, origin: "manual", payload, content_hash: `h-${marker}`,
    change_reason: "test", created_by: actor.email, updated_by: null, submitted_by: null, submitted_at: null,
    approved_by: approved ? "reviewer@vexim.test" : null, approved_at: approved ? new Date().toISOString() : null,
    approved_hash: approved ? `h-${marker}` : null, approval_scope: approved ? "general" : null,
  });
  assert.equal(r.ok, true);
}

async function approvedTopic(slug: string, query: string): Promise<string> {
  const created = await service.createManualTopic({ query, categorySlug: slug, format: "guide" }, actor, store);
  if (!created.ok) throw new Error(created.message);
  const id = (created as { value: { id: string } }).value.id;
  lastTopicId = id;
  assert.equal((await service.setTopicStatus(id, "approved", actor, store)).ok, true);
  return id;
}

async function promptSentFor(slug: string, query: string): Promise<string> {
  const id = await approvedTopic(slug, query);
  let body = "";
  const fetchImpl = (async (_url: unknown, init?: { body?: unknown }) => {
    body += typeof init?.body === "string" ? init.body : "";
    return briefResponse();
  }) as unknown as typeof fetch;
  await service.researchBrief(id, actor, { store, apiKey: "test-key", fetchImpl, sleep: noSleep, kb: KB });
  assert.ok(body.length > 0, "phải có lời gọi AI (giả)");
  return body;
}

test("Dịch vụ thật gọi resolver: tri thức ĐÃ DUYỆT của đúng danh mục xuất hiện trong prompt", async () => {
  await addVersion(await categoryId("pepper"), "APPROVED", APPROVED_MARKER);
  const body = await promptSentFor("pepper", "pepper grade guide integration one");
  assert.ok(body.includes(APPROVED_MARKER), "tri thức đã duyệt phải được đưa vào prompt");
  assert.ok(body.includes("Category knowledge (resolved for this category)"));
});

test("Bản NHÁP không bao giờ được đưa vào prompt AI", async () => {
  await addVersion(await categoryId("pepper"), "DRAFT", DRAFT_MARKER);
  const body = await promptSentFor("pepper", "pepper grade guide integration two");
  assert.equal(body.includes(DRAFT_MARKER), false);
});

test("Danh mục chưa có tri thức: dùng kiến thức chung, không lấy nhầm tri thức ngành khác", async () => {
  await addVersion(await categoryId("pepper"), "APPROVED", APPROVED_MARKER);
  const body = await promptSentFor("coffee", "coffee grade guide integration three");
  assert.equal(body.includes(APPROVED_MARKER), false, "tri thức hồ tiêu không được lan sang cà phê");
});

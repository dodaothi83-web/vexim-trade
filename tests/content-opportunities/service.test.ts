import { test, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";

let store: DataStore;
let service: typeof import("@/lib/content-opportunities/service");
const actor = { email: "qa@vexim.test", name: "QA" };

let kb: ReturnType<typeof import("@/lib/seo-kb/kb-loader").loadKnowledgeBase>;

before(async () => {
  const repoRoot = process.cwd();
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "co-service-")));
  kb = (await import("@/lib/seo-kb/kb-loader")).loadKnowledgeBase(path.join(repoRoot, "docs/seo-knowledge-base"));
  store = (await import("@/lib/db/local")).localStore;
  service = await import("@/lib/content-opportunities/service");
});

const okFetchNever = (async () => {
  throw new Error("Không được gọi API trong test");
}) as unknown as typeof fetch;

test("Tìm cơ hội không gọi AI và chỉ tạo chủ đề cho ngành hàng công khai", async () => {
  const r = await service.discoverOpportunities(actor, store);
  assert.equal(r.ok, true);
  if (r.ok) assert.ok((r.value as { created: number }).created >= 0);
  const topics = await store.listSeoTopics();
  for (const t of topics.filter((x) => x.origin === "discovery")) {
    assert.ok(t.category_id, "chủ đề tìm kiếm phải gắn ngành hàng");
    assert.ok(t.intent, "phải có mục đích tìm kiếm");
  }
  // Chạy lại không tạo trùng.
  const again = await service.discoverOpportunities(actor, store);
  assert.equal(again.ok, true);
  if (again.ok) assert.equal((again.value as { created: number }).created, 0);
});

const payload = (h1: string) => ({
  version: "1.0", topic_id: "t", status: "HOLD", existing_url: null, category_url: "https://vexim.test/products/pepper",
  query: h1, related_queries: [], buyer: "b", decision: "d", h1,
  outline: [{ heading: "Một heading thứ nhất", answer_goal: "a" }, { heading: "Heading thứ hai đủ dài", answer_goal: "b" }],
  sources: [], claims: [], cta: { label: "Xem", url: "https://vexim.test/products/pepper" }, blockers: ["còn thiếu nguồn"],
});

test("Chủ đề chưa duyệt không được nghiên cứu; không gọi AI", async () => {
  const created = await service.createManualTopic({ query: "black pepper ASTA grades guide", categorySlug: "pepper", format: "guide" }, actor, store);
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const id = (created as { value: { id: string } }).value.id;
  const r = await service.researchBrief(id, actor, { store, apiKey: "test-key", fetchImpl: okFetchNever });
  assert.equal(r.ok, false);
});

test("Chủ đề đã duyệt: AI trả JSON sai cấu trúc thì không tạo đề cương, job ghi nhận thất bại", async () => {
  const created = await service.createManualTopic({ query: "black pepper piperine lab report", categorySlug: "pepper", format: "guide" }, actor, store);
  if (!created.ok) throw new Error(created.message);
  const id = (created as { value: { id: string } }).value.id;
  assert.equal((await service.setTopicStatus(id, "approved", actor, store)).ok, true);
  const badFetch = (async () => new Response(JSON.stringify({ output_text: "{\"not\":\"a brief\"}", output: [], usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
  const before = (await store.listSeoBriefs()).length;
  const r = await service.researchBrief(id, actor, { store, apiKey: "test-key", fetchImpl: badFetch, kb });
  assert.equal(r.ok, false);
  // Phải bị chặn ở kiểm tra nội bộ (không phải do thiếu KB), để test có ý nghĩa.
  if (!r.ok) assert.match(r.message, /kiểm tra nội bộ/);
  assert.equal((await store.listSeoBriefs()).length, before);
});

test("Đề cương chưa có bằng chứng không được duyệt", async () => {
  const topic = (await store.listSeoTopics()).find((t) => t.query === "black pepper ASTA grades guide");
  assert.ok(topic);
  const brief = await store.insertSeoBrief({
    created_by: actor.email, updated_by: actor.email, topic_id: topic!.id, revision: 1, status: "PENDING_REVIEW",
    research_decision: "HOLD", existing_url: null, payload: payload("Black pepper ASTA grades guide"), meta: {}, blockers: ["còn thiếu nguồn"], fingerprint: "f",
    kb_version: "1.0", prompt_version: null, prompt_hash: null, model: "gpt-6-luna", usage_id: null, reject_reason: null,
    approved_by: null, approved_at: null, approved_revision: null, approved_kb_version: null, approved_fingerprint: null,
  }, { revision: 1, reason: "generated", status: "PENDING_REVIEW", research_decision: "HOLD", created_by: actor.email, payload: {} });
  assert.equal(brief.ok, true);
  if (!brief.ok) return;
  const r = await service.approveBrief(brief.brief.id, actor, { store });
  assert.equal(r.ok, false);
});

test("Chỉnh sửa đề cương sai số heading bị từ chối", async () => {
  const topic = (await store.listSeoTopics()).find((t) => t.query === "black pepper ASTA grades guide");
  const brief = (await store.listSeoBriefs()).find((b) => b.topic_id === topic!.id);
  assert.ok(brief);
  const r = await service.editBrief(brief!.id, { outlineHeadings: ["Một heading", "Hai heading", "Ba heading"] }, actor, { store });
  assert.equal(r.ok, false);
});

test("Từ chối và duyệt có lý do rõ ràng", async () => {
  const topic = (await store.listSeoTopics()).find((t) => t.query === "black pepper ASTA grades guide");
  const brief = (await store.listSeoBriefs()).find((b) => b.topic_id === topic!.id);
  const short = await service.rejectBrief(brief!.id, "no", actor, store);
  assert.equal(short.ok, false);
  const ok = await service.rejectBrief(brief!.id, "Thiếu nguồn kiểm chứng", actor, store);
  assert.equal(ok.ok, true);
});

import { test, before } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import type { SeoTopicInput, SeoBriefInput } from "@/lib/types";

// Ghi dữ liệu thử vào thư mục tạm, không chạm data/local-db.json của dự án.
let store: DataStore;
before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "co-store-"));
  process.chdir(dir);
  const mod = await import("@/lib/db/local");
  store = mod.localStore;
});

function topic(over: Partial<SeoTopicInput> = {}): SeoTopicInput {
  return {
    created_by: "t@x", updated_by: "t@x", origin: "manual", source_key: null, kb_version: "1.0",
    query: "black pepper ASTA", normalized_key: "black pepper asta", related_queries: [], buyer_question: null,
    required_evidence: null, cta_label: null, reference_url: null, category_id: null, intent: "PRODUCT_SPECIFICATION",
    format: "guide", target_country: "Vietnam", language: "en", status: "candidate", priority_adjusted: false,
    parent_topic_id: null, existing_url: null, duplicate_decision: null, priority_score: 5, priority: "medium",
    priority_reason: null, reasons: [], ...over,
  };
}

function briefInput(topicId: string, over: Partial<SeoBriefInput> = {}): SeoBriefInput {
  return {
    created_by: "t@x", updated_by: "t@x", topic_id: topicId, revision: 1, status: "DRAFT", research_decision: "HOLD",
    existing_url: null, payload: { h1: "x" }, meta: {}, blockers: ["b"], fingerprint: "fp1", kb_version: "1.0",
    prompt_version: null, prompt_hash: null, model: "gpt-6-luna", usage_id: null, reject_reason: null,
    approved_by: null, approved_at: null, approved_revision: null, approved_kb_version: null, approved_fingerprint: null,
    ...over,
  };
}

const rev = (brief_id: string) => ({ brief_id, revision: 1, created_by: "t@x", reason: "generated" as const, status: "DRAFT" as const, research_decision: "HOLD" as const, payload: {} });

test("chống trùng source_key và normalized_key đang hoạt động", async () => {
  const a = await store.insertSeoTopics([topic({ source_key: "kb:K-1" })]);
  assert.equal(a.inserted.length, 1);
  const b = await store.insertSeoTopics([topic({ source_key: "kb:K-1", normalized_key: "other" })]);
  assert.equal(b.inserted.length, 0);
  assert.equal(b.conflicts[0].reason, "source_key");
  const c = await store.insertSeoTopics([topic({ source_key: null })]);
  assert.equal(c.inserted.length, 0);
  assert.equal(c.conflicts[0].reason, "active_key");
});

test("chủ đề đã lưu trữ không chặn chủ đề mới cùng khóa", async () => {
  const first = await store.insertSeoTopics([topic({ normalized_key: "archived one", source_key: "kb:A-1" })]);
  await store.updateSeoTopic(first.inserted[0].id, { status: "archived" });
  const again = await store.insertSeoTopics([topic({ normalized_key: "archived one", source_key: "kb:A-2" })]);
  assert.equal(again.inserted.length, 1);
});

test("đề cương: khóa lạc quan theo revision", async () => {
  const t = (await store.insertSeoTopics([topic({ normalized_key: "lock test", source_key: "kb:L-1" })])).inserted[0];
  const created = await store.insertSeoBrief(briefInput(t.id), rev("pending"));
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const again = await store.insertSeoBrief(briefInput(t.id), rev("pending"));
  assert.deepEqual(again, { ok: false, reason: "live_exists" });
  const first = await store.updateSeoBrief(created.brief.id, { status: "PENDING_REVIEW" }, 1);
  assert.equal(first.ok, true);
  const stale = await store.updateSeoBrief(created.brief.id, { status: "REJECTED" }, 1);
  assert.deepEqual(stale, { ok: false, reason: "stale" });
  const missing = await store.updateSeoBrief("nope", {}, 1);
  assert.deepEqual(missing, { ok: false, reason: "not_found" });
});

test("job nghiên cứu: chống trùng khóa yêu cầu và chống hai job đang chạy", async () => {
  const t = (await store.insertSeoTopics([topic({ normalized_key: "job test", source_key: "kb:J-1" })])).inserted[0];
  const j1 = await store.createSeoJob({ topic_id: t.id, kind: "research_brief", idempotency_key: "k1", created_by: "t@x" });
  assert.equal(j1.ok, true);
  const dupKey = await store.createSeoJob({ topic_id: t.id, kind: "research_brief", idempotency_key: "k1", created_by: "t@x" });
  assert.deepEqual(dupKey, { ok: false, reason: "duplicate_request" });
  const active = await store.createSeoJob({ topic_id: t.id, kind: "research_brief", idempotency_key: "k2", created_by: "t@x" });
  assert.deepEqual(active, { ok: false, reason: "active_job" });
  if (j1.ok) await store.updateSeoJob(j1.job.id, { status: "succeeded" });
  const after = await store.createSeoJob({ topic_id: t.id, kind: "research_brief", idempotency_key: "k3", created_by: "t@x" });
  assert.equal(after.ok, true);
  const list = await store.listSeoJobs({ topicId: t.id });
  assert.equal(list.length, 2);
});

test("lịch sử phiên bản được lưu theo thứ tự revision", async () => {
  const t = (await store.insertSeoTopics([topic({ normalized_key: "history test", source_key: "kb:H-1" })])).inserted[0];
  const b = await store.insertSeoBrief(briefInput(t.id), rev("x"));
  if (!b.ok) throw new Error("setup");
  // insertSeoBrief đã ghi revision 1; thêm revision 2 rồi kiểm tra thứ tự giảm dần.
  await store.addSeoBriefRevision({ ...rev(b.brief.id), revision: 2 });
  const revs = await store.listSeoBriefRevisions(b.brief.id);
  assert.deepEqual(revs.map((r) => r.revision), [2, 1]);
});

import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

import type { DataStore } from "@/lib/db/types";
import { monthStartIso } from "@/lib/content-studio/budget";
import { publicCategoryUrl } from "@/lib/content-opportunities/topic-input";
import { SAME_OPERATION_WINDOW_MS, STALE_JOB_MS, researchFingerprint, researchJobKey, researchOperationPrefix, isSameOperation, evidenceFingerprint } from "@/lib/content-opportunities/idempotency";

/**
 * Chống gọi AI trùng ở mức thao tác nghiên cứu đề cương. Không gọi API thật:
 * mọi lời gọi OpenAI đi qua fetch giả có đếm số lần.
 */

let store: DataStore;
let service: typeof import("@/lib/content-opportunities/service");
let kbLoader: typeof import("@/lib/seo-kb/kb-loader");
let KB: ReturnType<typeof import("@/lib/seo-kb/kb-loader").loadKnowledgeBase>;
const actor = { email: "qa@vexim.test", name: "QA" };
const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;

before(async () => {
  const repoRoot = process.cwd();
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "co-idem-")));
  store = (await import("@/lib/db/local")).localStore;
  service = await import("@/lib/content-opportunities/service");
  kbLoader = await import("@/lib/seo-kb/kb-loader");
  // KB đọc theo đường dẫn tuyệt đối từ repo, vì thư mục làm việc đã đổi sang thư mục tạm.
  KB = kbLoader.loadKnowledgeBase(path.join(repoRoot, "docs/seo-knowledge-base"));
});

// Mỗi ca bắt đầu từ kho cục bộ sạch (seed lại), để chủ đề của ca này không bị coi là trùng với ca khác.
beforeEach(() => {
  delete (globalThis as Record<string, unknown>).__veximLocal;
  fs.rmSync(path.join(process.cwd(), "data", "local-db.json"), { force: true });
});

// ---------- Hàm thuần ----------

const evidenceA = [
  { id: "e1", url: "https://veximtrade.com/products/pepper", locator: "moq", state: "checked", accessed: "2026-12-18" },
  { id: "e2", url: "https://veximtrade.com/products/pepper/2", locator: "spec", state: "checked", accessed: "2026-12-18" },
];
const base = {
  topicId: "topic-1", briefRevision: 0, evidence: evidenceA, kbVersion: "1.0", kbHash: "kb-hash",
  promptVersion: "p1", promptHash: "ph1", model: "gpt-6-luna",
};

test("Vân tay ổn định: cùng đầu vào cho cùng khóa, không phụ thuộc thứ tự bằng chứng", () => {
  const a = researchFingerprint(base);
  const b = researchFingerprint({ ...base, evidence: [...evidenceA].reverse() });
  assert.equal(a, b);
  assert.equal(a, researchFingerprint(base));
});

test("Ngày kiểm tra (accessed) không làm đổi khóa: không gọi lại trả phí mỗi ngày khi dữ liệu không đổi", () => {
  const nextDay = evidenceA.map((e) => ({ ...e, accessed: "2026-12-19" }));
  assert.equal(researchFingerprint(base), researchFingerprint({ ...base, evidence: nextDay }));
});

test("Dữ liệu đổi (trạng thái bằng chứng, đường dẫn) làm đổi khóa", () => {
  const stale = evidenceA.map((e, i) => (i === 0 ? { ...e, state: "expired" } : e));
  assert.notEqual(researchFingerprint(base), researchFingerprint({ ...base, evidence: stale }));
  const moved = evidenceA.map((e, i) => (i === 0 ? { ...e, url: "https://veximtrade.com/products/other" } : e));
  assert.notEqual(evidenceFingerprint(evidenceA), evidenceFingerprint(moved));
});

test("KB, prompt, model, revision đề cương làm đổi khóa", () => {
  const fp = researchFingerprint(base);
  assert.notEqual(fp, researchFingerprint({ ...base, kbVersion: "1.1" }));
  assert.notEqual(fp, researchFingerprint({ ...base, kbHash: "other" }));
  assert.notEqual(fp, researchFingerprint({ ...base, promptHash: "ph2" }));
  assert.notEqual(fp, researchFingerprint({ ...base, promptVersion: "p2" }));
  assert.notEqual(fp, researchFingerprint({ ...base, model: "gpt-x" }));
  assert.notEqual(fp, researchFingerprint({ ...base, briefRevision: 2 }));
});

test("Khóa job: tiền tố nhận đúng thao tác cùng vân tay, không nhầm sang chủ đề hoặc dữ liệu khác", () => {
  const fp = researchFingerprint(base);
  const prefix = researchOperationPrefix("topic-1", fp);
  assert.equal(researchJobKey("topic-1", fp, 0), `${prefix}0`);
  assert.equal(isSameOperation(researchJobKey("topic-1", fp, 3), prefix), true);
  assert.equal(isSameOperation(researchJobKey("topic-2", fp, 0), prefix), false);
  assert.equal(isSameOperation(researchJobKey("topic-1", researchFingerprint({ ...base, kbVersion: "2" }), 0), prefix), false);
  assert.equal(isSameOperation(null, prefix), false);
});

// ---------- Luồng nghiên cứu với fetch giả ----------

// Mã chủ đề của lần tạo gần nhất; phản hồi AI giả phải nhắc đúng mã này để qua kiểm tra nội bộ.
let lastTopicId = "";

function validBriefResponse(): Response {
  const categoryUrl = publicCategoryUrl("pepper");
  const payload = {
    version: "1.0", topic_id: lastTopicId, status: "HOLD", existing_url: null,
    category_url: categoryUrl,
    query: "black pepper grade guide", related_queries: [], buyer: "b", decision: "d", h1: "black pepper grade guide",
    outline: [{ heading: "Một heading thứ nhất", answer_goal: "a" }, { heading: "Heading thứ hai đủ dài", answer_goal: "b" }],
    sources: [], claims: [], cta: { label: "Xem", url: categoryUrl }, blockers: ["còn thiếu nguồn"],
  };
  return new Response(JSON.stringify({
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(payload) }] }],
    usage: { input_tokens: 2000, output_tokens: 300, input_tokens_details: { cached_tokens: 0 } },
  }), { status: 200, headers: { "content-type": "application/json" } });
}

function counting(make: () => Response | Error) {
  const f = { calls: 0 };
  const fetchImpl = (async () => {
    f.calls += 1;
    const r = make();
    if (r instanceof Error) throw r;
    return r;
  }) as unknown as typeof fetch;
  return { fetchImpl, counter: f };
}

async function approvedTopic(query: string): Promise<string> {
  const created = await service.createManualTopic({ query, categorySlug: "pepper", format: "guide" }, actor, store);
  if (!created.ok) throw new Error(created.message);
  const id = (created as { value: { id: string } }).value.id;
  lastTopicId = id;
  const approved = await service.setTopicStatus(id, "approved", actor, store);
  assert.equal(approved.ok, true);
  return id;
}

async function spentUsd(now = new Date()): Promise<number> {
  // Giữ chỗ 0 để đọc tổng đã chi trong tháng (không thay đổi số liệu).
  const r = await store.reserveAiBudget({
    feature: "research", model: "gpt-6-luna", estimateUsd: 0, limitUsd: 1e9, monthStart: monthStartIso(now),
    postId: null, actorName: null, priceVersion: "test", promptVersion: "test",
  });
  return r.spentUsd;
}

const noSleep = async () => undefined;
const deps = (fetchImpl: typeof fetch, extra: Record<string, unknown> = {}) => ({ store, apiKey: "test-key", fetchImpl, sleep: noSleep, kb: KB, ...extra });

test("Bấm đúp đồng thời: chỉ một lần gọi AI", async () => {
  const id = await approvedTopic("black pepper grade guide double click");
  const { fetchImpl, counter } = counting(() => validBriefResponse());
  const [a, b] = await Promise.all([
    service.researchBrief(id, actor, deps(fetchImpl)),
    service.researchBrief(id, actor, deps(fetchImpl)),
  ]);
  assert.equal(counter.calls, 1, "phải đúng một request trả phí");
  assert.equal([a, b].filter((r) => r.ok).length, 1);
});

test("Tải lại trang / gọi lại sau khi đã có đề cương: không gọi AI", async () => {
  const id = await approvedTopic("black pepper grade guide reload");
  const { fetchImpl, counter } = counting(() => validBriefResponse());
  assert.equal((await service.researchBrief(id, actor, deps(fetchImpl))).ok, true);
  assert.equal(counter.calls, 1);
  const again = await service.researchBrief(id, actor, deps(fetchImpl));
  assert.equal(again.ok, false);
  assert.equal(counter.calls, 1);
});

test("Lỗi mạng sau khi thử lại: giữ chỗ không được giải phóng; thử lại trong 10 phút bị chặn", async () => {
  const id = await approvedTopic("black pepper grade guide network");
  const net = counting(() => new TypeError("fetch failed"));
  const first = await service.researchBrief(id, actor, { ...deps(net.fetchImpl), now: new Date() });
  assert.equal(first.ok, false);
  assert.equal(net.counter.calls, 3, "runStudioAi thử lại tối đa 2 lần rồi dừng");
  const spentAfterFailure = await spentUsd();
  assert.ok(spentAfterFailure > 0, "chi phí không xác định phải được tính theo ước tính, không được giải phóng");

  const retry = counting(() => validBriefResponse());
  const blocked = await service.researchBrief(id, actor, deps(retry.fetchImpl));
  assert.equal(blocked.ok, false);
  assert.equal(retry.counter.calls, 0, "không gửi lại trong cửa sổ chống trùng");
});

test("Hết cửa sổ chống trùng: người dùng thử lại được, khóa mang số lần thử (n = 1)", async () => {
  const id = await approvedTopic("black pepper grade guide after window");
  const fail = counting(() => new Response("x", { status: 500 }));
  const now = new Date();
  await service.researchBrief(id, actor, { ...deps(fail.fetchImpl), now });
  const ok = counting(() => validBriefResponse());
  const later = new Date(now.getTime() + SAME_OPERATION_WINDOW_MS + MIN);
  const r = await service.researchBrief(id, actor, { ...deps(ok.fetchImpl), now: later });
  assert.equal(r.ok, true);
  assert.equal(ok.counter.calls, 1);
  const jobs = (await store.listSeoJobs({ topicId: id })).sort((a, b) => a.created_at.localeCompare(b.created_at));
  assert.equal(jobs.length, 2);
  assert.match(jobs[0].idempotency_key!, /#0$/);
  assert.match(jobs[1].idempotency_key!, /#1$/);
});

test("Job treo trước khi gọi AI: sau 15 phút được đánh dấu gián đoạn, chủ đề không bị khóa vĩnh viễn, không tính thêm chi phí", async () => {
  const id = await approvedTopic("black pepper grade guide interrupted");
  const crashBeforeAi: DataStore = {
    ...store,
    updateSeoJob: async (jobId: string, patch: Parameters<DataStore["updateSeoJob"]>[1]) => {
      if (patch.status === "running") throw new Error("tiến trình bị dừng");
      return store.updateSeoJob(jobId, patch);
    },
  } as DataStore;
  const now = new Date();
  const spentBefore = await spentUsd();
  await assert.rejects(service.researchBrief(id, actor, { store: crashBeforeAi, apiKey: "k", fetchImpl: counting(() => validBriefResponse()).fetchImpl, sleep: noSleep, kb: KB, now }));

  const soon = counting(() => validBriefResponse());
  const blocked = await service.researchBrief(id, actor, { ...deps(soon.fetchImpl), now: new Date(now.getTime() + MIN) });
  assert.equal(blocked.ok, false, "trong 15 phút vẫn coi là đang chạy");
  assert.equal(soon.counter.calls, 0);

  const later = new Date(now.getTime() + STALE_JOB_MS + MIN);
  const recovered = counting(() => validBriefResponse());
  const r = await service.researchBrief(id, actor, { ...deps(recovered.fetchImpl), now: later });
  assert.equal(r.ok, true);
  assert.equal(recovered.counter.calls, 1);
  const interrupted = (await store.listSeoJobs({ topicId: id })).filter((j) => j.error_code === "interrupted");
  assert.equal(interrupted.length, 1);
  assert.ok((await spentUsd()) >= spentBefore, "phục hồi job không làm giảm chi phí đã ghi nhận");
});

test("Gián đoạn sau khi giữ chỗ và trước khi quyết toán: giữ chỗ vẫn bị tính vào ngân sách", async () => {
  const id = await approvedTopic("black pepper grade guide reserved then crash");
  const spentBefore = await spentUsd();
  const crashed: DataStore = {
    ...store,
    settleAiUsage: async () => { throw new Error("mất kết nối cơ sở dữ liệu"); },
    updateSeoJob: async (jobId: string, patch: Parameters<DataStore["updateSeoJob"]>[1]) => {
      if (patch.status === "failed" || patch.status === "succeeded") throw new Error("tiến trình bị dừng");
      return store.updateSeoJob(jobId, patch);
    },
  } as DataStore;
  const now = new Date();
  // Phản hồi không hợp lệ: runStudioAi quyết toán (lỗi), job không kịp cập nhật → giữ nguyên "running".
  const badJson = counting(() => new Response(JSON.stringify({ output: [], usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 }));
  await assert.rejects(service.researchBrief(id, actor, { store: crashed, apiKey: "k", fetchImpl: badJson.fetchImpl, sleep: noSleep, kb: KB, now }));
  const reserved = await spentUsd();
  assert.ok(reserved > spentBefore, "giữ chỗ phải còn bị tính dù không quyết toán được");

  const later = new Date(now.getTime() + STALE_JOB_MS + MIN);
  const next = counting(() => validBriefResponse());
  await service.researchBrief(id, actor, { ...deps(next.fetchImpl), now: later });
  assert.ok((await spentUsd()) >= reserved, "chi phí cũ không được giải phóng khi phục hồi job");
});

test("Giữ chỗ ngân sách đồng thời: chỉ một yêu cầu vừa ngân sách được chấp nhận", async () => {
  const estimate = 0.01;
  const limit = estimate * 1.5;
  // Mốc đầu tháng giả lập ngay trước lần giữ chỗ, để các dòng của test này được tính vào tổng.
  await new Promise((resolve) => setTimeout(resolve, 5));
  const monthStart = new Date().toISOString();
  const results = await Promise.all([1, 2, 3].map(() => store.reserveAiBudget({
    feature: "research", model: "gpt-6-luna", estimateUsd: estimate, limitUsd: limit, monthStart,
    postId: null, actorName: null, priceVersion: "test", promptVersion: "test",
  })));
  assert.equal(results.filter((r) => r.ok).length, 1);
});

test("Nghiên cứu lại thủ công, dữ liệu không đổi: sau cửa sổ được phép, bấm đúp không tạo bản lưu trữ thừa", async () => {
  const id = await approvedTopic("black pepper grade guide manual again");
  const first = counting(() => validBriefResponse());
  assert.equal((await service.researchBrief(id, actor, deps(first.fetchImpl))).ok, true);
  const brief = (await store.listSeoBriefs()).find((b) => b.topic_id === id && b.status !== "ARCHIVED")!;
  assert.ok(brief);
  const revisionsBefore = (await store.listSeoBriefRevisions(brief.id)).length;

  const again = counting(() => validBriefResponse());
  const later = new Date(Date.now() + SAME_OPERATION_WINDOW_MS + MIN);
  const [a, b] = await Promise.all([
    service.researchBriefAgain(brief.id, actor, { ...deps(again.fetchImpl), now: later }),
    service.researchBriefAgain(brief.id, actor, { ...deps(again.fetchImpl), now: later }),
  ]);
  assert.equal(again.counter.calls, 1, "bấm đúp chỉ tạo một yêu cầu trả phí");
  assert.equal([a, b].filter((r) => r.ok).length, 1);
  const archivedRows = (await store.listSeoBriefs()).filter((x) => x.id === brief.id && x.status === "ARCHIVED");
  assert.equal(archivedRows.length, 1);
  const revisionsAfter = (await store.listSeoBriefRevisions(brief.id)).length;
  assert.equal(revisionsAfter, revisionsBefore + 1, "chỉ thêm đúng một bản lưu trữ");
});

test("Dữ liệu/KB đổi: nghiên cứu lại được phép ngay trong cửa sổ chống trùng", async () => {
  const id = await approvedTopic("black pepper grade guide kb changed");
  const first = counting(() => validBriefResponse());
  assert.equal((await service.researchBrief(id, actor, deps(first.fetchImpl))).ok, true);
  const brief = (await store.listSeoBriefs()).find((b) => b.topic_id === id && b.status !== "ARCHIVED")!;
  const changedKb = { ...KB, version: "1.0-test-changed", kbHash: "changed-hash" };
  const second = counting(() => validBriefResponse());
  const r = await service.researchBriefAgain(brief.id, actor, deps(second.fetchImpl, { kb: changedKb, now: new Date() }));
  assert.equal(r.ok, true);
  assert.equal(second.counter.calls, 1);
});

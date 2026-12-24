import { test } from "node:test";
import assert from "node:assert/strict";

import { runStudioAi, type StudioAiRequest } from "@/lib/ai/studio-openai";
import type { SeoAgentSettings } from "@/lib/types";

type Settle = { id: string; patch: Record<string, unknown> };

function memoryStore(opts: { settings?: Partial<SeoAgentSettings>; budgetOk?: boolean } = {}) {
  const reservations: { id: string; estimateUsd: number }[] = [];
  const settled: Settle[] = [];
  const blocked: Record<string, unknown>[] = [];
  const settings = {
    id: "default", automation_paused: false, emergency_stopped: false, monthly_budget_usd: 20, ai_model: "gpt-6-luna",
    ...opts.settings,
  } as SeoAgentSettings;
  const store = {
    async getStudioSettings() { return settings; },
    async reserveAiBudget(input: { estimateUsd: number }) {
      if (opts.budgetOk === false) return { ok: false as const };
      const id = `res-${reservations.length + 1}`;
      reservations.push({ id, estimateUsd: input.estimateUsd });
      return { ok: true as const, id };
    },
    async settleAiUsage(id: string, patch: Record<string, unknown>) { settled.push({ id, patch }); },
    async recordBlockedAiUsage(input: Record<string, unknown>) { blocked.push(input); },
  };
  return { store: store as never, reservations, settled, blocked };
}

const req: StudioAiRequest = {
  feature: "research",
  instructions: "Return JSON.",
  input: "{\"topic\":\"C01\"}",
  schemaName: "brief",
  schema: { type: "object", properties: { status: { type: "string", minLength: 1 } }, required: ["status"], additionalProperties: false },
  maxOutputTokens: 1000,
  webSearch: { maxCalls: 2 },
};

function okResponse(text: string, usage = { input_tokens: 2000, output_tokens: 300, input_tokens_details: { cached_tokens: 0 } }, searches = 1) {
  const output: unknown[] = [];
  for (let i = 0; i < searches; i++) output.push({ type: "web_search_call", id: `ws${i}` });
  output.push({ type: "message", content: [{ type: "output_text", text }] });
  return new Response(JSON.stringify({ output, usage }), { status: 200, headers: { "content-type": "application/json" } });
}

function fetchSeq(responses: (() => Response | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    const next = responses[Math.min(calls.length - 1, responses.length - 1)]();
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

const noSleep = async () => undefined;

test("Dừng khẩn cấp: chặn, không gọi mạng, không giữ chỗ ngân sách", async () => {
  const m = memoryStore({ settings: { emergency_stopped: true } });
  const f = fetchSeq([() => okResponse("{}")]);
  const r = await runStudioAi(req, { store: m.store, fetchImpl: f.fetchImpl, apiKey: "test-key", sleep: noSleep });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "emergency_stop");
  assert.equal(f.calls.length, 0);
  assert.equal(m.reservations.length, 0);
  assert.equal(m.blocked.length, 1);
});

test("Thiếu khóa dịch vụ: báo cấu hình, không gọi", async () => {
  const m = memoryStore();
  const f = fetchSeq([() => okResponse("{}")]);
  const r = await runStudioAi(req, { store: m.store, fetchImpl: f.fetchImpl, apiKey: null, sleep: noSleep });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "not_configured");
  assert.equal(f.calls.length, 0);
});

test("Model không hợp lệ hoặc ngừng hỗ trợ: không gọi, không tự đổi model", async () => {
  const m = memoryStore();
  const f = fetchSeq([() => okResponse("{}")]);
  const r = await runStudioAi({ ...req, model: "gpt-4.1-mini" }, { store: m.store, fetchImpl: f.fetchImpl, apiKey: "k", sleep: noSleep });
  assert.equal(r.ok, false);
  assert.equal(f.calls.length, 0);
});

test("Hết ngân sách: từ chối trước khi gọi", async () => {
  const m = memoryStore({ budgetOk: false });
  const f = fetchSeq([() => okResponse("{}")]);
  const r = await runStudioAi(req, { store: m.store, fetchImpl: f.fetchImpl, apiKey: "k", sleep: noSleep });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "budget_exhausted");
  assert.equal(f.calls.length, 0);
});

test("Thành công: dùng web_search, store=false, quyết toán đúng token và phí tìm kiếm", async () => {
  const m = memoryStore();
  const f = fetchSeq([() => okResponse("{\"status\":\"READY\"}", { input_tokens: 10000, output_tokens: 2000, input_tokens_details: { cached_tokens: 0 } }, 2)]);
  const r = await runStudioAi(req, { store: m.store, fetchImpl: f.fetchImpl, apiKey: "k", sleep: noSleep });
  assert.equal(r.ok, true);
  assert.equal(f.calls.length, 1);
  const body = JSON.parse(String(f.calls[0].init.body));
  assert.equal(body.model, "gpt-6-luna");
  assert.deepEqual(body.tools, [{ type: "web_search" }]);
  assert.equal(body.store, false);
  assert.equal(body.text.format.type, "json_schema");
  assert.equal(body.text.format.strict, true);
  assert.equal(body.text.format.schema.additionalProperties, false);
  assert.equal(body.text.format.schema.properties.status.minLength, undefined, "minLength bị bỏ cho chế độ strict");
  // 10000*0.10/1e6 + 2000*0.50/1e6 + 2*10/1000 = 0.001 + 0.001 + 0.02
  assert.equal(m.settled.length, 1);
  assert.equal(m.settled[0].patch.status, "ok");
  assert.equal(m.settled[0].patch.costUsd, 0.022);
  assert.equal(m.settled[0].patch.inputTokens, 10000);
});

test("Phản hồi không đúng định dạng: không lưu, vẫn tính chi phí đã dùng", async () => {
  const m = memoryStore();
  const f = fetchSeq([() => new Response(JSON.stringify({ output: [], usage: { input_tokens: 100, output_tokens: 10 } }), { status: 200 })]);
  const r = await runStudioAi(req, { store: m.store, fetchImpl: f.fetchImpl, apiKey: "k", sleep: noSleep });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "invalid_response");
  assert.equal(m.settled[0].patch.errorCode, "invalid_response");
  assert.ok((m.settled[0].patch.costUsd as number) > 0);
});

test("Lỗi từ chối (400): không thử lại, không tính phí", async () => {
  const m = memoryStore();
  const f = fetchSeq([() => new Response("bad", { status: 400 })]);
  const r = await runStudioAi(req, { store: m.store, fetchImpl: f.fetchImpl, apiKey: "k", sleep: noSleep });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "rejected");
  assert.equal(f.calls.length, 1);
  assert.equal(m.settled[0].patch.costUsd, 0);
});

test("Lỗi tạm thời (500): thử lại tối đa 2 lần rồi dừng, không vô hạn", async () => {
  const m = memoryStore();
  const f = fetchSeq([() => new Response("x", { status: 500 })]);
  const r = await runStudioAi(req, { store: m.store, fetchImpl: f.fetchImpl, apiKey: "k", sleep: noSleep });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "upstream");
  assert.equal(f.calls.length, 3);
});

test("Timeout: thử lại rồi tính theo mức ước tính (an toàn cho ngân sách)", async () => {
  const m = memoryStore();
  const timeout = Object.assign(new Error("timeout"), { name: "TimeoutError" });
  const f = fetchSeq([() => timeout]);
  const r = await runStudioAi(req, { store: m.store, fetchImpl: f.fetchImpl, apiKey: "k", sleep: noSleep });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.code, "timeout");
  assert.equal(f.calls.length, 3);
  assert.equal(m.settled[0].patch.costUsd, m.reservations[0].estimateUsd);
});

test("Mỗi lần gọi trả phí có đúng một lần giữ chỗ và một lần quyết toán", async () => {
  const m = memoryStore();
  const f = fetchSeq([() => okResponse("{\"status\":\"HOLD\"}")]);
  await runStudioAi(req, { store: m.store, fetchImpl: f.fetchImpl, apiKey: "k", sleep: noSleep });
  assert.equal(m.reservations.length, 1);
  assert.equal(m.settled.length, 1);
  assert.equal(m.settled[0].id, m.reservations[0].id);
});

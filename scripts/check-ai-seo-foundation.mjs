#!/usr/bin/env node
// node --experimental-strip-types --no-warnings scripts/check-ai-seo-foundation.mjs
//
// Kiểm thử AI SEO Manager giai đoạn 2. Mọi lời gọi OpenAI đều là giả lập (fetch mock):
// script KHÔNG BAO GIỜ gửi request thật và không cần khoá API.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

/** Nạp file TS với import được giả lập; import "@/..." không giả lập thì nạp file thật (đệ quy). */
function loader(mocks) {
  const cache = new Map();
  const load = (file) => {
    if (cache.has(file)) return cache.get(file);
    const exports = {};
    cache.set(file, exports);
    const code = ts.transpileModule(readFileSync(file, "utf8"), { fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const localRequire = (key) => {
      if (key in mocks) return mocks[key];
      if (key.startsWith("node:")) return require(key);
      let base = null;
      if (key.startsWith("@/")) base = resolve(root, key.slice(2));
      else if (key.startsWith(".")) base = resolve(dirname(file), key);
      if (!base) throw new Error(`Unexpected import: ${key} (from ${file})`);
      const target = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(existsSync);
      if (!target) throw new Error(`Cannot resolve ${key}`);
      return load(target);
    };
    vm.runInNewContext(code, {
      exports, module: { exports }, require: localRequire, process, console, Date, URL, Intl, AbortSignal,
      Buffer, TextDecoder, Response, Headers, setTimeout, clearTimeout, structuredClone, crypto,
    });
    return exports;
  };
  return (path) => load(resolve(root, path));
}

/** So sánh sâu giữa hai "realm" (vm context khác nhau). */
const deq = (a, b, message) => assert.deepEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)), message);

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; } catch (error) { console.error(`✗ ${name}`); throw error; }
};

const base = { "server-only": {} };
const load = loader(base);
const pricing = load("lib/ai/pricing.ts");
const schema = load("lib/seo-agent/settings-schema.ts");
const { createMemoryGovernor } = load("lib/seo-agent/memory-governor.ts");
const client = load("lib/ai/openai-client.ts");
const governance = load("lib/blog/post-governance.ts");
const permissions = load("lib/auth/permissions.ts");

// ---------------------------------------------------------------- bảng giá
await test("pricing: known model cost", () => {
  const cost = pricing.estimateCostUsd("gpt-4.1-mini", { inputTokens: 1_000_000, cachedInputTokens: 200_000, outputTokens: 100_000, webSearchCalls: 2 });
  // 800k × 0.4 + 200k × 0.1 + 100k × 1.6 + 2 × 8000 × 0.4 (search content) + 2 × 0.01
  assert.equal(cost, pricing.roundUsd(0.32 + 0.02 + 0.16 + 0.0064 + 0.02));
});
await test("pricing: unknown model → null", () => {
  assert.equal(pricing.estimateCostUsd("gpt-unknown", { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, webSearchCalls: 0 }), null);
  assert.equal(pricing.maxCostUsd("gpt-unknown", { inputTokens: 1, maxOutputTokens: 1, maxWebSearchCalls: 0 }), null);
});
await test("pricing: override env must be valid, otherwise default", () => {
  assert.equal(pricing.activePricing({ OPENAI_PRICING_JSON: "{bad" }).version, pricing.DEFAULT_PRICING_VERSION);
  const t = pricing.activePricing({ OPENAI_PRICING_JSON: JSON.stringify({ version: "v-test", webSearchPerCall: 0.02, models: { m: { input: 1, cachedInput: 0.5, output: 2 } } }) });
  assert.equal(t.version, "v-test");
  deq(Object.keys(t.models), ["m"]);
});

// ---------------------------------------------------------------- cấu hình
const validForm = { enabled: "true", daily_article_limit: "1", weekly_article_limit: "3", monthly_budget_usd: "20", timezone: "Asia/Ho_Chi_Minh",
  research_model: "gpt-4.1-mini", writer_model: "gpt-4.1-mini", reviewer_model: "gpt-4.1-mini" };
await test("settings: defaults keep every automation flag off", () => {
  const d = schema.DEFAULT_SETTINGS;
  deq([d.enabled, d.auto_research, d.auto_generation, d.auto_publish, d.emergency_stop], [false, false, false, false, false]);
  deq([d.daily_article_limit, d.weekly_article_limit, d.monthly_budget_usd, d.timezone], [1, 3, 20, "Asia/Ho_Chi_Minh"]);
});
await test("settings: valid form", () => {
  const r = schema.validateSettings(validForm);
  assert.equal(r.ok, true);
  assert.equal(r.value.enabled, true);
  assert.equal(r.value.auto_publish, false);
});
await test("settings: rejects out-of-range, unknown model, bad timezone, locked flags", () => {
  const bad = (patch) => schema.validateSettings({ ...validForm, ...patch });
  assert.equal(bad({ daily_article_limit: "2" }).ok, false);
  assert.equal(bad({ weekly_article_limit: "4" }).ok, false);
  assert.equal(bad({ daily_article_limit: "1", weekly_article_limit: "0" }).ok, false);
  assert.equal(bad({ monthly_budget_usd: "-1" }).ok, false);
  assert.equal(bad({ monthly_budget_usd: "abc" }).ok, false);
  assert.equal(bad({ writer_model: "gpt-unknown" }).ok, false);
  assert.equal(bad({ timezone: "Mars/Base" }).ok, false);
  assert.equal(bad({ auto_publish: "true" }).ok, false);
  assert.equal(bad({ auto_generation: "on" }).ok, false);
});
await test("settings: month start honours Asia/Ho_Chi_Minh", () => {
  // 31/12 20:00 UTC = 01/01 03:00 giờ Việt Nam → đầu tháng là 31/12 17:00 UTC.
  assert.equal(schema.monthStartIso("Asia/Ho_Chi_Minh", new Date("2026-12-31T20:00:00Z")), "2026-12-31T17:00:00.000Z");
  assert.equal(schema.monthStartIso("Asia/Ho_Chi_Minh", new Date("2026-12-18T01:00:00Z")), "2026-11-30T17:00:00.000Z");
});
await test("settings: row with missing columns falls back safely", () => {
  const s = schema.settingsFromRow({ enabled: true, monthly_budget_usd: "15.50" });
  assert.equal(s.enabled, true);
  assert.equal(s.monthly_budget_usd, 15.5);
  assert.equal(s.auto_publish, false);
});

// ---------------------------------------------------------------- client OpenAI (giả lập)
const okPayload = (extra = {}) => ({
  status: "completed",
  output: [
    { type: "web_search_call", id: "ws_1", status: "completed", action: { type: "search", query: "q", sources: [{ url: "https://a.example/x" }] } },
    { type: "web_search_call", id: "ws_2", status: "completed", action: { type: "open_page" } },
    { type: "message", role: "assistant", content: [{ type: "output_text", text: '{"answer":"ok"}', annotations: [{ type: "url_citation", url: "https://b.example/y" }] }] },
  ],
  usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 200 }, output_tokens: 300 },
  ...extra,
});
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function harness({ settings = { ...schema.DEFAULT_SETTINGS, enabled: true }, responses = [], envStop = false } = {}) {
  const calls = [];
  const governor = createMemoryGovernor({ settings: () => settings, envStop: () => envStop });
  let i = 0;
  const deps = {
    apiKey: "sk-test", governor, sleep: async () => {}, newRequestId: () => `00000000-0000-4000-8000-${String(++i).padStart(12, "0")}`,
    fetchImpl: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      const next = responses.shift();
      if (!next) throw new Error("No mocked response left");
      if (next instanceof Error) throw next;
      return typeof next === "function" ? next() : next;
    },
  };
  return { calls, governor, deps, settings };
}
const request = (patch = {}) => ({ feature: "seo.research", model: "gpt-4.1-mini", instructions: "Return JSON.", input: "Topic: cashew", maxOutputTokens: 500, ...patch });

await test("client: success records usage, web search count, sources and request id", async () => {
  const h = harness({ responses: [json(okPayload(), 200, { "x-request-id": "req_abc" })] });
  const r = await client.callOpenAi(request({
    jsonSchema: { name: "answer", schema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"], additionalProperties: false } },
    webSearch: { maxCalls: 3, allowedDomains: ["fao.org"] },
  }), h.deps);
  assert.equal(r.ok, true);
  deq(r.data, { answer: "ok" });
  assert.equal(r.usage.webSearchCalls, 1, "chỉ action search mới tính phí");
  deq(r.sources.sort(), ["https://a.example/x", "https://b.example/y"]);
  assert.equal(r.openaiRequestId, "req_abc");
  const body = h.calls[0].body;
  assert.equal(body.store, false);
  assert.equal(body.text.format.type, "json_schema");
  deq(body.tools, [{ type: "web_search", filters: { allowed_domains: ["fao.org"] } }]);
  assert.equal(body.max_tool_calls, 3);
  assert.equal(h.calls[0].init.headers["X-Client-Request-Id"], r.requestId);
  const row = h.governor.rows[0];
  assert.equal(row.status, "succeeded");
  assert.equal(row.input_tokens, 1200);
  assert.equal(row.cached_input_tokens, 200);
  assert.equal(row.output_tokens, 300);
  assert.equal(row.web_search_calls, 1);
  assert.equal(row.estimated_cost_usd, r.estimatedCostUsd);
  assert.ok(row.estimated_cost_usd < row.reserved_cost_usd, "chi phí thật nhỏ hơn mức giữ chỗ");
  assert.equal(row.pricing_version, pricing.DEFAULT_PRICING_VERSION);
  assert.ok(!JSON.stringify(h.governor.rows).includes("cashew"), "nhật ký không chứa nội dung prompt");
});

await test("client: bounded retries on 429/5xx then success", async () => {
  const h = harness({ responses: [json({ error: { code: "rate_limit" } }, 429, { "retry-after-ms": "10" }), json({}, 503), json(okPayload())] });
  const r = await client.callOpenAi(request(), h.deps);
  assert.equal(r.ok, true);
  assert.equal(r.attempts, 3);
  assert.equal(h.calls.length, 3);
});
await test("client: gives up after maxRetries and settles as failed", async () => {
  const h = harness({ responses: [json({}, 500), json({}, 500)] });
  const r = await client.callOpenAi(request({ maxRetries: 1 }), h.deps);
  assert.equal(r.ok, false);
  assert.equal(r.code, "openai_error");
  assert.equal(h.calls.length, 2);
  assert.equal(h.governor.rows[0].status, "failed");
  assert.equal(h.governor.rows[0].estimated_cost_usd, 0, "lỗi HTTP không bị tính phí");
});
await test("client: no retry on 400 or insufficient_quota", async () => {
  const h = harness({ responses: [json({ error: { code: "insufficient_quota" } }, 429)] });
  const r = await client.callOpenAi(request(), h.deps);
  assert.equal(r.ok, false);
  assert.equal(h.calls.length, 1);
});
await test("client: timeout attempts are counted at the cap (cost uncertain)", async () => {
  const abort = Object.assign(new Error("aborted"), { name: "TimeoutError" });
  const h = harness({ responses: [abort, abort, abort] });
  const r = await client.callOpenAi(request({ maxRetries: 2 }), h.deps);
  assert.equal(r.ok, false);
  assert.equal(r.code, "timeout");
  const row = h.governor.rows[0];
  assert.equal(row.estimated_cost_usd, row.reserved_cost_usd, "3 lượt timeout = toàn bộ phần giữ chỗ");
});
await test("client: timeout is passed to fetch", async () => {
  const h = harness({ responses: [json(okPayload())] });
  await client.callOpenAi(request({ timeoutMs: 5000 }), h.deps);
  assert.ok(h.calls[0].init.signal, "có AbortSignal");
});
await test("client: invalid structured output fails after usage is recorded", async () => {
  const bad = okPayload();
  bad.output[2].content[0].text = "not json";
  const h = harness({ responses: [json(bad)] });
  const r = await client.callOpenAi(request({ jsonSchema: { name: "x", schema: { type: "object" } } }), h.deps);
  assert.equal(r.ok, false);
  assert.equal(r.code, "invalid_output");
  assert.equal(h.governor.rows[0].status, "failed");
  assert.ok(h.governor.rows[0].estimated_cost_usd > 0, "token đã dùng vẫn được tính");
});
await test("client: validate() rejection → invalid_output", async () => {
  const h = harness({ responses: [json(okPayload())] });
  const r = await client.callOpenAi(request({ validate: (v) => (v.answer === "expected" ? v : null) }), h.deps);
  assert.equal(r.code, "invalid_output");
});
await test("client: incomplete and refusal responses", async () => {
  const h = harness({ responses: [json(okPayload({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" } })),
    json({ status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }], usage: {} })] });
  assert.equal((await client.callOpenAi(request(), h.deps)).code, "incomplete");
  assert.equal((await client.callOpenAi(request(), h.deps)).code, "refused");
});
await test("client: unknown pricing refuses before any request", async () => {
  const h = harness({ responses: [] });
  const r = await client.callOpenAi(request({ model: "gpt-unknown" }), h.deps);
  assert.equal(r.code, "pricing_unknown");
  assert.equal(h.calls.length, 0);
  assert.equal(h.governor.rows.length, 0);
});
await test("client: missing API key refuses", async () => {
  const h = harness();
  const r = await client.callOpenAi(request(), { ...h.deps, apiKey: "" });
  assert.equal(r.code, "not_configured");
  assert.equal(h.calls.length, 0);
});
await test("client: errors never leak the API key", async () => {
  const h = harness({ responses: [json({ error: { code: "invalid_api_key", message: "Incorrect API key sk-test" } }, 401)] });
  const r = await client.callOpenAi(request(), h.deps);
  assert.ok(!r.message.includes("sk-test"));
});

// ---------------------------------------------------------------- ngân sách & dừng khẩn cấp
await test("budget: agent disabled refuses without calling OpenAI", async () => {
  const h = harness({ settings: { ...schema.DEFAULT_SETTINGS }, responses: [] });
  const r = await client.callOpenAi(request(), h.deps);
  assert.equal(r.code, "agent_disabled");
  assert.equal(h.calls.length, 0);
  assert.equal(h.governor.rows[0].status, "refused");
});
await test("budget: emergency stop (settings and env) refuses", async () => {
  const a = harness({ settings: { ...schema.DEFAULT_SETTINGS, enabled: true, emergency_stop: true } });
  assert.equal((await client.callOpenAi(request(), a.deps)).code, "emergency_stop");
  const b = harness({ envStop: true });
  assert.equal((await client.callOpenAi(request(), b.deps)).code, "emergency_stop");
  assert.equal(a.calls.length + b.calls.length, 0);
});
await test("budget: concurrent reservations never exceed the budget", async () => {
  const settings = { ...schema.DEFAULT_SETTINGS, enabled: true, monthly_budget_usd: 1 };
  const governor = createMemoryGovernor({ settings: () => settings });
  const results = await Promise.all(Array.from({ length: 25 }, (_, i) =>
    governor.reserve({ feature: "seo.writer", jobId: null, requestId: `r${i}`, model: "gpt-4.1-mini", reservedCostUsd: 0.15, pricingVersion: "t" })));
  assert.equal(results.filter((r) => r.ok).length, 6, "6 × 0,15 = 0,90 ≤ 1; lượt thứ 7 sẽ vượt");
  assert.ok(results.filter((r) => !r.ok).every((r) => r.code === "budget_exceeded"));
});
await test("budget: concurrent client calls with a tiny budget", async () => {
  const settings = { ...schema.DEFAULT_SETTINGS, enabled: true, monthly_budget_usd: 0.005 };
  const h = harness({ settings, responses: Array.from({ length: 10 }, () => json(okPayload())) });
  const results = await Promise.all(Array.from({ length: 10 }, () => client.callOpenAi(request({ maxRetries: 0 }), h.deps)));
  const okCount = results.filter((r) => r.ok).length;
  const reservedEach = h.governor.rows.find((r) => r.status !== "refused")?.reserved_cost_usd ?? 1;
  assert.ok(okCount >= 1 && okCount * reservedEach <= 0.005 + 1e-9, `ok=${okCount}`);
  assert.ok(results.some((r) => !r.ok && r.code === "budget_exceeded"));
});
await test("budget: settle releases the unused part of a reservation", async () => {
  const settings = { ...schema.DEFAULT_SETTINGS, enabled: true, monthly_budget_usd: 1 };
  const governor = createMemoryGovernor({ settings: () => settings });
  const reserve = (id) => governor.reserve({ feature: "seo.writer", jobId: null, requestId: id, model: "gpt-4.1-mini", reservedCostUsd: 0.6, pricingVersion: "t" });
  assert.equal((await reserve("a")).ok, true);
  assert.equal((await reserve("b")).ok, false);
  await governor.settle({ requestId: "a", status: "succeeded", errorCode: null, usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, webSearchCalls: 0 }, estimatedCostUsd: 0.05, durationMs: 1, openaiRequestId: null, attempts: 1 });
  assert.equal((await reserve("c")).ok, true);
});
await test("budget: only last month's usage is excluded", async () => {
  const settings = { ...schema.DEFAULT_SETTINGS, enabled: true, monthly_budget_usd: 1 };
  let now = new Date("2026-11-20T00:00:00Z");
  const governor = createMemoryGovernor({ settings: () => settings, now: () => now });
  assert.equal((await governor.reserve({ feature: "seo.a", jobId: null, requestId: "x", model: "m", reservedCostUsd: 0.9, pricingVersion: "t" })).ok, true);
  now = new Date("2026-12-02T00:00:00Z");
  assert.equal((await governor.reserve({ feature: "seo.a", jobId: null, requestId: "y", model: "m", reservedCostUsd: 0.9, pricingVersion: "t" })).ok, true);
});
await test("budget: SEO governor refuses non-SEO features (no impact on translation/certificates)", async () => {
  const governor = createMemoryGovernor({ settings: () => ({ ...schema.DEFAULT_SETTINGS, enabled: true }) });
  await assert.rejects(() => governor.reserve({ feature: "translate.supplier", jobId: null, requestId: "z", model: "m", reservedCostUsd: 0, pricingVersion: "t" }));
  const h = harness();
  const r = await client.callOpenAi(request({ feature: "translate.supplier" }), { ...h.deps, governor });
  assert.equal(r.code, "governor_unavailable");
});
await test("existing AI features do not import the new client or SEO stop", () => {
  for (const file of ["lib/ai/translate-content.ts", "lib/ai/translate-supplier.ts", "lib/chat/translate.ts", "lib/ai/certificate-scan.ts", "lib/ai/harvest-research.ts"]) {
    const src = readFileSync(resolve(root, file), "utf8");
    assert.ok(!/openai-client|seo-agent/.test(src), `${file} phải giữ nguyên`);
  }
});

// ---------------------------------------------------------------- quyền
await test("permissions: seo.manage is admin-only; editors keep blog.manage", () => {
  assert.equal(permissions.hasPermission("admin", "seo.manage"), true);
  for (const role of ["editor", "sale", "reviewer", "viewer", "supplier", "sourcing"]) assert.equal(permissions.hasPermission(role, "seo.manage"), false, role);
  assert.equal(permissions.hasPermission("editor", "blog.manage"), true);
  assert.equal(permissions.hasPermission("sale", "blog.manage"), true);
});

// ---------------------------------------------------------------- quy tắc xuất bản
const human = { id: "u1", type: "human" };
await test("publish: human posts keep the old workflow", () => {
  assert.equal(governance.publishBlockReason({ current: { title: "a" }, patch: { title: "b" }, actor: human, requireSeparatePublisher: true }), null);
  assert.equal(governance.publishBlockReason({ current: { origin: "human", updated_by: "u1" }, patch: {}, actor: human, requireSeparatePublisher: true }), null);
});
await test("publish: AI posts need a human; AI/system actors are blocked", () => {
  const current = { origin: "ai", created_by: "ai:seo-writer", updated_by: "ai:seo-writer" };
  assert.ok(governance.publishBlockReason({ current, patch: {}, actor: { id: "ai:seo-writer", type: "ai" }, requireSeparatePublisher: false }));
  assert.ok(governance.publishBlockReason({ current, patch: {}, actor: { id: "cron", type: "system" }, requireSeparatePublisher: false }));
  assert.equal(governance.publishBlockReason({ current, patch: { title: "edited" }, actor: human, requireSeparatePublisher: false }), null, "một quản trị viên vẫn sửa và đăng được");
});
await test("publish: optional separation of editor and publisher", () => {
  const current = { origin: "ai", created_by: "ai:seo-writer", updated_by: "u1", title: "T" };
  assert.ok(governance.publishBlockReason({ current, patch: { title: "T" }, actor: human, requireSeparatePublisher: true }), "người sửa cuối không tự đăng");
  assert.equal(governance.publishBlockReason({ current, patch: { title: "T" }, actor: { id: "u2", type: "human" }, requireSeparatePublisher: true }), null);
  assert.ok(governance.publishBlockReason({ current, patch: { title: "Changed" }, actor: { id: "u2", type: "human" }, requireSeparatePublisher: true }), "không sửa và đăng cùng lúc");
});
await test("revisions: reason and snapshot", () => {
  assert.equal(governance.revisionReason(null, { status: "draft" }), "create");
  assert.equal(governance.revisionReason({ status: "draft" }, { status: "published" }), "publish");
  assert.equal(governance.revisionReason({ status: "published" }, { status: "draft" }), "unpublish");
  assert.equal(governance.revisionReason({ status: "published" }, { status: "published" }), "update");
  const snap = governance.revisionSnapshot({ id: "p", title: "T", slug: "t", content: "[]", status: "draft", created_at: "x", ai_review: { secret: 1 } });
  assert.equal(snap.title, "T");
  assert.equal(snap.origin, "human");
  assert.ok(!("id" in snap) && !("ai_review" in snap));
});

// ---------------------------------------------------------------- server actions (phiên & quyền giả lập)
function sessionMocks(session) {
  const { hasPermission } = permissions;
  return {
    getSession: async () => session,
    guard: async (perm) => !session ? { ok: false, message: "Phiên đăng nhập đã hết hạn." }
      : hasPermission(session.role, perm) ? null : { ok: false, message: "Tài khoản của bạn không có quyền thực hiện thao tác này." },
  };
}
function seoActions(session, store) {
  const audit = [];
  const actions = loader({
    ...base,
    "next/cache": { revalidatePath: () => {} },
    "@/lib/auth/session": sessionMocks(session),
    "@/lib/db": { getStore: () => ({ addAuditLog: async (e) => { audit.push(e); return e; } }) },
    "@/lib/seo-agent/store": store,
  })("app/crm/seo/seo-actions.ts");
  return { actions, audit };
}
const memoryStore = (patch = {}) => {
  let settings = { ...schema.DEFAULT_SETTINGS };
  const writes = [];
  return {
    writes,
    readSeoSettings: async () => ({ settings, mode: "supabase", migrationMissing: false, error: null, ...patch }),
    writeSeoSettings: async (value, actor) => { writes.push({ value, actor }); settings = { ...value, updated_by: actor, updated_at: "now" }; return settings; },
  };
};
const fd = (obj) => { const f = new FormData(); for (const [k, v] of Object.entries(obj)) f.set(k, v); return f; };

await test("actions: unauthenticated and non-admin users are rejected", async () => {
  for (const session of [null, { uid: "e1", email: "e@x", role: "editor" }, { uid: "s1", email: "s@x", role: "sale" }]) {
    const store = memoryStore();
    const { actions } = seoActions(session, store);
    assert.equal((await actions.saveSeoSettingsAction(fd(validForm))).ok, false);
    assert.equal((await actions.setSeoEmergencyStopAction(true)).ok, false);
    assert.equal(store.writes.length, 0);
  }
});
await test("actions: admin saves settings and the change is audited", async () => {
  const store = memoryStore();
  const { actions, audit } = seoActions({ uid: "a1", email: "a@x", role: "admin" }, store);
  const r = await actions.saveSeoSettingsAction(fd({ ...validForm, monthly_budget_usd: "15" }));
  assert.equal(r.ok, true, r.message);
  assert.equal(store.writes[0].actor, "a1");
  assert.equal(audit[0].action, "seo.settings_updated");
  deq(audit[0].after, { enabled: true, monthly_budget_usd: 15 });
  deq(audit[0].before, { enabled: false, monthly_budget_usd: 20 });
});
await test("actions: invalid settings are not saved", async () => {
  const store = memoryStore();
  const { actions } = seoActions({ uid: "a1", email: "a@x", role: "admin" }, store);
  const r = await actions.saveSeoSettingsAction(fd({ ...validForm, auto_publish: "true" }));
  assert.equal(r.ok, false);
  assert.equal(store.writes.length, 0);
});
await test("actions: emergency stop toggles and audits", async () => {
  const store = memoryStore();
  const { actions, audit } = seoActions({ uid: "a1", email: "a@x", role: "admin" }, store);
  assert.equal((await actions.setSeoEmergencyStopAction(true)).ok, true);
  assert.equal(store.writes[0].value.emergency_stop, true);
  assert.equal(audit[0].action, "seo.emergency_stop_on");
});
await test("actions: missing migration is reported, nothing written", async () => {
  const store = memoryStore({ migrationMissing: true });
  const { actions } = seoActions({ uid: "a1", email: "a@x", role: "admin" }, store);
  const r = await actions.saveSeoSettingsAction(fd(validForm));
  assert.equal(r.ok, false);
  assert.match(r.message, /migration/);
  assert.equal(store.writes.length, 0);
});

// ---------------------------------------------------------------- blog: luồng cũ + phiên bản
function blogHarness({ session = { uid: "u1", email: "u@x", name: "Editor", role: "editor" }, posts = [], settings = {}, historyFails = false } = {}) {
  const db = new Map(posts.map((p) => [p.id, { ...p }]));
  const revisions = [];
  const audits = [];
  const attribution = [];
  let n = 0;
  const store = {
    getPost: async (id) => (db.has(id) ? { ...db.get(id) } : null),
    listPosts: async () => [...db.values()],
    getPostBySlug: async (slug) => [...db.values()].find((p) => p.slug === slug) ?? null,
    createPost: async (input) => { const p = { ...input, id: `p${++n}`, created_at: "t", updated_at: "t" }; db.set(p.id, p); return { ...p }; },
    updatePost: async (id, patch) => { const p = { ...db.get(id), ...patch, updated_at: "t2" }; db.set(id, p); return { ...p }; },
    deletePost: async (id) => { db.delete(id); },
  };
  const fail = async () => { if (historyFails) throw new Error("relation post_revisions does not exist"); };
  const mod = loader({
    ...base,
    "next/cache": { revalidatePath: () => {}, revalidateTag: () => {} },
    "@/lib/blog/queries": { PUBLISHED_POSTS_TAG: "posts" },
    "@/lib/db": { getStore: () => store },
    "@/lib/auth/session": sessionMocks(session),
    "@/lib/seo/indexnow": { notifyIndexNow: () => {} },
    "@/lib/blog/post-history": {
      recordPostAttribution: async (id, fields) => { attribution.push({ id, fields }); },
      recordPostRevision: async (before, after, actor) => { revisions.push({ before, after, actor }); return revisions.length; },
      recordPostAudit: async (action, before, after) => { audits.push({ action, before, after }); },
    },
    "@/lib/seo-agent/store": { readSeoSettings: async () => { await fail(); return { settings: { ...schema.DEFAULT_SETTINGS, ...settings } }; } },
  })("app/blog-actions.ts");
  return { mod, db, revisions, audits, attribution };
}
const blocks = JSON.stringify([{ id: "b1", type: "paragraph", data: { text: "Vietnam cashew kernels are graded by size and colour, and buyers should check moisture." } }]);
const postBody = (patch = {}) => ({ title: "Cashew grades explained", slug: "", excerpt: "", content: blocks, category: "tin-tuc", status: "draft", ...patch });

await test("blog: editor still creates and publishes a human post", async () => {
  const h = blogHarness();
  const created = await h.mod.savePostAction(null, postBody());
  assert.equal(created.ok, true, created.message);
  assert.equal(created.post.status, "draft");
  const published = await h.mod.savePostAction(created.post.id, postBody({ status: "published" }));
  assert.equal(published.ok, true, published.message);
  assert.equal(published.post.status, "published");
  assert.ok(published.post.published_at);
  assert.equal(published.post.published_by, undefined, "bài người viết: không thêm cột mới vào lần ghi chính");
  deq(h.revisions.map((r) => r.after.status), ["draft", "published"]);
  deq(h.audits.map((a) => a.action), ["post.created", "post.published"]);
  deq(h.attribution[0].fields, { created_by: "u1", updated_by: "u1" });
  deq(h.attribution[1].fields, { updated_by: "u1", published_by: "u1" });
});
await test("blog: unauthenticated / no blog.manage cannot save", async () => {
  for (const session of [null, { uid: "v", email: "v@x", role: "viewer" }]) {
    const h = blogHarness({ session });
    assert.equal((await h.mod.savePostAction(null, postBody())).ok, false);
    assert.equal(h.db.size, 0);
  }
});
await test("blog: short content still cannot be published", async () => {
  const h = blogHarness();
  const r = await h.mod.savePostAction(null, postBody({ status: "published", content: JSON.stringify([{ id: "b", type: "paragraph", data: { text: "short" } }]) }));
  assert.equal(r.ok, false);
});
await test("blog: AI draft is published only by a human and records published_by", async () => {
  const ai = { id: "ai1", ...postBody(), slug: "cashew-grades", origin: "ai", created_by: "ai:seo-writer", updated_by: "ai:seo-writer", status: "draft", published_at: null };
  const h = blogHarness({ posts: [ai] });
  const r = await h.mod.savePostAction("ai1", postBody({ slug: "cashew-grades", status: "published" }));
  assert.equal(r.ok, true, r.message);
  assert.equal(r.post.published_by, "u1");
  assert.equal(r.post.origin, "ai");
});
await test("blog: separate-publisher rule blocks self-publishing when enabled", async () => {
  const ai = { id: "ai1", ...postBody(), slug: "cashew-grades", origin: "ai", created_by: "ai:seo-writer", updated_by: "u1", status: "draft", published_at: null };
  const h = blogHarness({ posts: [ai], settings: { require_separate_publisher: true } });
  const r = await h.mod.savePostAction("ai1", postBody({ slug: "cashew-grades", status: "published" }));
  assert.equal(r.ok, false);
  assert.equal(h.db.get("ai1").status, "draft");
});
await test("blog: delete is audited", async () => {
  const h = blogHarness({ posts: [{ id: "p9", ...postBody(), slug: "x", status: "draft" }] });
  assert.equal((await h.mod.deletePostAction("p9")).ok, true);
  assert.equal(h.audits[0].action, "post.deleted");
});

// History helpers swallow their own errors: check the real module with a failing Supabase client.
await test("blog history: missing migration never breaks saving", async () => {
  const failing = { from: () => ({ update: () => ({ eq: async () => ({ error: { code: "42703", message: "column created_by does not exist" } }) }) }),
    rpc: async () => ({ error: { code: "PGRST202", message: "Could not find the function add_post_revision" } }) };
  const history = loader({
    ...base,
    "@/lib/db": { getStore: () => ({ addAuditLog: async () => { throw new Error("audit down"); } }) },
    "@/lib/db/supabase": { getSupabaseClient: () => failing },
  })("lib/blog/post-history.ts");
  const warn = console.warn; const error = console.error;
  console.warn = () => {}; console.error = () => {};
  try {
    await history.recordPostAttribution("p", { updated_by: "u" });
    assert.equal(await history.recordPostRevision(null, { id: "p", status: "draft", title: "t" }, human), null);
    await history.recordPostAudit("post.updated", null, { id: "p", title: "t", slug: "t", status: "draft", category: "c" }, { id: "u", email: "e" });
  } finally { console.warn = warn; console.error = error; }
});

console.log(`check-ai-seo-foundation: ${passed} tests OK`);

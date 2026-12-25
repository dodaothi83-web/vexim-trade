#!/usr/bin/env node
// node scripts/check-content-studio.mjs
// Kiểm tra Content Studio giai đoạn 2: lõi thuần, lớp gọi AI (store và fetch giả), migration và điều hướng.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const requireNode = createRequire(import.meta.url);
const cache = new Map();

function resolveFile(base) {
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  throw new Error(`Không tìm thấy module: ${relative(ROOT, base)}`);
}

/** Bộ nạp nhỏ: biên dịch TypeScript sang CommonJS, thay "@/lib/db" và "server-only" bằng bản giả. */
function loadModule(file, overrides) {
  if (cache.has(file)) return cache.get(file).exports;
  const out = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  cache.set(file, module);
  const req = (spec) => {
    if (spec === "server-only") return {};
    if (Object.hasOwn(overrides, spec)) return overrides[spec];
    if (spec.startsWith("@/")) return loadModule(resolveFile(join(ROOT, spec.slice(2))), overrides);
    if (spec.startsWith(".")) return loadModule(resolveFile(join(dirname(file), spec)), overrides);
    return requireNode(spec);
  };
  new Function("exports", "require", "module", out)(module.exports, req, module);
  return module.exports;
}

const read = (rel) => readFileSync(join(ROOT, rel), "utf8");
let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
  } catch (error) {
    failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// ----- Lõi thuần -----
const pricing = loadModule(join(ROOT, "lib/content-studio/pricing.ts"), {});
const budget = loadModule(join(ROOT, "lib/content-studio/budget.ts"), {});
const settings = loadModule(join(ROOT, "lib/content-studio/settings-core.ts"), {});
const aiCore = loadModule(join(ROOT, "lib/content-studio/ai-core.ts"), {});
const constants = loadModule(join(ROOT, "lib/content-studio/constants.ts"), {});

await test("chi phí theo bảng giá gpt-4.1-mini", async () => {
  assert.equal(pricing.costUsd("gpt-4.1-mini", 1_000_000, 0), 0.4);
  assert.equal(pricing.costUsd("gpt-4.1-mini", 0, 1_000_000), 1.6);
  assert.equal(pricing.costUsd("gpt-4.1-mini", 1000, 500), 0.0012);
  assert.equal(pricing.costUsd("model-khong-co-gia", 1, 1), null);
});

await test("ước tính luôn cao hơn chi phí thật cùng cỡ", async () => {
  const estimate = pricing.estimateUsd("gpt-4.1-mini", 9000, 4000);
  const actual = pricing.costUsd("gpt-4.1-mini", 3000, 2000);
  assert.ok(estimate > actual, `ước tính ${estimate} phải lớn hơn thực tế ${actual}`);
  assert.equal(pricing.estimateUsd("model-khong-co-gia", 1, 1), null);
});

await test("ngân sách: chặn khi vượt ngưỡng, không âm khi đã vượt", async () => {
  assert.equal(budget.decideBudget(19.5, 0.6, 20).allowed, false);
  assert.equal(budget.decideBudget(19, 0.5, 20).allowed, true);
  assert.equal(budget.decideBudget(25, 0, 20).remainingUsd, 0);
  assert.equal(budget.decideBudget(5, 0, 20).remainingUsd, 15);
});

await test("đầu tháng tính theo giờ Việt Nam", async () => {
  assert.equal(budget.monthStartIso(new Date("2026-12-18T10:00:00Z")), "2026-11-30T17:00:00.000Z");
  // 23:30 ngày 1/12 theo giờ Việt Nam vẫn thuộc tháng 12 (đầu tháng là 17:00Z ngày 30/11).
  assert.equal(budget.monthStartIso(new Date("2026-12-01T16:30:00Z")), "2026-11-30T17:00:00.000Z");
  // 00:00 ngày 2/12 giờ Việt Nam vẫn thuộc tháng 12.
  assert.equal(budget.monthStartIso(new Date("2026-12-01T17:00:00Z")), "2026-11-30T17:00:00.000Z");
  // Giao năm: 00:00 ngày 1/1/2027 giờ Việt Nam là đầu tháng mới.
  assert.equal(budget.monthStartIso(new Date("2026-12-31T17:00:00Z")), "2026-12-31T17:00:00.000Z");
  assert.equal(budget.monthStartIso(new Date("2026-12-31T16:59:00Z")), "2026-11-30T17:00:00.000Z");
});

await test("mặc định: 3 bài/tuần, Thứ Hai–Tư–Sáu, 07:00, 20 USD", async () => {
  const d = settings.DEFAULT_STUDIO_VALUES;
  assert.equal(d.weekly_post_target, 3);
  assert.deepEqual(d.publish_weekdays, [1, 3, 5]);
  assert.equal(d.run_hour, 7);
  assert.equal(d.monthly_budget_usd, 20);
  assert.equal(d.automation_paused, false);
  assert.equal(settings.formatRunTime(7), "07:00");
  assert.equal(constants.STUDIO_TIMEZONE, "Asia/Ho_Chi_Minh");
  assert.equal(constants.DEFAULT_MONTHLY_BUDGET_USD, 20);
});

await test("kiểm tra form cấu hình", async () => {
  const base = { weekly_post_target: "3", publish_weekdays: ["1", "3", "5"], run_hour: "7", monthly_budget_usd: "20" };
  const ok = settings.parseStudioSettings(base);
  assert.equal(ok.ok, true);
  assert.equal(settings.parseStudioSettings({ ...base, weekly_post_target: "8" }).ok, false);
  assert.equal(settings.parseStudioSettings({ ...base, publish_weekdays: ["1", "3"] }).ok, false, "số ngày phải khớp số bài");
  assert.equal(settings.parseStudioSettings({ ...base, publish_weekdays: ["1", "1", "3"] }).ok, false, "không được hai bài cùng một ngày");
  assert.equal(settings.parseStudioSettings({ ...base, publish_weekdays: ["1", "3", "9"] }).ok, false);
  assert.equal(settings.parseStudioSettings({ ...base, run_hour: "24" }).ok, false);
  assert.equal(settings.parseStudioSettings({ ...base, monthly_budget_usd: "600" }).ok, false);
  assert.equal(settings.parseStudioSettings({ ...base, monthly_budget_usd: "-1" }).ok, false);
  const paused = settings.parseStudioSettings({ ...base, automation_paused: "on" });
  assert.equal(paused.ok && paused.values.automation_paused, true);
});

await test("trạng thái tự động hóa: dừng khẩn cấp có ưu tiên cao nhất", async () => {
  assert.equal(settings.automationState({ emergency_stopped: true, automation_paused: true }).key, "emergency");
  assert.equal(settings.automationState({ emergency_stopped: false, automation_paused: true }).key, "paused");
  // Chưa bật tự viết thì không được gọi là đang chạy.
  const ready = settings.automationState({ emergency_stopped: false, automation_paused: false });
  assert.equal(ready.key, "ready");
  assert.match(ready.label, /Chưa tự động chạy/);
  assert.equal(settings.automationState({ emergency_stopped: false, automation_paused: false, auto_generate_enabled: true }).key, "running");
  assert.equal(settings.automationState({ emergency_stopped: false, automation_paused: true, auto_generate_enabled: true }).key, "paused");
  assert.equal(settings.DEFAULT_STUDIO_VALUES.auto_generate_enabled, false, "mặc định phải tắt");
});

await test("nhận diện lỗi thiếu bảng hoặc hàm", async () => {
  assert.equal(settings.isMissingSchemaError({ code: "42P01" }), true);
  assert.equal(settings.isMissingSchemaError({ code: "PGRST205" }), true);
  assert.equal(settings.isMissingSchemaError({ message: "Could not find the function public.ai_budget_reserve in the schema cache" }), true);
  assert.equal(settings.isMissingSchemaError({ message: "permission denied for table posts" }), false);
  assert.equal(settings.isMissingSchemaError(new Error("network down")), false);
});

await test("yêu cầu Responses: đầu ra JSON schema, không lưu phía OpenAI, web search có giới hạn", async () => {
  const schema = { type: "object", properties: {}, additionalProperties: false };
  const plain = aiCore.buildResponsesBody({ model: "gpt-4.1-mini", instructions: "i", input: "x", schemaName: "s", schema, maxOutputTokens: 100 });
  assert.equal(plain.store, false);
  assert.equal(plain.text.format.type, "json_schema");
  assert.equal(plain.text.format.strict, true);
  assert.equal(plain.tools, undefined);
  const withSearch = aiCore.buildResponsesBody({ model: "gpt-4.1-mini", instructions: "i", input: "x", schemaName: "s", schema, maxOutputTokens: 100, webSearch: { maxCalls: 3 } });
  assert.equal(withSearch.max_tool_calls, 3);
  assert.equal(withSearch.tools[0].type, "web_search"); // Phase 3: công cụ web_search mới
});

await test("đọc văn bản và số token từ phản hồi", async () => {
  assert.equal(aiCore.extractOutputText({ output_text: '{"a":1}' }), '{"a":1}');
  assert.equal(aiCore.extractOutputText({ output: [{ type: "message", content: [{ type: "output_text", text: "ab" }, { type: "output_text", text: "c" }] }] }), "abc");
  assert.equal(aiCore.extractOutputText({ output: [{ type: "web_search_call" }] }), null);
  assert.deepEqual(aiCore.readUsage({ usage: { input_tokens: 10, output_tokens: 4 } }), { inputTokens: 10, outputTokens: 4, cachedInputTokens: 0 });
  assert.equal(aiCore.readUsage({}), null);
});

await test("thử lại: chỉ lỗi tạm thời, tối đa 2 lần, chờ 1 rồi 3 giây", async () => {
  assert.equal(aiCore.isRetryableStatus(429), true);
  assert.equal(aiCore.isRetryableStatus(503), true);
  assert.equal(aiCore.isRetryableStatus(400), false);
  assert.equal(aiCore.isRetryableStatus(401), false);
  assert.equal(aiCore.retryDelayMs(0), 1000);
  assert.equal(aiCore.retryDelayMs(1), 3000);
  assert.equal(aiCore.retryDelayMs(2), null);
});

await test("thông báo lỗi không chứa khóa hay lỗi kỹ thuật thô", async () => {
  for (const message of Object.values(aiCore.STUDIO_AI_MESSAGES)) {
    assert.ok(!/sk-|Bearer|stack|TypeError|HTTP \d/i.test(message), `thông báo lộ chi tiết kỹ thuật: ${message}`);
  }
});

// ----- Lớp gọi AI với store và fetch giả -----
function fakeStore(options = {}) {
  const calls = { reserve: [], settle: [], blocked: [] };
  const store = {
    getStudioSettings: async () => options.settings ?? null,
    reserveAiBudget: async (input) => {
      calls.reserve.push(input);
      return options.reserveOk === false ? { ok: false, spentUsd: 19.99 } : { ok: true, id: "res-1", spentUsd: 0 };
    },
    settleAiUsage: async (id, patch) => {
      if (options.failSettle) throw new Error("db down");
      calls.settle.push({ id, patch });
    },
    recordBlockedAiUsage: async (input) => {
      calls.blocked.push(input);
    },
  };
  return { store, calls };
}

function scriptedFetch(steps) {
  const calls = [];
  let i = 0;
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const step = steps[Math.min(i, steps.length - 1)];
    i += 1;
    if (step instanceof Error) throw step;
    return new Response(JSON.stringify(step.body ?? {}), { status: step.status ?? 200, headers: { "content-type": "application/json" } });
  };
  return { fetchImpl, calls };
}

const studio = loadModule(join(ROOT, "lib/ai/studio-openai.ts"), {
  "@/lib/db": { getStore: () => { throw new Error("không dùng store mặc định trong kiểm tra"); } },
});
const SCHEMA = { type: "object", properties: { title: { type: "string" } }, required: ["title"], additionalProperties: false };
const req = (extra = {}) => ({ feature: "writing", instructions: "Viết ngắn.", input: "Chủ đề: cà phê", schemaName: "draft", schema: SCHEMA, maxOutputTokens: 500, ...extra });
const OK_BODY = { output_text: '{"title":"Coffee"}', usage: { input_tokens: 1000, output_tokens: 500 } };
const noSleep = async () => {};

await test("dừng khẩn cấp: chặn, không gọi mạng, không giữ ngân sách, có ghi nhật ký", async () => {
  const { store, calls } = fakeStore({ settings: { emergency_stopped: true, monthly_budget_usd: 20 } });
  const { fetchImpl, calls: net } = scriptedFetch([{ body: OK_BODY }]);
  const result = await studio.runStudioAi(req(), { store, fetchImpl, apiKey: "sk-test-key", sleep: noSleep });
  assert.equal(result.ok, false);
  assert.equal(result.code, "emergency_stop");
  assert.equal(net.length, 0);
  assert.equal(calls.reserve.length, 0);
  assert.equal(calls.blocked[0].errorCode, "emergency_stop");
});

await test("chưa có khóa dịch vụ: báo cấu hình, không gọi mạng, không giữ ngân sách", async () => {
  const { store, calls } = fakeStore();
  const { fetchImpl, calls: net } = scriptedFetch([{ body: OK_BODY }]);
  const result = await studio.runStudioAi(req(), { store, fetchImpl, apiKey: "", sleep: noSleep });
  assert.equal(result.code, "not_configured");
  assert.equal(net.length, 0);
  assert.equal(calls.reserve.length, 0);
});

await test("hết ngân sách: chặn trước khi gọi mạng", async () => {
  const { store } = fakeStore({ reserveOk: false });
  const { fetchImpl, calls: net } = scriptedFetch([{ body: OK_BODY }]);
  const result = await studio.runStudioAi(req(), { store, fetchImpl, apiKey: "sk-test-key", sleep: noSleep });
  assert.equal(result.code, "budget_exhausted");
  assert.equal(net.length, 0);
});

await test("model chưa có giá: không gọi, không giữ ngân sách", async () => {
  const { store, calls } = fakeStore();
  const { fetchImpl, calls: net } = scriptedFetch([{ body: OK_BODY }]);
  const result = await studio.runStudioAi(req({ model: "model-la" }), { store, fetchImpl, apiKey: "sk-test-key", sleep: noSleep });
  assert.equal(result.code, "price_unknown");
  assert.equal(net.length, 0);
  assert.equal(calls.reserve.length, 0);
});

await test("thành công: gửi đúng yêu cầu, quyết toán chi phí thật", async () => {
  const { store, calls } = fakeStore({ settings: { emergency_stopped: false, monthly_budget_usd: 20 } });
  const { fetchImpl, calls: net } = scriptedFetch([{ body: OK_BODY }]);
  const result = await studio.runStudioAi(req({ webSearch: { maxCalls: 2 } }), { store, fetchImpl, apiKey: "sk-test-key", sleep: noSleep });
  assert.equal(result.ok, true);
  assert.equal(result.text, '{"title":"Coffee"}');
  assert.equal(result.costUsd, 0.00035) // gpt-6-luna: 1000*0.10 + 500*0.50 (per 1M);
  assert.equal(net.length, 1);
  assert.equal(net[0].url, "https://api.openai.com/v1/responses");
  assert.equal(net[0].init.headers.Authorization, "Bearer sk-test-key");
  const sent = JSON.parse(net[0].init.body);
  assert.equal(sent.store, false);
  assert.equal(sent.max_tool_calls, 2);
  assert.equal(calls.settle[0].id, "res-1");
  assert.equal(calls.settle[0].patch.status, "ok");
  assert.equal(calls.settle[0].patch.costUsd, 0.00035) // gpt-6-luna: 1000*0.10 + 500*0.50 (per 1M);
});

await test("lỗi tạm thời: thử lại rồi thành công, chờ đúng 1 và 3 giây", async () => {
  const { store } = fakeStore();
  const waits = [];
  const { fetchImpl, calls: net } = scriptedFetch([{ status: 500 }, { status: 503 }, { body: OK_BODY }]);
  const result = await studio.runStudioAi(req(), { store, fetchImpl, apiKey: "sk-test-key", sleep: async (ms) => { waits.push(ms); } });
  assert.equal(result.ok, true);
  assert.equal(net.length, 3);
  assert.deepEqual(waits, [1000, 3000]);
});

await test("hết lượt thử lại: báo dịch vụ không phản hồi, không tính phí", async () => {
  const { store, calls } = fakeStore();
  const { fetchImpl, calls: net } = scriptedFetch([{ status: 500 }, { status: 500 }, { status: 500 }]);
  const result = await studio.runStudioAi(req(), { store, fetchImpl, apiKey: "sk-test-key", sleep: noSleep });
  assert.equal(result.code, "upstream");
  assert.equal(net.length, 3);
  assert.equal(calls.settle[0].patch.costUsd, 0);
});

await test("từ chối (401): không thử lại, không tính phí, không lộ nội dung lỗi", async () => {
  const { store, calls } = fakeStore();
  const { fetchImpl, calls: net } = scriptedFetch([{ status: 401, body: { error: { message: "Incorrect API key sk-abc" } } }]);
  const result = await studio.runStudioAi(req(), { store, fetchImpl, apiKey: "sk-test-key", sleep: noSleep });
  assert.equal(result.code, "rejected");
  assert.equal(net.length, 1);
  assert.equal(calls.settle[0].patch.costUsd, 0);
  assert.ok(!JSON.stringify(result).includes("sk-"));
});

await test("timeout: thử lại, hết lượt thì tính theo mức ước tính (không biết có bị tính phí)", async () => {
  const { store, calls } = fakeStore();
  const timeout = Object.assign(new Error("The operation timed out."), { name: "TimeoutError" });
  const { fetchImpl, calls: net } = scriptedFetch([timeout, timeout, timeout]);
  const result = await studio.runStudioAi(req(), { store, fetchImpl, apiKey: "sk-test-key", sleep: noSleep });
  assert.equal(result.code, "timeout");
  assert.equal(net.length, 3);
  assert.ok(calls.settle[0].patch.costUsd > 0);
});

await test("phản hồi thiếu văn bản: báo sai định dạng, vẫn tính phí thật", async () => {
  const { store, calls } = fakeStore();
  const { fetchImpl } = scriptedFetch([{ body: { output: [], usage: { input_tokens: 1000, output_tokens: 500 } } }]);
  const result = await studio.runStudioAi(req(), { store, fetchImpl, apiKey: "sk-test-key", sleep: noSleep });
  assert.equal(result.code, "invalid_response");
  assert.equal(calls.settle[0].patch.status, "error");
  assert.equal(calls.settle[0].patch.costUsd, 0.00035) // gpt-6-luna: 1000*0.10 + 500*0.50 (per 1M);
});

await test("không quyết toán được vẫn trả kết quả (dòng giữ chỗ được tính như đã chi)", async () => {
  const { store } = fakeStore({ failSettle: true });
  const { fetchImpl } = scriptedFetch([{ body: OK_BODY }]);
  const result = await studio.runStudioAi(req(), { store, fetchImpl, apiKey: "sk-test-key", sleep: noSleep });
  assert.equal(result.ok, true);
});

// ----- Kiểm tra tĩnh -----
const migration = read("supabase/migrations/20270120_content_studio_foundation.sql");
await test("migration: ràng buộc AI không tự đăng và luôn cần duyệt", async () => {
  assert.match(migration, /auto_publish_enabled BOOLEAN NOT NULL DEFAULT FALSE CHECK \(auto_publish_enabled = FALSE\)/);
  assert.match(migration, /review_required BOOLEAN NOT NULL DEFAULT TRUE CHECK \(review_required = TRUE\)/);
  assert.match(migration, /CHECK \(cardinality\(publish_weekdays\) = weekly_post_target\)/);
});

await test("migration: RLS bật cho cả ba bảng và thu quyền anon/authenticated", async () => {
  for (const table of ["seo_agent_settings", "ai_usage_log", "post_revisions"]) {
    assert.match(migration, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`));
  }
  assert.match(migration, /REVOKE ALL ON public\.seo_agent_settings, public\.ai_usage_log, public\.post_revisions FROM anon, authenticated/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.ai_budget_reserve[^;]*FROM PUBLIC, anon, authenticated/);
});

await test("mã nguồn không bao giờ bật tự động đăng hoặc bỏ duyệt", async () => {
  const files = ["lib/content-studio", "lib/ai/studio-openai.ts", "lib/db/local.ts", "lib/db/supabase.ts", "app/crm/content-studio", "app/blog-actions.ts"];
  const walk = (rel) => {
    const abs = join(ROOT, rel);
    if (statSync(abs).isDirectory()) {
      const { readdirSync } = requireNode("node:fs");
      return readdirSync(abs).flatMap((n) => walk(join(rel, n)));
    }
    return [rel];
  };
  for (const f of files.flatMap(walk)) {
    const s = read(f);
    assert.ok(!/auto_publish_enabled:\s*true/.test(s), `${f} bật tự động đăng`);
    assert.ok(!/review_required:\s*false/.test(s), `${f} bỏ bước duyệt`);
  }
});

await test("dịch thuật, tin nhắn, chứng nhận không đi qua lớp AI của Content Studio", async () => {
  const others = ["lib/ai/translate-content.ts", "lib/ai/translate-aplus.ts", "lib/ai/certificate-scan.ts", "lib/chat/translate.ts"];
  for (const f of others) {
    if (!existsSync(join(ROOT, f))) continue;
    assert.ok(!/studio-openai|content-studio/.test(read(f)), `${f} không được phụ thuộc Content Studio`);
  }
});

await test("trang Content Studio không hiển thị khóa API", async () => {
  const pages = ["app/crm/content-studio/page.tsx", "app/crm/content-studio/settings/page.tsx", "app/crm/content-studio/settings/forms.tsx"];
  for (const f of pages) {
    const s = read(f);
    assert.ok(!/\$\{process\.env|process\.env\.OPENAI_API_KEY\}/.test(s), `${f} có thể in khóa`);
  }
});

await test("điều hướng chỉ trỏ tới trang đã có", async () => {
  const sidebar = read("components/sidebar.tsx");
  const hrefs = [...sidebar.matchAll(/href: "(\/crm\/(?:content-studio|posts)[^"]*)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length >= 3, "thiếu mục điều hướng Content Studio");
  for (const href of hrefs) {
    assert.ok(existsSync(join(ROOT, "app", href, "page.tsx")), `Liên kết không có trang: ${href}`);
  }
});

await test("bài viết: người thao tác được ghi lại, không nhận từ form", async () => {
  const actions = read("app/blog-actions.ts");
  assert.match(actions, /guard\("blog\.manage"\)/);
  assert.match(actions, /origin: "manual"/);
  assert.match(actions, /recordRevision/);
  const payload = read("lib/blog/post-payload.ts");
  assert.ok(!/"origin"|"created_by"|"published_by"/.test(payload), "whitelist bài viết không được nhận cột kiểm soát");
});

await test("quyền seo.manage chỉ cấp cho quản trị viên", async () => {
  const perms = read("lib/auth/permissions.ts");
  assert.match(perms, /\| "seo\.manage"/);
  const matrix = perms.slice(perms.indexOf("const MATRIX"), perms.indexOf("/** Trang mở đầu"));
  const roles = matrix.split(/\n  (\w+): \[/).slice(1);
  const withSeo = [];
  for (let i = 0; i < roles.length; i += 2) if (roles[i + 1].includes('"seo.manage"')) withSeo.push(roles[i]);
  assert.deepEqual(withSeo, ["admin"]);
});

console.log(`check:content-studio — ${passed} kiểm tra đạt, ${failures.length} lỗi`);
if (failures.length > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}

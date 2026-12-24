import { test } from "node:test";
import assert from "node:assert/strict";

import { DEFAULT_STUDIO_MODEL, resolveStudioModel, selectableStudioModels, studioModelSpec } from "@/lib/content-studio/models";
import { costUsd, estimateUsd, PRICE_VERSION, WEB_SEARCH_CONTENT_TOKEN_ALLOWANCE } from "@/lib/content-studio/pricing";
import { DEFAULT_STUDIO_VALUES, parseStudioSettings } from "@/lib/content-studio/settings-core";
import { countWebSearchCalls, buildResponsesBody, readUsage } from "@/lib/content-studio/ai-core";

test("Mặc định là gpt-6-luna và đã xác minh giá", () => {
  assert.equal(DEFAULT_STUDIO_MODEL, "gpt-6-luna");
  const spec = studioModelSpec("gpt-6-luna");
  assert.ok(spec);
  assert.equal(spec?.status, "verified");
  assert.equal(spec?.shortPrice.input, 0.1);
  assert.equal(spec?.shortPrice.output, 0.5);
  assert.equal(spec?.webSearchPerThousandCalls, 10);
  assert.equal(DEFAULT_STUDIO_VALUES.ai_model, "gpt-6-luna");
  assert.match(PRICE_VERSION, /^2026-12-18/);
});

test("Chỉ model đã xác minh mới chọn được; model ngừng hỗ trợ không xuất hiện", () => {
  const ids = selectableStudioModels().map((m) => m.id);
  assert.deepEqual(ids, ["gpt-6-luna", "gpt-6.1-terra"]);
  assert.equal(studioModelSpec("gpt-4.1-mini")?.status, "deprecated");
});

test("Chọn model: cài đặt > biến môi trường > mặc định; không tự đổi sang model đắt hơn", () => {
  assert.deepEqual(resolveStudioModel("gpt-6-luna", "gpt-4.1-mini"), { id: "gpt-6-luna", source: "settings", valid: true });
  assert.deepEqual(resolveStudioModel(null, "gpt-4.1-mini"), { id: "gpt-4.1-mini", source: "env", valid: false });
  assert.deepEqual(resolveStudioModel(null, "model-la"), { id: "model-la", source: "env", valid: false });
  assert.deepEqual(resolveStudioModel(null, undefined), { id: "gpt-6-luna", source: "default", valid: true });
});

test("Cài đặt từ form: từ chối model ngoài danh mục", () => {
  const base = { weekly_post_target: "3", publish_weekdays: ["1", "3", "5"], run_hour: "7", monthly_budget_usd: "20" };
  const ok = parseStudioSettings({ ...base, ai_model: "gpt-6-luna" });
  assert.equal(ok.ok, true);
  const bad = parseStudioSettings({ ...base, ai_model: "gpt-4.1" });
  assert.equal(bad.ok, false);
});

test("Chi phí thực tế: token + phí web search (10 USD/1000 lượt)", () => {
  // 10.000 đầu vào, 2.000 đầu ra, 2 lượt web search
  const cost = costUsd("gpt-6-luna", 10_000, 2_000, { webSearchCalls: 2 });
  // 10000*0.10/1e6 + 2000*0.50/1e6 + 2*10/1000 = 0.001 + 0.001 + 0.02
  assert.equal(cost, 0.022);
});

test("Token đã cache tính theo giá cache", () => {
  const cost = costUsd("gpt-6-luna", 10_000, 0, { cachedInputTokens: 10_000 });
  assert.equal(cost, 0.0001);
});

test("Ngữ cảnh dài trên 272K token: áp dụng giá dài cho toàn yêu cầu", () => {
  const short = costUsd("gpt-6-luna", 272_000, 0);
  const long = costUsd("gpt-6-luna", 272_001, 0);
  assert.ok(short !== null && long !== null);
  assert.ok(long > short * 1.9);
});

test("Model không có giá: không tính được, không đoán", () => {
  assert.equal(costUsd("model-la", 1, 1), null);
  assert.equal(estimateUsd("model-la", 10, 10), null);
});

test("Ước tính giữ chỗ luôn lớn hơn hoặc bằng chi phí tối đa thực tế với token đầu vào đã dự phòng", () => {
  const estimate = estimateUsd("gpt-6-luna", 9_000, 4_000, { webSearchMaxCalls: 3 });
  assert.ok(estimate !== null);
  const expectedTokens = 3000 + 500 + 3 * WEB_SEARCH_CONTENT_TOKEN_ALLOWANCE;
  const minimum = (expectedTokens * 0.1 + 4000 * 0.5) / 1e6 + 3 * 10 / 1000;
  assert.ok((estimate as number) >= minimum - 1e-9);
});

test("Yêu cầu Responses: web_search (không dùng web_search_preview), store=false, JSON schema strict", () => {
  const body = buildResponsesBody({
    model: "gpt-6-luna",
    instructions: "x",
    input: "y",
    schemaName: "brief",
    schema: { type: "object" },
    maxOutputTokens: 100,
    webSearch: { maxCalls: 3 },
  });
  assert.deepEqual(body.tools, [{ type: "web_search" }]);
  assert.equal(body.max_tool_calls, 3);
  assert.equal(body.store, false);
  assert.equal((body.text as { format: { strict: boolean } }).format.strict, true);
});

test("Đếm lượt web search và token đã cache từ phản hồi", () => {
  const data = {
    output: [{ type: "web_search_call" }, { type: "message" }, { type: "web_search_call" }],
    usage: { input_tokens: 100, output_tokens: 20, input_tokens_details: { cached_tokens: 40 } },
  };
  assert.equal(countWebSearchCalls(data), 2);
  assert.deepEqual(readUsage(data), { inputTokens: 100, outputTokens: 20, cachedInputTokens: 40 });
  assert.equal(readUsage({}), null);
});

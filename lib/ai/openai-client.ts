import "server-only";

import { randomUUID } from "node:crypto";

import { activePricing, estimateCostUsd, maxCostUsd, roughTokenCount, roundUsd, type PricingTable, type UsageCounts } from "@/lib/ai/pricing";

/**
 * Client OpenAI dùng chung (Responses API) cho các tính năng AI MỚI.
 *
 * Phạm vi giai đoạn 2: chỉ là nền móng. Các tính năng đang chạy (dịch, chat, chứng nhận,
 * mùa vụ…) vẫn gọi API theo cách cũ và KHÔNG đi qua file này.
 *
 * Mỗi lời gọi:
 *  1. Kiểm giá model. Model chưa có giá thì từ chối, không đoán.
 *  2. Tính chi phí trần rồi xin `governor` giữ chỗ ngân sách (governor cũng kiểm nút dừng khẩn cấp).
 *  3. Gọi API với timeout cho từng lượt, thử lại có giới hạn khi lỗi tạm thời.
 *  4. Đọc usage thật (token, token cache, số lượt web search), tính chi phí và báo lại governor.
 *
 * Không ghi prompt hay nội dung trả lời vào log; governor chỉ nhận số đếm và mã lỗi.
 */

export type AiFailureCode =
  | "not_configured"
  | "pricing_unknown"
  | "emergency_stop"
  | "agent_disabled"
  | "budget_exceeded"
  | "governor_unavailable"
  | "timeout"
  | "rate_limited"
  | "openai_error"
  | "incomplete"
  | "refused"
  | "invalid_output";

export interface ReserveInput {
  feature: string;
  jobId: string | null;
  requestId: string;
  model: string;
  reservedCostUsd: number;
  pricingVersion: string;
}

export interface SettleInput {
  requestId: string;
  status: "succeeded" | "failed";
  errorCode: AiFailureCode | null;
  usage: UsageCounts;
  estimatedCostUsd: number;
  durationMs: number;
  openaiRequestId: string | null;
  attempts: number;
}

export type ReserveResult =
  | { ok: true }
  | { ok: false; code: "emergency_stop" | "agent_disabled" | "budget_exceeded" | "governor_unavailable"; message: string };

/** Lớp kiểm soát chi phí theo tính năng (ví dụ lib/seo-agent/governor.ts). */
export interface AiGovernor {
  reserve(input: ReserveInput): Promise<ReserveResult>;
  settle(input: SettleInput): Promise<void>;
}

export interface JsonSchemaFormat {
  name: string;
  schema: Record<string, unknown>;
  /** Mặc định true: model phải theo đúng schema. */
  strict?: boolean;
}

export interface AiRequest<T = unknown> {
  /** Tên tính năng, ví dụ "seo.research". Bắt buộc để tính ngân sách theo tính năng. */
  feature: string;
  jobId?: string | null;
  model: string;
  instructions: string;
  input: string;
  maxOutputTokens: number;
  /** Timeout cho MỖI lượt gọi (ms). Mặc định 60 giây, tối đa 280 giây để vừa giới hạn hàm Vercel. */
  timeoutMs?: number;
  /** Số lần thử lại khi lỗi tạm thời (0–3, mặc định 2). */
  maxRetries?: number;
  /** Đầu ra JSON có cấu trúc (Structured Outputs). */
  jsonSchema?: JsonSchemaFormat;
  /** Kiểm tra thêm dữ liệu JSON đã parse (ví dụ bằng zod). Ném lỗi hoặc trả null nếu không hợp lệ. */
  validate?: (value: unknown) => T | null;
  /** Bật công cụ web_search của Responses API. */
  webSearch?: {
    /** Số lượt công cụ tối đa (cũng dùng để tính chi phí trần). 1–10. */
    maxCalls: number;
    allowedDomains?: string[];
    blockedDomains?: string[];
  };
}

export interface AiSuccess<T> {
  ok: true;
  requestId: string;
  openaiRequestId: string | null;
  text: string;
  data: T | null;
  sources: string[];
  usage: UsageCounts;
  estimatedCostUsd: number;
  pricingVersion: string;
  attempts: number;
  durationMs: number;
}

export interface AiFailure {
  ok: false;
  requestId: string;
  code: AiFailureCode;
  /** Câu báo lỗi an toàn để hiện cho nhân viên: không chứa khoá API hay nội dung prompt. */
  message: string;
}

export type AiResult<T> = AiSuccess<T> | AiFailure;

export interface OpenAiClientDeps {
  apiKey?: string;
  governor: AiGovernor;
  fetchImpl?: typeof fetch;
  pricing?: PricingTable;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  newRequestId?: () => string;
  endpoint?: string;
}

const DEFAULT_ENDPOINT = "https://api.openai.com/v1/responses";
const MAX_TIMEOUT_MS = 280_000;
const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504]);
const FEATURE_RE = /^[a-z][a-z0-9_-]*(\.[a-z0-9_-]+){0,3}$/;

function clampInt(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

/** Đọc token usage của Responses API. */
export function readUsage(payload: unknown): Omit<UsageCounts, "webSearchCalls"> {
  const usage = record(record(payload)?.usage);
  return {
    inputTokens: num(usage?.input_tokens),
    cachedInputTokens: num(record(usage?.input_tokens_details)?.cached_tokens),
    outputTokens: num(usage?.output_tokens),
  };
}

/**
 * Đếm lượt web search có tính phí: item `web_search_call` có action.type = "search".
 * Item thiếu action (dạng cũ) vẫn tính là một lượt tìm kiếm cho chắc.
 */
export function countWebSearchCalls(payload: unknown): number {
  const output = record(payload)?.output;
  if (!Array.isArray(output)) return 0;
  return output.filter((item) => {
    const it = record(item);
    if (it?.type !== "web_search_call") return false;
    const action = record(it.action);
    return !action || action.type === undefined || action.type === "search";
  }).length;
}

/** Ghép chữ trả lời; đồng thời báo nếu model từ chối. */
export function readOutput(payload: unknown): { text: string; refusal: boolean; sources: string[] } {
  const root = record(payload);
  const parts: string[] = [];
  const sources = new Set<string>();
  let refusal = false;
  for (const item of Array.isArray(root?.output) ? root.output : []) {
    const it = record(item);
    if (it?.type === "web_search_call") {
      const list = record(it.action)?.sources;
      if (Array.isArray(list)) for (const s of list) { const url = record(s)?.url; if (typeof url === "string") sources.add(url); }
    }
    if (it?.type !== "message" || !Array.isArray(it.content)) continue;
    for (const c of it.content) {
      const content = record(c);
      if (content?.type === "refusal") refusal = true;
      if (content?.type === "output_text" && typeof content.text === "string") {
        parts.push(content.text);
        for (const a of Array.isArray(content.annotations) ? content.annotations : []) {
          const url = record(a)?.url;
          if (typeof url === "string") sources.add(url);
        }
      }
    }
  }
  const text = parts.length ? parts.join("") : typeof root?.output_text === "string" ? root.output_text : "";
  return { text, refusal, sources: [...sources] };
}

function retryAfterMs(response: Response): number | null {
  const raw = response.headers.get("retry-after-ms") ?? null;
  if (raw && Number.isFinite(Number(raw))) return Number(raw);
  const seconds = response.headers.get("retry-after");
  if (seconds && Number.isFinite(Number(seconds))) return Number(seconds) * 1000;
  return null;
}

function isAbort(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name;
  return name === "AbortError" || name === "TimeoutError";
}

export function buildRequestBody(request: AiRequest<unknown>): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: request.model,
    instructions: request.instructions,
    input: request.input,
    max_output_tokens: request.maxOutputTokens,
    // Không lưu hội thoại phía OpenAI: không cần cho tác vụ một lượt.
    store: false,
  };
  if (request.jsonSchema) {
    body.text = {
      format: { type: "json_schema", name: request.jsonSchema.name, schema: request.jsonSchema.schema, strict: request.jsonSchema.strict ?? true },
    };
  }
  if (request.webSearch) {
    const filters: Record<string, string[]> = {};
    if (request.webSearch.allowedDomains?.length) filters.allowed_domains = request.webSearch.allowedDomains.slice(0, 100);
    if (request.webSearch.blockedDomains?.length) filters.blocked_domains = request.webSearch.blockedDomains.slice(0, 100);
    body.tools = [{ type: "web_search", ...(Object.keys(filters).length ? { filters } : {}) }];
    body.max_tool_calls = clampInt(request.webSearch.maxCalls, 1, 10, 3);
    body.include = ["web_search_call.action.sources"];
  }
  return body;
}

function parseJson(text: string): unknown {
  const stripped = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  return JSON.parse(stripped);
}

const ZERO: UsageCounts = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, webSearchCalls: 0 };

export async function callOpenAi<T = unknown>(request: AiRequest<T>, deps: OpenAiClientDeps): Promise<AiResult<T>> {
  const newId = deps.newRequestId ?? randomUUID;
  const requestId = newId();
  const fail = (code: AiFailureCode, message: string): AiFailure => ({ ok: false, requestId, code, message });

  if (!FEATURE_RE.test(request.feature)) return fail("invalid_output", "Tên tính năng AI không hợp lệ.");
  const apiKey = deps.apiKey?.trim();
  if (!apiKey) return fail("not_configured", "Máy chủ chưa cấu hình OPENAI_API_KEY.");

  const pricing = deps.pricing ?? activePricing();
  const timeoutMs = clampInt(request.timeoutMs, 1_000, MAX_TIMEOUT_MS, 60_000);
  const maxRetries = clampInt(request.maxRetries, 0, 3, 2);
  const maxOutputTokens = clampInt(request.maxOutputTokens, 16, 32_000, 2_000);
  const maxSearches = request.webSearch ? clampInt(request.webSearch.maxCalls, 1, 10, 3) : 0;
  const normalized: AiRequest<T> = {
    ...request,
    maxOutputTokens,
    ...(request.webSearch ? { webSearch: { ...request.webSearch, maxCalls: maxSearches } } : {}),
  };
  const body = buildRequestBody(normalized);
  const attemptCap = maxCostUsd(request.model, {
    inputTokens: roughTokenCount(request.instructions + request.input + (request.jsonSchema ? JSON.stringify(request.jsonSchema.schema) : "")),
    maxOutputTokens,
    maxWebSearchCalls: maxSearches,
  }, pricing);
  if (attemptCap === null) return fail("pricing_unknown", `Chưa có giá cho model "${request.model}" trong bảng giá ${pricing.version}; không gọi để tránh vượt ngân sách.`);

  // Giữ chỗ cho mọi lượt có thể xảy ra: lượt bị timeout vẫn có thể bị tính phí.
  const reservedCostUsd = roundUsd(attemptCap * (maxRetries + 1));
  let reserved: ReserveResult;
  try {
    reserved = await deps.governor.reserve({
      feature: request.feature,
      jobId: request.jobId ?? null,
      requestId,
      model: request.model,
      reservedCostUsd,
      pricingVersion: pricing.version,
    });
  } catch (error) {
    console.error("[ai] governor reserve failed", { feature: request.feature, requestId, error: (error as Error)?.message });
    return fail("governor_unavailable", "Không kiểm được ngân sách AI nên chưa gọi.");
  }
  if (!reserved.ok) return fail(reserved.code, reserved.message);

  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const started = now();
  let attempts = 0;
  let uncertainAttempts = 0;
  let lastCode: AiFailureCode = "openai_error";
  let lastMessage = "OpenAI không trả lời.";
  let openaiRequestId: string | null = null;

  const settle = async (status: SettleInput["status"], errorCode: AiFailureCode | null, usage: UsageCounts, successCost: number) => {
    // Lượt timeout/mất kết nối: không biết OpenAI đã tính phí hay chưa, nên tính theo mức trần.
    const estimated = roundUsd(successCost + uncertainAttempts * attemptCap);
    try {
      await deps.governor.settle({
        requestId, status, errorCode, usage, estimatedCostUsd: estimated,
        durationMs: Math.max(0, now() - started), openaiRequestId, attempts,
      });
    } catch (error) {
      // Không chặn kết quả: phần giữ chỗ vẫn được tính vào ngân sách nên an toàn.
      console.error("[ai] governor settle failed", { feature: request.feature, requestId, error: (error as Error)?.message });
    }
    return estimated;
  };

  while (attempts <= maxRetries) {
    attempts += 1;
    let response: Response;
    try {
      response = await fetchImpl(deps.endpoint ?? DEFAULT_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "X-Client-Request-Id": requestId,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      uncertainAttempts += 1;
      lastCode = isAbort(error) ? "timeout" : "openai_error";
      lastMessage = isAbort(error) ? "OpenAI trả lời quá thời gian cho phép." : "Không kết nối được tới OpenAI.";
      if (attempts <= maxRetries) { await sleep(Math.min(8_000, 500 * 2 ** (attempts - 1))); continue; }
      break;
    }

    openaiRequestId = response.headers.get("x-request-id") ?? openaiRequestId;
    if (!response.ok) {
      let errorCode = "";
      try { errorCode = String(record(record(await response.json())?.error)?.code ?? ""); } catch { /* bỏ qua */ }
      // Hết hạn mức tài khoản không phải lỗi tạm thời.
      const retryable = RETRYABLE_STATUS.has(response.status) && errorCode !== "insufficient_quota";
      lastCode = response.status === 429 ? "rate_limited" : "openai_error";
      lastMessage = `OpenAI trả lỗi HTTP ${response.status}${errorCode ? ` (${errorCode})` : ""}.`;
      if (retryable && attempts <= maxRetries) {
        const wait = retryAfterMs(response) ?? 500 * 2 ** (attempts - 1);
        await sleep(Math.min(8_000, Math.max(0, wait)));
        continue;
      }
      break;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      uncertainAttempts += 1;
      lastCode = "invalid_output";
      lastMessage = "OpenAI trả dữ liệu không đọc được.";
      break;
    }

    const usage: UsageCounts = { ...readUsage(payload), webSearchCalls: countWebSearchCalls(payload) };
    const cost = estimateCostUsd(request.model, usage, pricing) ?? attemptCap;
    const output = readOutput(payload);
    const status = record(payload)?.status;

    const failAfterUsage = async (code: AiFailureCode, message: string) => {
      await settle("failed", code, usage, cost);
      return fail(code, message);
    };

    if (status === "incomplete") return failAfterUsage("incomplete", "Câu trả lời bị cắt (vượt giới hạn token hoặc bị lọc).");
    if (output.refusal) return failAfterUsage("refused", "Model từ chối yêu cầu.");
    if (status !== undefined && status !== "completed") return failAfterUsage("openai_error", `Trạng thái phản hồi: ${String(status)}.`);

    let data: T | null = null;
    if (request.jsonSchema || request.validate) {
      try {
        const parsed = parseJson(output.text);
        data = request.validate ? request.validate(parsed) : (parsed as T);
      } catch {
        data = null;
      }
      if (data === null) return failAfterUsage("invalid_output", "Kết quả JSON không đúng cấu trúc yêu cầu.");
    }

    const estimated = await settle("succeeded", null, usage, cost);
    return {
      ok: true, requestId, openaiRequestId, text: output.text, data, sources: output.sources,
      usage, estimatedCostUsd: estimated, pricingVersion: pricing.version, attempts, durationMs: Math.max(0, now() - started),
    };
  }

  await settle("failed", lastCode, ZERO, 0);
  return fail(lastCode, lastMessage);
}

/** Tạo client với khoá API từ môi trường máy chủ. */
export function createOpenAiClient(governor: AiGovernor, overrides: Partial<Omit<OpenAiClientDeps, "governor">> = {}) {
  const deps: OpenAiClientDeps = { apiKey: process.env.OPENAI_API_KEY, ...overrides, governor };
  return { call: <T>(request: AiRequest<T>) => callOpenAi<T>(request, deps) };
}

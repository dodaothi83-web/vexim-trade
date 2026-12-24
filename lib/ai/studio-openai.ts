import "server-only";

import { getStore } from "@/lib/db";
import type { DataStore } from "@/lib/db/types";
import type { AiFeature, SeoAgentSettings } from "@/lib/types";
import {
  buildResponsesBody,
  countWebSearchCalls,
  extractOutputText,
  extractWebSources,
  isRetryableStatus,
  readUsage,
  retryDelayMs,
  STUDIO_AI_MESSAGES,
  type StudioAiErrorCode,
} from "@/lib/content-studio/ai-core";
import { DEFAULT_MONTHLY_BUDGET_USD, PROMPT_VERSION, RETRY_CONFIG } from "@/lib/content-studio/constants";
import { costUsd, estimateUsd, PRICE_VERSION } from "@/lib/content-studio/pricing";
import { resolveStudioModel, studioModelSpec } from "@/lib/content-studio/models";
import { toProviderSchema } from "@/lib/seo-kb/json-schema";
import { monthStartIso } from "@/lib/content-studio/budget";
import { isMissingSchemaError } from "@/lib/content-studio/settings-core";

/**
 * Lớp gọi AI dùng chung cho Content Studio (máy chủ).
 *
 * Thứ tự kiểm tra, mỗi bước đều có thể dừng yêu cầu:
 *   1. Dừng khẩn cấp đang bật → chặn, ghi nhật ký.
 *   2. Chưa có khóa dịch vụ → báo cấu hình, không gọi.
 *   3. Ước tính chi phí tối đa → giữ chỗ trong ngân sách tháng (khóa để tránh vượt khi chạy song song).
 *   4. Gọi Responses API có timeout và thử lại tối đa 2 lần, chỉ với lỗi tạm thời.
 *   5. Quyết toán chi phí thật và ghi nhật ký.
 *
 * Khóa API chỉ đọc từ biến môi trường, không bao giờ đưa vào kết quả hay thông báo.
 * Dịch thuật, tin nhắn, kiểm tra chứng nhận KHÔNG đi qua lớp này nên không bị ảnh hưởng.
 */

/** Số ký tự tương đương khi giữ chỗ chi phí cho một ảnh 512px (khoảng 1.500 token, dư so với thực tế). */
const IMAGE_INPUT_CHARS = 4500;

const ENDPOINT = "https://api.openai.com/v1/responses";

export interface StudioAiRequest {
  feature: AiFeature;
  instructions: string;
  input: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  webSearch?: { maxCalls: number };
  /** Ảnh gửi kèm để AI xem, mỗi ảnh có nhãn. Dữ liệu dạng data URL, không gửi địa chỉ riêng tư. */
  images?: { label: string; dataUrl: string }[];
  /** Không thử lại khi lỗi: dùng cho bước phụ, có thể bấm lại bằng tay. */
  noRetry?: boolean;
  /** Thời gian chờ riêng (mili giây). Tra cứu web và viết bài dài cần lâu hơn mặc định. */
  timeoutMs?: number;
  postId?: string | null;
  actorName?: string | null;
  model?: string;
}

export type StudioAiResult =
  | { ok: true; text: string; costUsd: number; usageId: string; webSources?: string[] }
  | { ok: false; code: StudioAiErrorCode; message: string };

export interface StudioAiDeps {
  store?: DataStore;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  apiKey?: string | null;
}

function fail(code: StudioAiErrorCode): StudioAiResult {
  return { ok: false, code, message: STUDIO_AI_MESSAGES[code] };
}

function isTimeoutError(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
}

/** Model đang dùng cho Content Studio (đã kiểm tra có trong danh mục đã xác minh). */
export function configuredModel(settingModel?: string | null): { id: string; valid: boolean; source: string } {
  return resolveStudioModel(settingModel, process.env.OPENAI_CONTENT_STUDIO_MODEL);
}

export async function runStudioAi(req: StudioAiRequest, deps: StudioAiDeps = {}): Promise<StudioAiResult> {
  const store = deps.store ?? getStore();
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? (() => new Date());
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const apiKey = deps.apiKey === undefined ? process.env.OPENAI_API_KEY?.trim() || null : deps.apiKey;
  // 1. Dừng khẩn cấp
  let settings: SeoAgentSettings | null;
  try {
    settings = await store.getStudioSettings();
  } catch (error) {
    if (!isMissingSchemaError(error)) console.error("[content-studio] không đọc được cấu hình AI");
    return fail("database");
  }
  const chosen = req.model
    ? { id: req.model, valid: Boolean(studioModelSpec(req.model)?.status === "verified") }
    : configuredModel(settings?.ai_model);
  const model = chosen.id;
  const base = {
    feature: req.feature,
    model,
    postId: req.postId ?? null,
    actorName: req.actorName ?? null,
    priceVersion: PRICE_VERSION,
    promptVersion: PROMPT_VERSION,
  };

  if (settings?.emergency_stopped) {
    await store.recordBlockedAiUsage({ ...base, errorCode: "emergency_stop" }).catch(() => undefined);
    return fail("emergency_stop");
  }

  // 2. Cấu hình khóa và model
  if (!apiKey) return fail("not_configured");
  if (!chosen.valid) return fail("price_unknown");
  const webCalls = req.webSearch?.maxCalls ?? 0;
  const providerSchema = toProviderSchema(req.schema);

  // 3. Giữ chỗ ngân sách
  const estimate = estimateUsd(model, req.instructions.length + req.input.length + (req.images?.length ?? 0) * IMAGE_INPUT_CHARS, req.maxOutputTokens, { webSearchMaxCalls: webCalls });
  if (estimate === null) return fail("price_unknown");
  const limit = settings?.monthly_budget_usd ?? DEFAULT_MONTHLY_BUDGET_USD;
  let reservationId: string;
  try {
    const reservation = await store.reserveAiBudget({
      feature: req.feature,
      model,
      estimateUsd: estimate,
      limitUsd: limit,
      monthStart: monthStartIso(now()),
      postId: base.postId,
      actorName: base.actorName,
      priceVersion: PRICE_VERSION,
      promptVersion: PROMPT_VERSION,
    });
    if (!reservation.ok) return fail("budget_exhausted");
    reservationId = reservation.id;
  } catch {
    console.error("[content-studio] không giữ được ngân sách AI");
    return fail("database");
  }

  const settle = async (patch: Parameters<DataStore["settleAiUsage"]>[1]) => {
    try {
      await store.settleAiUsage(reservationId, patch);
    } catch {
      // Không ghi được quyết toán: dòng vẫn ở trạng thái giữ chỗ nên được tính như đã chi (an toàn cho ngân sách).
      console.error("[content-studio] không quyết toán được chi phí AI");
    }
  };

  // 4. Gọi có timeout và thử lại
  const body = JSON.stringify(
    buildResponsesBody({
      model,
      instructions: req.instructions,
      input: req.input,
      schemaName: req.schemaName,
      schema: providerSchema,
      maxOutputTokens: req.maxOutputTokens,
      webSearch: req.webSearch,
      images: req.images,
    }),
  );
  const started = Date.now();
  let attempt = 0;
  let data: unknown = null;

  while (true) {
    try {
      const res = await fetchImpl(ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(req.timeoutMs ?? RETRY_CONFIG.timeoutMs),
      });
      if (res.ok) {
        // Đã được tính phí; JSON hỏng không được thử lại mà xử lý là invalid_response.
        data = await res.json().catch(() => null);
        break;
      }
      if (!isRetryableStatus(res.status)) {
        // Lỗi từ chối: không bị tính phí. Không đọc nội dung lỗi để tránh lộ thông tin.
        await settle({ status: "error", errorCode: "rejected", costUsd: 0, durationMs: Date.now() - started });
        return fail("rejected");
      }
      const delay = req.noRetry ? null : retryDelayMs(attempt);
      if (delay === null) {
        await settle({ status: "error", errorCode: "upstream", costUsd: 0, durationMs: Date.now() - started });
        return fail("upstream");
      }
      await sleep(delay);
      attempt += 1;
    } catch (error) {
      // Timeout hoặc lỗi mạng: không biết có bị tính phí hay không, nên tính theo mức ước tính.
      const code: StudioAiErrorCode = isTimeoutError(error) ? "timeout" : "upstream";
      const delay = req.noRetry ? null : retryDelayMs(attempt);
      if (delay === null) {
        await settle({ status: "error", errorCode: code, costUsd: estimate, durationMs: Date.now() - started });
        return fail(code);
      }
      await sleep(delay);
      attempt += 1;
    }
  }

  // 5. Quyết toán
  const usage = readUsage(data);
  const text = extractOutputText(data);
  const searchCalls = countWebSearchCalls(data);
  const actualCost = usage
    ? costUsd(model, usage.inputTokens, usage.outputTokens, { webSearchCalls: searchCalls, cachedInputTokens: usage.cachedInputTokens })
    : null;
  const billed = actualCost ?? estimate;
  if (!text) {
    await settle({ status: "error", errorCode: "invalid_response", inputTokens: usage?.inputTokens, outputTokens: usage?.outputTokens, costUsd: billed, durationMs: Date.now() - started });
    return fail("invalid_response");
  }
  await settle({ status: "ok", inputTokens: usage?.inputTokens ?? null, outputTokens: usage?.outputTokens ?? null, costUsd: billed, durationMs: Date.now() - started });
  return { ok: true, text, costUsd: billed, usageId: reservationId, webSources: extractWebSources(data) };
}

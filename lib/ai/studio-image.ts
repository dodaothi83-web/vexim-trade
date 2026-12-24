import "server-only";

import { getStore } from "@/lib/db";
import type { DataStore } from "@/lib/db/types";
import { STUDIO_AI_MESSAGES, type StudioAiErrorCode } from "@/lib/content-studio/ai-core";
import { DEFAULT_MONTHLY_BUDGET_USD } from "@/lib/content-studio/constants";
import { monthStartIso } from "@/lib/content-studio/budget";
import { IMAGE_PROMPT_VERSION } from "@/lib/content-studio/article-images";

/**
 * Tạo một ảnh minh họa bằng OpenAI Images API. Dùng chung ngân sách tháng và nút dừng khẩn cấp với phần viết bài.
 * Không tự thử lại: mỗi lần bấm là tối đa một lần tính phí.
 * Giá và tham số: developers.openai.com/api/docs/models/gpt-image-2.5-flare (đối chiếu 24/12/2026).
 */
export const IMAGE_MODEL = "gpt-image-2.5-flare";
const IMAGE_PRICE_VERSION = "image-2026-12-24";
const USD_PER_MILLION = { input: 5, output: 30 };
/** Mức giữ chỗ, cao hơn chi phí thường gặp của một ảnh chất lượng medium. */
export const IMAGE_ESTIMATE_USD = 0.12;

export type StudioImageResult = { ok: true; bytes: Uint8Array; costUsd: number } | { ok: false; message: string };

export interface StudioImageDeps { store?: DataStore; fetchImpl?: typeof fetch; apiKey?: string | null; now?: Date }

export async function generateStudioImage(req: { prompt: string; postId: string; actorName: string | null }, deps: StudioImageDeps = {}): Promise<StudioImageResult> {
  const store = deps.store ?? getStore();
  const fail = (code: StudioAiErrorCode): StudioImageResult => ({ ok: false, message: STUDIO_AI_MESSAGES[code] });
  const apiKey = deps.apiKey === undefined ? process.env.OPENAI_API_KEY?.trim() || null : deps.apiKey;
  const base = { feature: "writing" as const, model: IMAGE_MODEL, postId: req.postId, actorName: req.actorName, priceVersion: IMAGE_PRICE_VERSION, promptVersion: IMAGE_PROMPT_VERSION };

  let reservationId: string;
  try {
    const settings = await store.getStudioSettings();
    if (settings?.emergency_stopped) {
      await store.recordBlockedAiUsage({ ...base, errorCode: "emergency_stop" }).catch(() => undefined);
      return fail("emergency_stop");
    }
    if (!apiKey) return fail("not_configured");
    const reservation = await store.reserveAiBudget({
      ...base, estimateUsd: IMAGE_ESTIMATE_USD, limitUsd: settings?.monthly_budget_usd ?? DEFAULT_MONTHLY_BUDGET_USD,
      monthStart: monthStartIso(deps.now ?? new Date()),
    });
    if (!reservation.ok) return fail("budget_exhausted");
    reservationId = reservation.id;
  } catch {
    return fail("database");
  }

  const started = Date.now();
  const settle = (patch: Parameters<DataStore["settleAiUsage"]>[1]) =>
    store.settleAiUsage(reservationId, { ...patch, durationMs: Date.now() - started }).catch(() => console.error("[content-studio] không quyết toán được chi phí ảnh AI"));

  try {
    const res = await (deps.fetchImpl ?? fetch)("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: IMAGE_MODEL, prompt: req.prompt, n: 1, size: "1536x864", quality: "medium", output_format: "webp" }),
      signal: AbortSignal.timeout(150_000),
    });
    if (!res.ok) {
      const code: StudioAiErrorCode = res.status === 429 || res.status >= 500 ? "upstream" : "rejected";
      await settle({ status: "error", errorCode: code, costUsd: 0 });
      // 403 thường là tài khoản OpenAI chưa xác minh tổ chức để dùng mô hình ảnh.
      if (res.status === 403) return { ok: false, message: "OpenAI chưa cho tài khoản này tạo ảnh. Vào trang cài đặt tổ chức của OpenAI để xác minh, rồi thử lại." };
      return fail(code);
    }
    const data = (await res.json().catch(() => null)) as { data?: { b64_json?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } } | null;
    const usage = data?.usage;
    const cost = typeof usage?.input_tokens === "number" && typeof usage.output_tokens === "number"
      ? (usage.input_tokens * USD_PER_MILLION.input + usage.output_tokens * USD_PER_MILLION.output) / 1_000_000
      : IMAGE_ESTIMATE_USD;
    const b64 = data?.data?.[0]?.b64_json;
    await settle({ status: b64 ? "ok" : "error", errorCode: b64 ? undefined : "invalid_response", inputTokens: usage?.input_tokens ?? null, outputTokens: usage?.output_tokens ?? null, costUsd: cost });
    return b64 ? { ok: true, bytes: new Uint8Array(Buffer.from(b64, "base64")), costUsd: cost } : fail("invalid_response");
  } catch (error) {
    const code: StudioAiErrorCode = (error as { name?: string } | null)?.name === "TimeoutError" ? "timeout" : "upstream";
    await settle({ status: "error", errorCode: code, costUsd: IMAGE_ESTIMATE_USD });
    return fail(code);
  }
}

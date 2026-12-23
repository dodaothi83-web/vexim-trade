import { studioModelSpec, type StudioModelSpec } from "@/lib/content-studio/models";

/**
 * Bảng giá có phiên bản. Mỗi lần gọi AI lưu kèm price_version.
 * Khi OpenAI đổi giá: đổi dữ liệu trong models.ts, tăng PRICE_VERSION, không sửa số cũ trong nhật ký.
 * Nguồn: developers.openai.com/api/docs/pricing (đối chiếu 18/12/2026).
 */
export const PRICE_VERSION = "2026-12-18.2";

/** Số token nội dung tìm kiếm ước tính cho mỗi lượt web search khi giữ chỗ (token tính theo giá model, OpenAI không báo trước). */
export const WEB_SEARCH_CONTENT_TOKEN_ALLOWANCE = 8000;

export interface ModelPrice {
  inputPerMillion: number;
  outputPerMillion: number;
}

export function priceFor(model: string): ModelPrice | null {
  const spec = studioModelSpec(model);
  if (!spec) return null;
  return { inputPerMillion: spec.shortPrice.input, outputPerMillion: spec.shortPrice.output };
}

function ratesFor(spec: StudioModelSpec, inputTokens: number) {
  return inputTokens > spec.longContextThreshold ? spec.longPrice : spec.shortPrice;
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Chi phí thực tế. Trả null nếu model không có giá. */
export function costUsd(model: string, inputTokens: number, outputTokens: number, options?: { webSearchCalls?: number; cachedInputTokens?: number }): number | null {
  const spec = studioModelSpec(model);
  if (!spec) return null;
  const rates = ratesFor(spec, inputTokens);
  const cached = Math.min(options?.cachedInputTokens ?? 0, inputTokens);
  const uncached = inputTokens - cached;
  const tokenCost = (uncached * rates.input + cached * rates.cachedInput + outputTokens * rates.output) / 1_000_000;
  const toolCost = ((options?.webSearchCalls ?? 0) * spec.webSearchPerThousandCalls) / 1000;
  return round6(tokenCost + toolCost);
}

/**
 * Chi phí tối đa trước khi gọi, để giữ chỗ ngân sách. Luôn làm tròn lên.
 * Giả định mỗi 3 ký tự là một token, cộng dự phòng; tính cả phí web search tối đa và token nội dung tìm kiếm.
 */
export function estimateUsd(model: string, inputChars: number, maxOutputTokens: number, options?: { webSearchMaxCalls?: number }): number | null {
  const spec = studioModelSpec(model);
  if (!spec) return null;
  const inputTokens = Math.ceil(inputChars / 3) + 500;
  const rates = ratesFor(spec, inputTokens);
  const searchCalls = options?.webSearchMaxCalls ?? 0;
  const searchTokens = searchCalls * WEB_SEARCH_CONTENT_TOKEN_ALLOWANCE;
  const tokenCost = ((inputTokens + searchTokens) * rates.input + maxOutputTokens * rates.output) / 1_000_000;
  const toolCost = (searchCalls * spec.webSearchPerThousandCalls) / 1000;
  return Math.ceil((tokenCost + toolCost) * 1e6) / 1e6;
}

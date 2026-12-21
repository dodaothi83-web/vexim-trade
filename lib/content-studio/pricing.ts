/**
 * Bảng giá có phiên bản (USD cho mỗi 1 triệu token).
 * Mỗi lần gọi AI lưu kèm price_version để biết chi phí được tính theo bảng nào.
 * Khi OpenAI đổi giá: thêm mục mới, tăng PRICE_VERSION, không sửa số cũ trong nhật ký.
 *
 * Nguồn: developers.openai.com/api/docs/models/gpt-4.1-mini (đối chiếu 17/10/2026).
 * Lưu ý: trang model ghi "Deprecated"; cần kiểm tra lịch ngừng hỗ trợ trước khi bật.
 */
export const PRICE_VERSION = "2026-12-18";

export interface ModelPrice {
  inputPerMillion: number;
  outputPerMillion: number;
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  "gpt-4.1-mini": { inputPerMillion: 0.4, outputPerMillion: 1.6 },
};

export function priceFor(model: string): ModelPrice | null {
  return MODEL_PRICES[model] ?? null;
}

/** Chi phí thực tế từ số token đã dùng. Trả null nếu model chưa có giá. */
export function costUsd(model: string, inputTokens: number, outputTokens: number): number | null {
  const price = priceFor(model);
  if (!price) return null;
  const cost = (inputTokens * price.inputPerMillion + outputTokens * price.outputPerMillion) / 1_000_000;
  return Math.round(cost * 1e6) / 1e6;
}

/**
 * Chi phí tối đa (dự phòng) trước khi gọi. Giả định mỗi 3 ký tự là một token,
 * nên ước lượng cao hơn thực tế với tiếng Anh và tiếng Việt.
 */
export function estimateUsd(model: string, inputChars: number, maxOutputTokens: number): number | null {
  const price = priceFor(model);
  if (!price) return null;
  const inputTokens = Math.ceil(inputChars / 3) + 500;
  const cost = (inputTokens * price.inputPerMillion + maxOutputTokens * price.outputPerMillion) / 1_000_000;
  return Math.ceil(cost * 1e6) / 1e6;
}

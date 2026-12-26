/**
 * Model mặc định cho các chức năng AI ngoài Content Studio: dịch, đọc giấy tờ, mô tả ảnh, tra cứu.
 * Content Studio có danh mục riêng ở lib/content-studio/models.ts.
 */
export const DEFAULT_AI_MODEL = "gpt-6-luna";

/** Dịch hồ sơ nhà cung cấp dùng model tốt hơn: mỗi hồ sơ chỉ dịch vài lần, và tên công ty phải đúng. */
export const SUPPLIER_TRANSLATION_MODEL = "gpt-6.1-terra";

/** Model nhận tham số reasoning.effort, gồm cả "none". */
const REASONING_MODELS = new Set([DEFAULT_AI_MODEL, SUPPLIER_TRANSLATION_MODEL]);

/** OpenAI tắt các model này ngày 14/01/2027 và chỉ định gpt-6-luna thay thế (developers.openai.com/api/docs/deprecations). */
const RETIRED = /^(gpt-4\.1|gpt-4\.1-mini|gpt-4o-mini)(-\d{4}-\d{2}-\d{2})?$/;

/** Lấy cấu hình đầu tiên có giá trị. Cấu hình còn trỏ tới model đã ngừng thì dùng model mặc định. */
export function pickAiModel(...configured: (string | null | undefined)[]): string {
  const chosen = configured.map((value) => value?.trim()).find(Boolean);
  return !chosen || RETIRED.test(chosen) ? DEFAULT_AI_MODEL : chosen;
}

/**
 * Các model này mặc định suy luận trước khi trả lời, và phần suy luận tính vào max_output_tokens.
 * Việc ngắn (dịch, đọc giấy tờ) tắt suy luận để không hết hạn mức trước khi có câu trả lời.
 * Model khác có thể không nhận tham số này nên không gửi.
 */
export function reasoningOptions(model: string, effort: "none" | "low" = "none"): { reasoning?: { effort: string } } {
  return REASONING_MODELS.has(model) ? { reasoning: { effort } } : {};
}

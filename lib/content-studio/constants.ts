/**
 * Hằng số của Content Studio. Không import gì để test được bằng node.
 * Thay đổi giá trị ở đây phải cập nhật docs/AI_SEO_MASTER_PLAN.md.
 */

/** Phiên bản prompt. Tăng khi đổi nội dung chỉ dẫn gửi cho AI. */
export const PROMPT_VERSION = "cs-1";

/** Múi giờ cố định của lịch tạo bài và ngân sách tháng. */
export const STUDIO_TIMEZONE = "Asia/Ho_Chi_Minh";
/** Lệch múi giờ (giờ) của Asia/Ho_Chi_Minh, không có giờ mùa hè. */
export const STUDIO_UTC_OFFSET_HOURS = 7;

export const DEFAULT_MONTHLY_BUDGET_USD = 20;
export const MAX_MONTHLY_BUDGET_USD = 500;

/** Giới hạn nghiên cứu nguồn cho mỗi bài (chỉ đọc, không đổi được trong giao diện). */
export const RESEARCH_LIMITS = {
  minSources: 2,
  maxSources: 6,
  maxSearchCalls: 5,
  /** Gồm cả token suy luận của mô hình, nên cần rộng hơn độ dài đề cương. */
  maxOutputTokens: 8000,
} as const;

/** Thử lại có giới hạn: tối đa 2 lần, cách nhau 1 giây rồi 3 giây. */
export const RETRY_CONFIG = {
  maxRetries: 2,
  backoffMs: [1000, 3000],
  timeoutMs: 60_000,
} as const;

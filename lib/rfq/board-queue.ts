import type { Rfq } from "@/lib/types";

/**
 * Hàng chờ đăng bảng (15/12/2026 → 20/12/2026, chủ dự án chốt): nhân viên có thể xếp nhiều RFQ vào hàng chờ
 * cùng lúc. Hàng chờ chưa được tính thời gian: không cảnh báo quá hạn xét duyệt. Thời gian chỉ bắt đầu khi
 * nhân viên vào xét duyệt (lưu nháp hoặc duyệt đăng từ trang RFQ). Thời gian hiệu lực 30 ngày của bài
 * vẫn tính từ lúc duyệt đăng như cũ.
 */
type Specs = Record<string, unknown>;

const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;

/** RFQ đang nằm trong hàng chờ, chưa vào xét duyệt. */
export function boardInQueue(rfq: Pick<Rfq, "specs">): boolean {
  const specs = (rfq.specs ?? {}) as Specs;
  return isText(specs.board_queued_at) && !isText(specs.board_review_started_at);
}

/**
 * Mốc bắt đầu tính thời gian xét duyệt. RFQ thường: lúc người mua gửi (như cũ).
 * RFQ từ hàng chờ: lúc vào xét duyệt; null nghĩa là chưa tính.
 */
export function boardReviewClockStart(rfq: Pick<Rfq, "specs" | "created_at">): string | null {
  const specs = (rfq.specs ?? {}) as Specs;
  if (!isText(specs.board_queued_at)) return rfq.created_at;
  return isText(specs.board_review_started_at) ? specs.board_review_started_at : null;
}

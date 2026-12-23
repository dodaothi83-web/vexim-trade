import type { Rfq } from "@/lib/types";

/**
 * Lý do Vexim không đăng một RFQ chung. Nhân viên chọn trong CRM; người mua đọc câu này trong email và
 * trong tài khoản, nên chỉ dùng câu soạn sẵn, không dùng ghi chú tự do của nhân viên.
 */
export const BOARD_REJECT_REASONS = {
  missing_info: { vi: "Yêu cầu chưa đủ thông tin sản phẩm hoặc số lượng.", en: "The request does not have enough product or quantity details." },
  out_of_scope: { vi: "Sản phẩm không thuộc ngành hàng trên Vexim Trade.", en: "The product is outside the categories on Vexim Trade." },
  not_buying: { vi: "Nội dung không phải yêu cầu mua hàng.", en: "The content is not a buying request." },
  duplicate: { vi: "Yêu cầu trùng với một yêu cầu bạn đã gửi.", en: "The request duplicates one you have already sent." },
} as const;

export type BoardRejectReason = keyof typeof BOARD_REJECT_REASONS;

export function isBoardRejectReason(value: unknown): value is BoardRejectReason {
  return typeof value === "string" && Object.hasOwn(BOARD_REJECT_REASONS, value);
}

/** null với RFQ không đăng trước khi có mục chọn lý do. */
export function boardRejectReason(rfq: Pick<Rfq, "specs">): { vi: string; en: string } | null {
  const key = ((rfq.specs ?? {}) as Record<string, unknown>).board_reject_reason;
  return isBoardRejectReason(key) ? BOARD_REJECT_REASONS[key] : null;
}

import type { RfqStatus } from "@/lib/types";

/** RFQ đã đóng: không nhận chỗ, không đăng bài mới. */
export const CLOSED_RFQ_STATUSES: RfqStatus[] = ["won", "lost", "spam"];

export function isSupplierQuestionRfq(rfq: { source_page?: string | null; specs?: unknown }) {
  return rfq.source_page === "/rfq?intent=question"
    || (rfq.specs as Record<string, unknown> | null)?.inquiry_kind === "supplier_question";
}

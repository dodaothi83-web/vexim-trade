/**
 * "Khách mới" (stage `lead`) nghĩa là người mua vừa gửi yêu cầu mà chưa ai phản hồi họ. Từ khi
 * nhà cung cấp làm việc thẳng với người mua, Vexim không còn là bên duy nhất phản hồi: RFQ đã tới
 * nhà cung cấp, hoặc nhà cung cấp đã nhắn người mua, đều là đã liên hệ. Hàm thuần, không đọc DB.
 */

/** Trạng thái RFQ trực tiếp cho thấy yêu cầu đã tới nhà cung cấp (xem DIRECT_RFQ_STATUS). */
const DIRECT_REACHED = new Set(["in_progress", "matching", "quoted", "sampling", "won"]);

export function rfqReachedSupplier(
  rfq: { status: string },
  post: { status: string } | null | undefined,
  matches: Array<{ status: string; sent_to_supplier_at?: string | null }>,
): boolean {
  if (rfq.status === "spam") return false;
  // Đã gửi tới ít nhất một nhà cung cấp (gợi ý "proposed" chưa gửi thì chưa tính),
  // hoặc bài đã lên bảng RFQ cho nhà cung cấp nhận chỗ.
  if (matches.some((m) => m.sent_to_supplier_at || m.status !== "proposed")) return true;
  if (post && post.status !== "draft" && post.status !== "rejected") return true;
  return DIRECT_REACHED.has(rfq.status);
}

/** Hồ sơ thử của Vexim: không phải người mua thật, không đếm vào số "Người mua" trên menu. */
export function isDemoBuyer(buyer: { source?: string | null }): boolean {
  return (buyer.source ?? "").trim().toLowerCase() === "demo";
}

export function isNewBuyerLead(buyer: { stage?: string | null; source?: string | null }): boolean {
  return (buyer.stage ?? "lead") === "lead" && !isDemoBuyer(buyer);
}

export type ContactedReason = "rfq_reached_supplier" | "supplier_message" | "staff_marked";

export const CONTACTED_REASON_TEXT: Record<ContactedReason, string> = {
  rfq_reached_supplier: "RFQ đã tới nhà cung cấp",
  supplier_message: "Nhà cung cấp đã nhắn người mua",
  staff_marked: "Nhân viên đánh dấu đã liên hệ",
};

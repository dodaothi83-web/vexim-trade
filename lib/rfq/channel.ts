import type { Rfq } from "@/lib/types";

/**
 * Vexim là sàn B2B: RFQ gửi từ trang sản phẩm / trang nhà cung cấp đi thẳng tới đúng nhà cung cấp
 * đó ("direct"); câu hỏi RFQ cũ chỉ giữ lịch sử ("question", câu hỏi mới dùng chat).
 * Yêu cầu không chọn nhà cung cấp là RFQ chung ("sourcing"): Vexim chỉ duyệt đăng lên bảng,
 * nhà cung cấp mở RFQ rồi liên hệ, chat thẳng với người mua.
 * Người mua nhờ Vexim tìm nguồn ("managed", dấu specs.rfq_route do server ghi): chỉ Vexim xử lý, không bao giờ
 * lên bảng hay tới nhà cung cấp. Xét trước "direct" để dữ liệu lệch cũng không lọt ra ngoài.
 */
export type RfqChannel = "direct" | "question" | "sourcing" | "managed";
export const MANAGED_RFQ_ROUTE = "vexim";

type ChannelFields = Pick<Rfq, "source_page" | "specs" | "preferred_supplier_ids" | "source_product_id">;

export function rfqChannel(rfq: ChannelFields): RfqChannel {
  const specs = (rfq.specs ?? {}) as Record<string, unknown>;
  if (rfq.source_page === "/rfq?intent=question" || specs.inquiry_kind === "supplier_question") return "question";
  if (specs.rfq_route === MANAGED_RFQ_ROUTE) return "managed";
  if (rfq.source_product_id || (rfq.preferred_supplier_ids ?? []).length > 0) return "direct";
  return "sourcing";
}

import type { Rfq } from "@/lib/types";
import { rfqChannel } from "./channel";

/**
 * Tệp người mua đính kèm RFQ từ form công khai (spec sheet, ảnh mẫu).
 *
 * Chỉ RFQ tìm nguồn do Vexim điều phối nhận tệp: Vexim xem tệp trước khi chuyển cho nhà
 * cung cấp, vì tệp có thể lộ liên hệ của người mua (giấy tiêu đề, chữ ký email). RFQ gửi
 * thẳng nhà cung cấp không qua Vexim nên không có ô đính kèm.
 * Giới hạn giống "Sourcing request": tối đa 3 tệp PDF/JPG/PNG/WEBP, mỗi tệp 2 MB.
 */
export const RFQ_MAX_FILES = 3;
export const RFQ_MAX_FILE_BYTES = 2 * 1024 * 1024;
export const RFQ_MAX_BODY_BYTES = 7 * 1024 * 1024;
/** Chỉ đính kèm ngay sau khi gửi (form tải tệp lên tiếp theo), không mở cửa sổ sửa RFQ cũ. */
export const RFQ_UPLOAD_WINDOW_MS = 60 * 60 * 1000;

export function rfqFileKey(rfqId: string, fileId: string) {
  return `${rfqId}/${fileId}`;
}

export function rfqAcceptsBuyerFiles(rfq: Pick<Rfq, "source_page" | "specs" | "source_product_id" | "preferred_supplier_ids" | "created_at" | "status">, now = Date.now()) {
  if (rfqChannel(rfq) !== "sourcing" || rfq.status === "spam") return false;
  const created = Date.parse(rfq.created_at);
  // Cho lệch giờ 5 phút giữa máy chủ ứng dụng và CSDL (created_at do CSDL đặt).
  return Number.isFinite(created) && now - created >= -5 * 60_000 && now - created <= RFQ_UPLOAD_WINDOW_MS;
}

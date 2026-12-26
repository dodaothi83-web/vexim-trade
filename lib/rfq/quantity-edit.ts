import type { Rfq, RfqBoardPost, RfqMatch } from "@/lib/types";
import { boardQuantityLabel } from "@/lib/rfq/board";
import { STAFF_RFQ_UNITS, quantityConflict } from "@/lib/rfq/staff-intake";

/**
 * Sửa số lượng RFQ do nhân viên Vexim nhập nhầm (26/12/2026). RFQ người mua tự gửi không sửa thay họ.
 * Khoá khi đã có nhà cung cấp nhận chỗ: họ đang báo giá theo số lượng cũ.
 */
export type QuantityLock = "buyer_entered" | "closed" | "claimed";

export function rfqQuantityLock(rfq: Pick<Rfq, "status" | "specs">, matches: Pick<RfqMatch, "id">[]): QuantityLock | null {
  if (!((rfq.specs ?? {}) as Record<string, unknown>).staff_intake) return "buyer_entered";
  if (["won", "lost", "spam"].includes(rfq.status)) return "closed";
  return matches.length ? "claimed" : null;
}

export type QuantityError = "invalid" | "conflict";

export function parseRfqQuantity(rfq: Pick<Rfq, "product_text">, quantity: string, unit: string): { quantity: number; unit: string } | { error: QuantityError } {
  const value = Number(quantity);
  if (!quantity.trim() || !(value > 0) || !Number.isFinite(value) || !(STAFF_RFQ_UNITS as readonly string[]).includes(unit)) return { error: "invalid" };
  if (quantityConflict(rfq.product_text, value, unit)) return { error: "conflict" };
  return { quantity: value, unit };
}

/** Khoảng số lượng mới cho bài đăng; null khi không có bài hoặc nhân viên đã tự viết khoảng khác. */
export function nextBoardQuantityLabel(rfq: Pick<Rfq, "quantity" | "unit">, post: Pick<RfqBoardPost, "quantity_label"> | null, next: { quantity: number; unit: string }): string | null {
  if (!post) return null;
  const before = boardQuantityLabel(Number(rfq.quantity), rfq.unit);
  if (post.quantity_label && post.quantity_label !== before) return null;
  return boardQuantityLabel(next.quantity, next.unit);
}

/** Số lượng trên hồ sơ người mua có đang là số của RFQ này không ("500 MT", "500.00 MT"). */
export function isSameQuantityText(text: string | null | undefined, rfq: Pick<Rfq, "quantity" | "unit">): boolean {
  const match = /^([\d.]+)\s+(\S+)$/.exec((text ?? "").trim());
  // rfqs.quantity chỉ giữ 2 số lẻ còn hồ sơ giữ nguyên số đã nhập (15.876 và 15.88).
  return !!match && match[2] === rfq.unit && Math.abs(Number(match[1]) - Number(rfq.quantity)) < 0.0051;
}

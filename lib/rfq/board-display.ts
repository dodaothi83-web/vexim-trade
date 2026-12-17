import type { Rfq } from "@/lib/types";

/**
 * Cách hiện người mua trên bảng yêu cầu mua hàng. Từ 17/12/2026 chỉ còn một chế độ "ẩn danh":
 * tên công ty, tên người, email, điện thoại hiện dạng che *** (maskedBuyerContact trong lib/rfq/board.ts).
 * Giá trị "named" cũ trong rfq.specs.board_display không còn tác dụng; giữ kiểu để đọc dữ liệu cũ.
 * Lựa chọn lưu trong rfq.specs: board_display, board_display_at, board_display_source,
 * buyer_company_checked {by, at}, buyer_volume_note.
 */
export type BoardDisplay = "anonymous" | "named";
export type BoardDisplaySource = "buyer_form" | "buyer_account" | "staff_entry";

export const BUYER_VOLUME_NOTE_MAX = 80;

type Specs = Record<string, unknown>;
const specsOf = (rfq: Pick<Rfq, "specs">): Specs => (rfq.specs ?? {}) as Specs;
const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function parseBoardDisplay(value: unknown): BoardDisplay {
  return value === "named" ? "named" : "anonymous";
}

export function boardDisplayChoice(rfq: Pick<Rfq, "specs">): BoardDisplay {
  return parseBoardDisplay(specsOf(rfq).board_display);
}

export function boardDisplaySpec(choice: BoardDisplay, source: BoardDisplaySource, at = new Date().toISOString()) {
  return { board_display: choice, board_display_at: at, board_display_source: source };
}

/** Ghi chú khối lượng người mua tự nhập ("200–500 MT/năm"); bỏ email, website, số điện thoại. */
export function cleanVolumeNote(value: unknown): string | null {
  const text = str(value).replace(/\s+/g, " ").slice(0, BUYER_VOLUME_NOTE_MAX);
  if (!text) return null;
  if (/@|https?:\/\/|www\.|\.(?:com|net|org|vn|io)\b/i.test(text) || /\d[\d\s().-]{7,}\d/.test(text)) return null;
  return text;
}

export function buyerVolumeNote(rfq: Pick<Rfq, "specs">): string | null {
  return cleanVolumeNote(specsOf(rfq).buyer_volume_note);
}

export function buyerCompanyCheck(rfq: Pick<Rfq, "specs">): { by: string | null; at: string } | null {
  const value = specsOf(rfq).buyer_company_checked as Record<string, unknown> | undefined;
  if (!value || typeof value !== "object" || !str(value.at)) return null;
  return { by: str(value.by) || null, at: str(value.at) };
}

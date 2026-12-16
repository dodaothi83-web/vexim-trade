import type { Rfq } from "@/lib/types";

/**
 * Cách hiện người mua trên bảng yêu cầu mua hàng (16/12/2026). Người mua chọn:
 * - "anonymous" (mặc định): chỉ loại hình và quốc gia, như trước.
 * - "named": tên công ty, quốc gia, website và loại hình. Chỉ hiện cho nhà cung cấp đã đăng nhập
 *   (cổng NCC), và chỉ sau khi Vexim đánh dấu "Đã kiểm tra công ty". Trang công khai, trang chủ và email
 *   luôn ẩn danh. Email và điện thoại không bao giờ hiện.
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

function websiteHost(value: string): string | null {
  const host = value.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#:\s]/)[0].replace(/^www\./, "");
  return /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(host) ? host : null;
}

export type NamedBuyerProfile = { company: string; country: string | null; website: string | null; businessType: string | null };

/**
 * Thông tin người mua được hiện khi đăng công khai tên. Trả null (hiện ẩn danh) nếu người mua không chọn,
 * Vexim chưa kiểm tra công ty hoặc thiếu tên công ty. Không bao giờ có email, điện thoại hay người liên hệ.
 */
export function namedBuyerProfile(rfq: Pick<Rfq, "specs" | "destination_country">): NamedBuyerProfile | null {
  if (boardDisplayChoice(rfq) !== "named" || !buyerCompanyCheck(rfq)) return null;
  const contact = (specsOf(rfq).buyer_contact ?? {}) as Specs;
  const company = str(contact.company).slice(0, 120);
  if (!company) return null;
  return {
    company,
    // Nước của công ty người mua (không phải nơi giao hàng); thiếu thì không ghi nước.
    country: str(contact.country).slice(0, 80) || null,
    website: websiteHost(str(contact.website)),
    businessType: str(contact.business_type).slice(0, 60) || null,
  };
}

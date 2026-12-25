/**
 * Tin báo giá trong chat kết thúc bằng một dòng có địa chỉ trang báo giá (xem `chatQuoteBody`).
 * Khung chat tách dòng đó ra để hiện thành nút, kể cả với tin cũ và tin đã dịch tự động.
 * Chỉ trả đường dẫn trong Vexim (bỏ tên miền), nên tin gõ tay không dẫn được sang trang khác.
 */
const OFFER_LINE_RE = /\n*[^\n]*https?:\/\/[^\s/]+(\/buyer\/account\/requests\/[\w%-]+\/offers\/[\w%-]+)[^\S\n]*$/;

export function splitQuoteLink(body: string): { text: string; href: string | null } {
  const m = OFFER_LINE_RE.exec(body);
  return m ? { text: body.slice(0, m.index).trimEnd(), href: m[1] } : { text: body, href: null };
}

/** Dòng xem trước trong danh sách chat đã bị cắt ngắn: bỏ đoạn địa chỉ dở ở cuối tin báo giá. */
export function hideQuoteLink(preview: string): string {
  return preview.replace(/\s*View the full quote:.*$/s, "");
}

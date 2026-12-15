/**
 * Chuyển nội dung người mua đã gõ trong hộp "Yêu cầu tìm nguồn" sang form RFQ chi tiết.
 * Chỉ nằm trong sessionStorage của tab, hết hạn sau 30 phút, đọc xong là xoá.
 */
export const RFQ_HANDOFF_KEY = "vexim:rfq-handoff";
export const RFQ_HANDOFF_TTL_MS = 30 * 60 * 1000;

export function readRfqHandoff(raw: string | null, now = Date.now()): string | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { text?: unknown; savedAt?: unknown };
    if (typeof value.text !== "string" || typeof value.savedAt !== "number" || now - value.savedAt > RFQ_HANDOFF_TTL_MS) return null;
    return value.text.trim().slice(0, 6000) || null;
  } catch {
    return null;
  }
}

/**
 * Mức hiển thị số chỗ báo giá còn lại: còn nhiều (navy), sắp hết 1 đến 2 chỗ (đỏ, chủ dự án duyệt
 * 16/12/2026), đã đủ (xám). Màu chỉ theo số chỗ, không theo gói hay xác thực. Chữ luôn đổi theo
 * mức để không chỉ dựa vào màu.
 */
export type SlotLevel = "open" | "few" | "full";
export const SLOT_FEW_MAX = 2;

export function slotLevel(left: number): SlotLevel {
  if (left <= 0) return "full";
  return left <= SLOT_FEW_MAX ? "few" : "open";
}

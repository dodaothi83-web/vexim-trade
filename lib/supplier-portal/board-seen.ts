/** Mốc "đã xem bảng Yêu cầu mua hàng" trên thiết bị này; chỉ dùng cho số đếm trên menu. */
export const BOARD_SEEN_KEY = "vexim:board-seen-at";
export const BOARD_SEEN_EVENT = "vexim:board-seen";

export function readBoardSeen(): number {
  try { return Number(window.localStorage.getItem(BOARD_SEEN_KEY)) || 0; } catch { return 0; }
}
export function markBoardSeen(now = Date.now()) {
  try { window.localStorage.setItem(BOARD_SEEN_KEY, String(now)); } catch { /* bỏ qua */ }
  window.dispatchEvent(new CustomEvent(BOARD_SEEN_EVENT));
}
export function countUnseen(published: string[], seenAt: number): number {
  return published.filter((value) => Date.parse(value) > seenAt).length;
}

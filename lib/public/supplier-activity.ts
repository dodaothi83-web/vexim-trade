/**
 * Nhãn "truy cập lần cuối" của nhà cung cấp trên trang công khai (chủ dự án duyệt 28/11/2026,
 * đổi sang ghi số ngày 29/11/2026 vì "Active this week" dễ đọc thành "tuần trước").
 * "Online now" khi đang mở cổng, "Active today" trong 24 giờ, rồi "Active 1 day ago" đến
 * "Active 29 days ago". Từ 30 ngày thì ẩn hẳn (không ghi "3 tháng trước" cho bất lợi nhà cung cấp);
 * CRM vẫn thấy đủ. Không bao giờ hiện giờ chính xác. Đây là thông tin, không phải xác minh.
 */
export type SupplierActivity = "online" | "today" | number;

/**
 * Tạm ẩn với người mua (chủ dự án chốt 02/12/2026): sàn còn ít nhà cung cấp vào thường xuyên,
 * "Active 3 days ago" làm họ mất điểm. Tắt ở mọi chỗ người mua thấy: hồ sơ công khai, trang sản phẩm,
 * khung chat (online / lần cuối hoạt động của nhà cung cấp). CRM vẫn thấy đủ "Truy cập gần nhất".
 * Bật lại: đổi thành true, mọi chỗ tự hiện lại.
 */
export const SHOW_SUPPLIER_ACTIVITY_TO_BUYERS = false;

const DAY = 24 * 60 * 60_000;
/** Bằng PRESENCE_ONLINE_MS của chat (lib/chat/presence.ts): còn thấy trong 2 phút là online. */
const ONLINE_MS = 2 * 60_000;
/** Từ chừng này ngày không vào thì ẩn nhãn. */
export const ACTIVITY_HIDE_DAYS = 30;
export const ACTIVE_TODAY_LABEL = "Active today";

export function supplierActivity(lastSeenAt: string | null | undefined, nowMs = Date.now()): SupplierActivity | null {
  const seen = lastSeenAt ? Date.parse(lastSeenAt) : NaN;
  if (!Number.isFinite(seen)) return null;
  const age = Math.max(0, nowMs - seen);
  if (age < ONLINE_MS) return "online";
  if (age < DAY) return "today";
  const days = Math.floor(age / DAY);
  return days < ACTIVITY_HIDE_DAYS ? days : null;
}

/** Giá trị hợp lệ nhận từ API (trình duyệt kiểm lại trước khi hiện). */
export function isSupplierActivity(value: unknown): value is SupplierActivity {
  return value === "online" || value === "today" ||
    (typeof value === "number" && Number.isInteger(value) && value >= 1 && value < ACTIVITY_HIDE_DAYS);
}

export function supplierActivityLabel(activity: SupplierActivity): string {
  if (activity === "online") return "Online now";
  if (activity === "today") return ACTIVE_TODAY_LABEL;
  return activity === 1 ? "Active 1 day ago" : `Active ${activity} days ago`;
}

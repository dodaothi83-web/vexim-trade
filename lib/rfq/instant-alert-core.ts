/**
 * Thông báo RFQ chung ngay khi Vexim duyệt đăng: phần thuần, không I/O, để script kiểm tra được.
 * Phần gửi và đọc CSDL nằm ở lib/rfq/instant-alert.ts.
 *
 * Quy tắc: tắt mặc định; nhà cung cấp phải có quyền vào bảng, có email, theo dõi đúng ngành của bài,
 * chưa mở RFQ đó, chưa nhận thông báo cho bài đó, và chưa đạt hạn mức trong ngày (giờ Việt Nam).
 */

export interface InstantAlertSettings {
  enabled: boolean;
  maxPerSupplierPerDay: number;
}

/** Mặc định an toàn: nếu không đọc được cấu hình thì coi như tắt. */
export const INSTANT_ALERT_DEFAULTS: InstantAlertSettings = { enabled: false, maxPerSupplierPerDay: 3 };
export const INSTANT_ALERT_MAX_PER_DAY_LIMIT = 10;

/** Đọc form của admin. Trả null nếu hạn mức ngoài khoảng cho phép. */
export function parseInstantAlertForm(enabled: string | null, maxPerDay: string | null): InstantAlertSettings | null {
  const max = Number(String(maxPerDay ?? "").trim());
  if (!Number.isInteger(max) || max < 1 || max > INSTANT_ALERT_MAX_PER_DAY_LIMIT) return null;
  return { enabled: enabled === "on" || enabled === "true", maxPerSupplierPerDay: max };
}

/** Đầu ngày theo giờ Việt Nam (UTC+7), dạng ISO UTC. Dùng để đếm hạn mức trong ngày. */
export function vietnamDayStartIso(now: Date): string {
  const offset = 7 * 3_600_000;
  const local = new Date(now.getTime() + offset);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset).toISOString();
}

export interface InstantAlertCandidate {
  hasBoardAccess: boolean;
  hasEmail: boolean;
  /** Ngành đang theo dõi (đã gồm ngành trong hồ sơ, trừ ngành đã tắt). */
  followedCategories: string[];
  /** Nhà cung cấp đã mở (giữ chỗ) RFQ này rồi. */
  alreadyClaimed: boolean;
  /** Đã có bản ghi gửi cho bài này. */
  alreadyAlerted: boolean;
  /** Số thông báo ngay đã gửi trong ngày (giờ Việt Nam). */
  sentToday: number;
}

export type InstantAlertDecision =
  | { send: true }
  | { send: false; reason: "no_access" | "no_email" | "not_following" | "already_claimed" | "already_alerted" | "daily_cap" };

export function instantAlertDecision(c: InstantAlertCandidate, categorySlug: string, maxPerDay: number): InstantAlertDecision {
  if (!c.hasBoardAccess) return { send: false, reason: "no_access" };
  if (!c.hasEmail) return { send: false, reason: "no_email" };
  if (!c.followedCategories.includes(categorySlug)) return { send: false, reason: "not_following" };
  if (c.alreadyClaimed) return { send: false, reason: "already_claimed" };
  if (c.alreadyAlerted) return { send: false, reason: "already_alerted" };
  if (c.sentToday >= maxPerDay) return { send: false, reason: "daily_cap" };
  return { send: true };
}

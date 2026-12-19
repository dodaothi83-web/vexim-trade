/**
 * Thông báo RFQ chung ngay khi Vexim duyệt đăng: phần thuần, không I/O, để script kiểm tra được.
 * Phần gửi và đọc CSDL nằm ở lib/rfq/instant-alert.ts.
 *
 * Hai lớp kiểm soát:
 * - Công tắc chung (CRM /crm/settings/rfq-alerts): bật/tắt toàn hệ thống. Mặc định tắt.
 * - Quyền theo gói (CRM /crm/plans/catalog, trường "Email RFQ chung ngay mỗi ngày"): gói nào được nhận
 *   và tối đa bao nhiêu email mỗi ngày. Basic = 0 (không nhận ngay, chỉ có bản tổng hợp).
 */

export interface InstantAlertSettings {
  enabled: boolean;
}

/** Mặc định an toàn: nếu không đọc được cấu hình thì coi như tắt. */
export const INSTANT_ALERT_DEFAULTS: InstantAlertSettings = { enabled: false };

/** Đọc form của admin: chỉ còn công tắc bật/tắt. Hạn mức nằm trong bảng gói. */
export function parseInstantAlertForm(enabled: string | null): InstantAlertSettings {
  return { enabled: enabled === "on" || enabled === "true" };
}

/** Đầu ngày theo giờ Việt Nam (UTC+7), dạng ISO UTC. Dùng để đếm hạn mức trong ngày. */
export function vietnamDayStartIso(now: Date): string {
  const offset = 7 * 3_600_000;
  const local = new Date(now.getTime() + offset);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset).toISOString();
}

export interface InstantAlertCandidate {
  /** Số email ngay mỗi ngày theo gói đang hiệu lực (0 = gói không nhận). */
  maxPerDay: number;
  hasBoardAccess: boolean;
  hasEmail: boolean;
  /** Ngành đang theo dõi (đã gồm ngành trong hồ sơ, trừ ngành đã tắt trong cổng). */
  followedCategories: string[];
  /** Nhà cung cấp đã mở (giữ chỗ) RFQ này rồi. */
  alreadyClaimed: boolean;
  /** Đã có bản ghi gửi cho bài này. */
  alreadyAlerted: boolean;
  /** Số thông báo ngay đã gửi trong ngày (giờ Việt Nam). */
  sentToday: number;
  /** Nhà cung cấp tự tắt email ngay trong cổng. */
  optedOut: boolean;
}

export type InstantAlertDecision =
  | { send: true }
  | { send: false; reason: "plan_off" | "supplier_off" | "no_access" | "no_email" | "not_following" | "already_claimed" | "already_alerted" | "daily_cap" };

export function instantAlertDecision(c: InstantAlertCandidate, categorySlug: string): InstantAlertDecision {
  if (c.maxPerDay <= 0) return { send: false, reason: "plan_off" };
  if (c.optedOut) return { send: false, reason: "supplier_off" };
  if (!c.hasBoardAccess) return { send: false, reason: "no_access" };
  if (!c.hasEmail) return { send: false, reason: "no_email" };
  if (!c.followedCategories.includes(categorySlug)) return { send: false, reason: "not_following" };
  if (c.alreadyClaimed) return { send: false, reason: "already_claimed" };
  if (c.alreadyAlerted) return { send: false, reason: "already_alerted" };
  if (c.sentToday >= c.maxPerDay) return { send: false, reason: "daily_cap" };
  return { send: true };
}

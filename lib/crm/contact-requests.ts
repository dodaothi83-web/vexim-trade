import { l2ScopeMatchesSupplier } from "../l2-scope.ts";
import type { Supplier, SupplierSubmission, SupplierVerificationRequest, Verification } from "../types.ts";

/**
 * Yêu cầu "Nhờ Vexim liên hệ" (nhà cung cấp tick lúc gửi hồ sơ) còn cần nhân viên gọi hay không.
 *
 * Một yêu cầu rời danh sách việc khi:
 * - nhân viên đã bấm "Đã liên hệ" (status = contacted), hoặc
 * - xác thực đó đã được duyệt, hoặc
 * - nhà cung cấp đã tự gửi chứng từ hay tự đặt lịch, hoặc Vexim đã mở đợt kiểm:
 *   việc lúc đó nằm ở nhóm Chứng từ xuất khẩu / Xác thực nhà máy, không cần gọi nữa.
 * Hồ sơ bị trả về không tính là đang xử lý, nên yêu cầu hiện lại nếu chưa ai liên hệ.
 */
const OPEN_VERIFICATION = new Set<Verification["status"]>(["scheduled", "in_progress", "submitted"]);

export function contactRequestNeedsCall(
  r: SupplierVerificationRequest,
  ctx: {
    verifications: Pick<Verification, "supplier_id" | "target_level" | "status" | "l2_scope">[];
    submissions: Pick<SupplierSubmission, "supplier_id" | "target_level" | "status">[];
    supplierType?: Supplier["supplier_type"];
  },
): boolean {
  if (r.status !== "requested") return false;
  const same = <T extends { supplier_id: string; target_level: number }>(x: T) => x.supplier_id === r.supplier_id && x.target_level === r.target_level;
  if (ctx.verifications.some((v) => same(v) && v.status === "approved" && l2ScopeMatchesSupplier(v, ctx.supplierType))) return false;
  if (ctx.verifications.some((v) => same(v) && OPEN_VERIFICATION.has(v.status))) return false;
  if (ctx.submissions.some((s) => same(s) && s.status === "pending_review")) return false;
  return true;
}

/** Ghi chú cuộc gọi: một dòng, tối đa 500 ký tự. */
export const CONTACT_NOTE_MAX = 500;
export function cleanContactNote(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const note = raw.replace(/\s+/g, " ").trim().slice(0, CONTACT_NOTE_MAX);
  return note || null;
}

/** Hạn liên hệ: 3 ngày làm việc (thứ Hai đến thứ Sáu, giờ Việt Nam), sắp quá hạn từ ngày làm việc thứ 2. */
export const CONTACT_DUE_WORKDAYS = 3;
export const CONTACT_SOON_WORKDAYS = 2;
const VN_OFFSET_MS = 7 * 3_600_000;

/** Số ngày làm việc trọn vẹn đã qua kể từ `iso` (không tính ngày gửi và hôm nay). */
export function workdaysSince(iso: string, now = Date.now()): number | null {
  const start = Date.parse(iso);
  if (!Number.isFinite(start) || start > now) return null;
  const dayIndex = (ms: number) => Math.floor((ms + VN_OFFSET_MS) / 86_400_000);
  let count = 0;
  for (let d = dayIndex(start) + 1; d < dayIndex(now); d++) {
    const weekday = new Date(d * 86_400_000).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count++;
  }
  return count;
}

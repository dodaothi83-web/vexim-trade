import type { Rfq, RfqMatch } from "@/lib/types";

/**
 * Lượt "Mở RFQ" cho RFQ chung (17/12/2026, chủ sàn chốt; thay cho "nhận suất báo giá" 15/12/2026):
 * - Tối đa 8 nhà cung cấp mở một RFQ; ai mở trước được trước. Đủ 8 thì bài ẩn khỏi bảng.
 * - Mở RFQ là thấy liên hệ người mua và chat được ngay. Không còn báo giá nên không còn hạn 48 giờ:
 *   lượt mở giữ mãi, chỉ mất khi Vexim gỡ hoặc RFQ đóng. Lượt cũ còn hạn 48 giờ vẫn được tính như cũ.
 * - Mỗi nhà cung cấp một chỗ trên một RFQ (ràng buộc unique rfq_id + supplier_id); mất chỗ thì
 *   không giữ lại được trên RFQ đó, nhưng vẫn báo giá được RFQ khác của cùng người mua.
 * - Giữ chỗ trừ một lượt báo giá của tháng theo gói (null là không giới hạn). Lượt chỉ được trả lại
 *   khi người mua huỷ RFQ trước hạn; tự để quá hạn hay bị người mua
 *   bấm "Không phù hợp" thì không trả.
 * Gói dịch vụ và xác thực không giúp giành chỗ.
 *
 * File này chỉ có quy tắc thuần (không đọc dữ liệu) để kiểm thử bằng script node. Lớp chặn cuối
 * cho tranh chấp là hàm SQL claim_rfq_quote_slot (khoá dòng RFQ và nhà cung cấp).
 */
export const RFQ_QUOTE_SLOTS = 8;
export const RFQ_SLOT_HOLD_MS = 48 * 60 * 60_000;
/** Email nhắc nhà cung cấp khi chỗ còn chừng này thời gian mà chưa gửi báo giá. */
export const RFQ_SLOT_REMIND_BEFORE_MS = 12 * 60 * 60_000;
/** Lượt báo giá tính theo tháng dương lịch giờ Việt Nam. */
export const RFQ_SLOT_TIMEZONE_OFFSET_MS = 7 * 60 * 60_000;

export type RfqSlotReleaseReason = "expired" | "rejected" | "rfq_closed";
export type RfqSlotClaimError = "not_open" | "closed" | "already" | "full" | "quota";

type SlotMatch = Pick<RfqMatch, "supplier_id" | "status" | "response_due_at"> &
  Partial<Pick<RfqMatch, "slot_claimed_at" | "slot_released_at">>;

const CLOSED_RFQ: Rfq["status"][] = ["won", "lost", "spam"];

/**
 * Một lượt đang chiếm chỗ: đã mở và chưa bị trả. Lượt không có hạn (mở từ 17/12/2026) giữ mãi;
 * lượt cũ có hạn 48 giờ mà chưa báo giá thì hết khi quá hạn.
 */
export function holdsSlot(match: SlotMatch, now: Date): boolean {
  if (match.slot_released_at) return false;
  if (match.status === "quoted" || match.status === "presented_to_buyer" || match.status === "selected") return true;
  if (match.status !== "sent_to_supplier" || !match.slot_claimed_at) return false;
  if (!match.response_due_at) return true;
  const due = Date.parse(match.response_due_at);
  return Number.isFinite(due) && due > now.getTime();
}

export function slotsTaken(matches: SlotMatch[], now: Date): number {
  return matches.filter((match) => holdsSlot(match, now)).length;
}

export function slotsLeft(matches: SlotMatch[], now: Date): number {
  return Math.max(0, RFQ_QUOTE_SLOTS - slotsTaken(matches, now));
}

/** Mốc đầu tháng (giờ Việt Nam) chứa `now`, dạng ISO UTC, để đếm lượt đã dùng. */
export function slotMonthStart(now: Date): string {
  const local = new Date(now.getTime() + RFQ_SLOT_TIMEZONE_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - RFQ_SLOT_TIMEZONE_OFFSET_MS).toISOString();
}

/** Số lượt đã dùng trong tháng: mọi lần giữ chỗ từ đầu tháng, trừ lần được trả lại. */
export function slotClaimsThisMonth(
  matches: Pick<RfqMatch, "supplier_id" | "slot_claimed_at" | "slot_refunded_at">[],
  supplierId: string,
  now: Date,
): number {
  const since = Date.parse(slotMonthStart(now));
  return matches.filter((match) => match.supplier_id === supplierId && !match.slot_refunded_at &&
    Number.isFinite(Date.parse(match.slot_claimed_at ?? "")) && Date.parse(match.slot_claimed_at!) >= since).length;
}

/**
 * Có được giữ chỗ không. `accepting` do nơi gọi tính (RFQ chung theo chính sách mở, bài trên bảng
 * đang đăng và chưa hết hạn). Thứ tự lỗi: RFQ không nhận, đã có chỗ, hết chỗ, hết lượt.
 */
export function slotClaimDecision(input: {
  rfq: Pick<Rfq, "status">;
  accepting: boolean;
  matches: SlotMatch[];
  supplierId: string;
  now: Date;
  usedThisMonth: number;
  monthlyLimit: number | null;
}): { ok: true } | { ok: false; error: RfqSlotClaimError } {
  if (!input.accepting) return { ok: false, error: "not_open" };
  if (CLOSED_RFQ.includes(input.rfq.status)) return { ok: false, error: "closed" };
  if (input.matches.some((match) => match.supplier_id === input.supplierId)) return { ok: false, error: "already" };
  if (slotsTaken(input.matches, input.now) >= RFQ_QUOTE_SLOTS) return { ok: false, error: "full" };
  if (input.monthlyLimit !== null && input.usedThisMonth >= input.monthlyLimit) return { ok: false, error: "quota" };
  return { ok: true };
}

/** Hạn gửi báo giá cho một lần giữ chỗ. */
export function slotDueAt(claimedAt: Date): string {
  return new Date(claimedAt.getTime() + RFQ_SLOT_HOLD_MS).toISOString();
}

/** Lượt giữ chỗ đã quá hạn mà chưa báo giá: hệ thống quét và trả chỗ. */
export function slotExpired(match: SlotMatch, now: Date): boolean {
  if (match.status !== "sent_to_supplier" || !match.slot_claimed_at || match.slot_released_at) return false;
  const due = Date.parse(match.response_due_at ?? "");
  return Number.isFinite(due) && due <= now.getTime();
}

/** Còn trong khoảng nhắc (≤ 12 giờ trước hạn) mà chưa báo giá. */
export function slotReminderDue(match: SlotMatch, now: Date): boolean {
  if (!holdsSlot(match, now) || match.status !== "sent_to_supplier") return false;
  const due = Date.parse(match.response_due_at ?? "");
  return due - now.getTime() <= RFQ_SLOT_REMIND_BEFORE_MS;
}

/**
 * Trả chỗ. Trạng thái lượt mời sau khi trả, và lượt có được hoàn không:
 * - expired: quá 48 giờ chưa báo giá → no_response, không hoàn.
 * - rejected: người mua bấm Không phù hợp → not_selected, không hoàn.
 * - rfq_closed: người mua huỷ RFQ → không đổi trạng thái; hoàn lượt nếu chưa báo giá và chưa quá hạn.
 */
export function slotReleasePatch(match: SlotMatch, reason: RfqSlotReleaseReason, now: Date): Partial<RfqMatch> {
  const at = now.toISOString();
  const base: Partial<RfqMatch> = { slot_released_at: at, slot_release_reason: reason };
  if (reason === "expired") return { ...base, status: "no_response" };
  if (reason === "rejected") return { ...base, status: "not_selected" };
  const refundable = match.status === "sent_to_supplier" && !!match.slot_claimed_at && !slotExpired(match, now);
  return { ...base, ...(refundable ? { slot_refunded_at: at } : {}) };
}

import type { Rfq, RfqMatch } from "@/lib/types";

/**
 * Chỗ báo giá cho RFQ chung (chủ sàn chốt 15/12/2026, kế hoạch "RFQ chung" giai đoạn 1):
 * - Tối đa 8 nhà cung cấp giữ chỗ hoặc đã báo giá trên một RFQ; ai giữ trước được trước.
 * - Giữ chỗ là được mời báo giá ngay; phải gửi báo giá trong 48 giờ, quá hạn thì mất chỗ.
 * - Mỗi nhà cung cấp một chỗ trên một RFQ (ràng buộc unique rfq_id + supplier_id); mất chỗ thì
 *   không giữ lại được trên RFQ đó, nhưng vẫn báo giá được RFQ khác của cùng người mua.
 * - Giữ chỗ trừ một lượt báo giá của tháng theo gói (null là không giới hạn). Lượt chỉ được trả lại
 *   khi người mua huỷ RFQ trước hạn hoặc Vexim gỡ nhà cung cấp; tự để quá hạn hay bị người mua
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

export type RfqSlotReleaseReason = "expired" | "rejected" | "removed" | "rfq_closed";
export type RfqSlotClaimError = "not_open" | "closed" | "already" | "full" | "quota";

type SlotMatch = Pick<RfqMatch, "supplier_id" | "status" | "response_due_at"> &
  Partial<Pick<RfqMatch, "slot_claimed_at" | "slot_released_at">>;

const CLOSED_RFQ: Rfq["status"][] = ["won", "lost", "spam"];

/** Một lượt mời đang chiếm chỗ: đã giữ mà chưa hết hạn, hoặc đã báo giá và chưa bị trả chỗ. */
export function holdsSlot(match: SlotMatch, now: Date): boolean {
  if (match.slot_released_at) return false;
  if (match.status === "quoted" || match.status === "presented_to_buyer" || match.status === "selected") return true;
  if (match.status !== "sent_to_supplier" || !match.slot_claimed_at) return false;
  const due = Date.parse(match.response_due_at ?? "");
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
 * - removed: Vexim gỡ (vi phạm) → declined, hoàn lượt (không để lượt treo khi Vexim xử lý).
 * - rfq_closed: người mua huỷ RFQ → không đổi trạng thái; hoàn lượt nếu chưa báo giá và chưa quá hạn.
 */
export function slotReleasePatch(match: SlotMatch, reason: RfqSlotReleaseReason, now: Date): Partial<RfqMatch> {
  const at = now.toISOString();
  const base: Partial<RfqMatch> = { slot_released_at: at, slot_release_reason: reason };
  if (reason === "expired") return { ...base, status: "no_response" };
  if (reason === "rejected") return { ...base, status: "not_selected" };
  if (reason === "removed") return { ...base, status: "declined", slot_refunded_at: match.slot_claimed_at ? at : null };
  const refundable = match.status === "sent_to_supplier" && !!match.slot_claimed_at && !slotExpired(match, now);
  return { ...base, ...(refundable ? { slot_refunded_at: at } : {}) };
}

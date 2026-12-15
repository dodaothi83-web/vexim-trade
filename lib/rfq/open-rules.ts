import type { Rfq, RfqMatch } from "@/lib/types";
import { contactSharedWith, isOpenPolicyRfq } from "./buyer-contact.ts";
import { RFQ_QUOTE_SLOTS, holdsSlot } from "./slots.ts";

/**
 * Quy tắc thuần cho phía người mua của RFQ chung theo chính sách mở (không đọc dữ liệu, kiểm thử
 * bằng script node). Người mua chỉ thao tác trên báo giá đã công bố, khi RFQ còn mở và chỗ của
 * nhà cung cấp chưa bị trả.
 */
export type OpenBuyerAction = "share" | "select" | "reject" | "message";

const CLOSED_RFQ: Rfq["status"][] = ["won", "lost", "spam"];

export function openBuyerActions(
  rfq: Pick<Rfq, "id" | "status" | "specs">,
  match: Pick<RfqMatch, "rfq_id" | "supplier_id" | "status" | "sent_to_buyer_at"> & Partial<Pick<RfqMatch, "slot_released_at">>,
): OpenBuyerAction[] {
  if (!isOpenPolicyRfq(rfq) || match.rfq_id !== rfq.id || !match.sent_to_buyer_at) return [];
  if (match.status === "selected") return contactSharedWith(rfq.specs, match.supplier_id) ? ["message"] : ["message", "share"];
  if (CLOSED_RFQ.includes(rfq.status) || match.slot_released_at ||
      !["presented_to_buyer", "quoted"].includes(match.status)) return [];
  const actions: OpenBuyerAction[] = ["message", "select", "reject"];
  if (!contactSharedWith(rfq.specs, match.supplier_id)) actions.push("share");
  return actions;
}

/** "5/8 chỗ đã có báo giá": số chỗ đã có báo giá công bố, số chỗ đang chiếm, tổng chỗ. */
export function openRfqSummary(matches: Array<Pick<RfqMatch, "supplier_id" | "status" | "response_due_at" | "sent_to_buyer_at"> &
  Partial<Pick<RfqMatch, "slot_claimed_at" | "slot_released_at">>>, now: Date) {
  const holding = matches.filter((m) => holdsSlot(m, now));
  return { quoted: holding.filter((m) => !!m.sent_to_buyer_at).length, held: holding.length, total: RFQ_QUOTE_SLOTS };
}

/** RFQ chung do nhân viên nhập thay người mua: nhân viên thao tác phía người mua trong CRM. */
export function staffEnteredOpenRfq(rfq: Pick<Rfq, "specs">): boolean {
  const specs = (rfq.specs ?? {}) as Record<string, unknown>;
  return isOpenPolicyRfq(rfq) && specs.buyer_contact_consent_source === "staff_entry";
}

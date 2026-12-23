import type { DataStore } from "@/lib/db/types";
import type { Buyer } from "@/lib/types";
import { rfqChannel } from "@/lib/rfq/channel";
import { CONTACTED_REASON_TEXT, isDemoBuyer, rfqReachedSupplier, type ContactedReason } from "@/lib/crm/buyer-contacted-core";

export { isDemoBuyer, isNewBuyerLead } from "@/lib/crm/buyer-contacted-core";

/**
 * Chuyển một hồ sơ từ "Khách mới" sang "Đã liên hệ" (chỉ khi còn ở `lead`) và ghi lịch sử.
 * Trả về true khi có chuyển. Các giai đoạn sau do nhân viên tự chuyển, không đụng tới.
 */
export async function markBuyerContacted(
  store: DataStore,
  buyer: Pick<Buyer, "id" | "stage">,
  reason: ContactedReason,
  by: string | null = null,
): Promise<boolean> {
  if ((buyer.stage ?? "lead") !== "lead") return false;
  await store.updateBuyer(buyer.id, { stage: "contacted" });
  await store.addActivity({
    buyer_id: buyer.id,
    type: "stage_change",
    from_stage: "lead",
    to_stage: "contacted",
    message: `Chuyển sang Đã liên hệ: ${CONTACTED_REASON_TEXT[reason]}`,
    created_by: by,
  }).catch(() => null);
  return true;
}

/** RFQ của hồ sơ này vừa tới nhà cung cấp. Lỗi không chặn luồng RFQ. */
export async function markRfqBuyerContacted(store: DataStore, buyerId: string | null | undefined): Promise<void> {
  if (!buyerId) return;
  try {
    const buyer = await store.getBuyer(buyerId);
    if (buyer) await markBuyerContacted(store, buyer, "rfq_reached_supplier");
  } catch (error) {
    console.error("[buyer-contacted] rfq", error);
  }
}

/** Nhà cung cấp vừa nhắn người mua: mọi hồ sơ "Khách mới" cùng email chuyển sang Đã liên hệ. */
export async function markEmailBuyersContacted(store: DataStore, email: string): Promise<void> {
  const key = email.trim().toLowerCase();
  if (!key) return;
  try {
    const buyers = await store.listBuyers();
    for (const buyer of buyers) {
      if ((buyer.email ?? "").trim().toLowerCase() === key) await markBuyerContacted(store, buyer, "supplier_message");
    }
  } catch (error) {
    console.error("[buyer-contacted] chat", error);
  }
}

/**
 * Quét định kỳ (cron): hồ sơ "Khách mới" mà RFQ đã tới nhà cung cấp hoặc nhà cung cấp đã nhắn
 * người mua thì chuyển sang Đã liên hệ. Bắt cả dữ liệu cũ và luồng nào chưa gọi hàm ở trên.
 */
export async function promoteContactedLeads(store: DataStore): Promise<{ checked: number; promoted: number }> {
  const leads = (await store.listBuyers()).filter((b) => (b.stage ?? "lead") === "lead" && !isDemoBuyer(b));
  let promoted = 0;
  for (const buyer of leads) {
    try {
      const rfqs = await store.listRfqs({ buyerId: buyer.id });
      let reason: ContactedReason | null = null;
      for (const rfq of rfqs) {
        // Nhờ Vexim tìm: "đang xử lý" là Vexim xử lý, chưa nhà cung cấp nào nhận được yêu cầu.
        if (rfqChannel(rfq) === "managed") continue;
        const [post, matches] = await Promise.all([
          store.getRfqBoardPostByRfq(rfq.id).catch(() => null),
          store.listRfqMatches(rfq.id).catch(() => []),
        ]);
        if (rfqReachedSupplier(rfq, post, matches)) { reason = "rfq_reached_supplier"; break; }
      }
      const email = (buyer.email ?? "").trim().toLowerCase();
      if (!reason && email) {
        const conversations = await store.listChatConversations({ buyerEmail: email, limit: 50 }).catch(() => []);
        for (const c of conversations) {
          if (c.last_sender === "supplier") { reason = "supplier_message"; break; }
          const messages = await store.listChatMessages(c.id, 60).catch(() => []);
          if (messages.some((m) => m.sender === "supplier")) { reason = "supplier_message"; break; }
        }
      }
      if (reason && await markBuyerContacted(store, buyer, reason)) promoted++;
    } catch (error) {
      console.error("[buyer-contacted] sweep", buyer.id, error);
    }
  }
  return { checked: leads.length, promoted };
}

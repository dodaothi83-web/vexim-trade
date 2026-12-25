import "server-only";

import type { DataStore } from "@/lib/db/types";
import type { Rfq } from "@/lib/types";
import { openBuyerRfqConversation, postMessage } from "@/lib/chat/service";
import { scheduleFollowedNotice } from "@/lib/chat/notify";
import { redactBoardText } from "@/lib/rfq/board";
import { rfqBuyerChatEmail, rfqRequestChatBody, rfqShortTitle } from "@/lib/rfq/open-unlock";

/**
 * Mở cuộc chat riêng của một RFQ chung giữa người mua và nhà cung cấp đã mở RFQ (chưa có thì tạo).
 * Cuộc mới nhận tin đầu là nội dung yêu cầu của người mua. Quyền (đã mở RFQ) kiểm ở nơi gọi.
 * Trả null khi không có email người mua để làm khoá cuộc chat.
 */
export async function openRfqBuyerChat(store: DataStore, supplierId: string, rfq: Rfq, title: string): Promise<string | null> {
  const buyerEmail = await rfqBuyerChatEmail(store, rfq);
  if (!buyerEmail) return null;
  const conversation = await openBuyerRfqConversation({ store, buyerEmail, supplierId, rfqId: rfq.id,
    label: [rfq.code, title].filter(Boolean).join(" · ").slice(0, 120) });
  const existing = await store.listChatMessages(conversation.id, 1);
  if (!existing.length) {
    await postMessage({ store, conversation, sender: "buyer", senderEmail: buyerEmail,
      body: rfqRequestChatBody(rfq, title, (text) => redactBoardText(text)) });
    // Người mua mở chat từ báo giá: nhà cung cấp đã bật nhận tin thì được báo ngay.
    scheduleFollowedNotice(store, conversation.id);
  }
  return conversation.id;
}

/**
 * RFQ trực tiếp: mở cuộc chung giữa nhà cung cấp được chọn và người mua để báo giá. Cuộc chưa có tin nào
 * thì tin đầu là chính yêu cầu người mua đã gửi. Quyền (được báo giá RFQ này) kiểm ở nơi gọi.
 */
export async function openDirectRfqChat(store: DataStore, supplierId: string, rfq: Rfq): Promise<string | null> {
  const buyerEmail = await rfqBuyerChatEmail(store, rfq);
  if (!buyerEmail) return null;
  const title = rfqShortTitle(rfq);
  const conversation = await store.findChatConversation(buyerEmail, supplierId) ?? await store.createChatConversation({
    buyer_email: buyerEmail, supplier_id: supplierId, product_id: null, product_name: [rfq.code, title].filter(Boolean).join(" · ").slice(0, 120) });
  if (!(await store.listChatMessages(conversation.id, 1)).length) {
    await postMessage({ store, conversation, sender: "buyer", senderEmail: buyerEmail, body: rfqRequestChatBody(rfq, title, (text) => redactBoardText(text)) });
  }
  return conversation.id;
}

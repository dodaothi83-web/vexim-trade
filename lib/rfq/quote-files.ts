import "server-only";

import type { DataStore } from "@/lib/db/types";
import { attachmentsByMessage, type ChatAttachmentView } from "@/lib/chat/attachments";

/**
 * RFQ chung: tệp nhà cung cấp đã gửi trong cuộc riêng của RFQ này (kèm báo giá hoặc trong Tin nhắn),
 * mới nhất trước. Chỉ cho người mua sở hữu RFQ; link tệp đi qua đường kiểm quyền của chat.
 */
export async function supplierFilesForOpenRfq(store: DataStore, input: { buyerEmail: string; supplierId: string; rfqId: string }): Promise<ChatAttachmentView[]> {
  const conversation = await store.findChatConversation(input.buyerEmail.trim().toLowerCase(), input.supplierId, input.rfqId);
  if (!conversation || conversation.rfq_id !== input.rfqId) return [];
  const messages = (await store.listChatMessages(conversation.id, 200)).filter((m) => m.sender === "supplier");
  if (!messages.length) return [];
  const files = await attachmentsByMessage(store, messages.map((m) => m.id), "buyer");
  return [...messages].sort((a, b) => b.created_at.localeCompare(a.created_at))
    .flatMap((m) => files.get(m.id) ?? []).slice(0, 20);
}

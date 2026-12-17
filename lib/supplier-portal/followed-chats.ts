import type { DataStore } from "@/lib/db/types";
import type { ChatConversation, SupplierRfqInvitation } from "@/lib/types";

/**
 * Cuộc chat RFQ mà nhà cung cấp đã bật "Nhận tin từ người mua này" khi gửi báo giá, để chuông trong
 * cổng báo mỗi tin mới của người mua. Đọc lỗi thì trả rỗng: chuông không được làm hỏng trang.
 */
export async function followedRfqChats(store: DataStore, supplierId: string, invites: SupplierRfqInvitation[]): Promise<ChatConversation[]> {
  const followed = new Set(invites.filter((m) => m.supplier_id === supplierId && !!m.supplier_follows_buyer_at).map((m) => m.rfq_id));
  if (!followed.size) return [];
  const chats = await store.listChatConversations({ supplierId, limit: 500 }).catch(() => [] as ChatConversation[]);
  return chats.filter((c) => c.supplier_id === supplierId && !!c.rfq_id && followed.has(c.rfq_id));
}

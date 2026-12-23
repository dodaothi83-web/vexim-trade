import type { SupportConversation, SupportMessage, SupportSender } from "@/lib/types";
import { CHAT_BURST_LIMIT, CHAT_BURST_WINDOW_MS } from "./core";

/**
 * Quy tắc thuần cho chat người mua ↔ đội Vexim, cùng ngưỡng với chat nhà cung cấp:
 * 20 tin mỗi 10 phút cho mỗi bên. Email báo tin gửi theo đợt qua lib/chat/notify.ts.
 */
export function supportOtherSide(side: SupportSender): SupportSender {
  return side === "buyer" ? "staff" : "buyer";
}

type ReadFields = Pick<SupportConversation, "last_message_at" | "last_sender" | "buyer_last_read_at" | "staff_last_read_at">;

/** Bên `side` còn tin chưa đọc (tin mới nhất do bên kia gửi, sau mốc đã đọc). */
export function supportHasUnread(c: ReadFields, side: SupportSender): boolean {
  if (!c.last_message_at || c.last_sender !== supportOtherSide(side)) return false;
  const read = side === "buyer" ? c.buyer_last_read_at : c.staff_last_read_at;
  return !read || read < c.last_message_at;
}


export function supportRateLimited(messages: Pick<SupportMessage, "sender" | "created_at">[], sender: SupportSender, nowMs = Date.now()): boolean {
  return messages.filter((m) => m.sender === sender && nowMs - Date.parse(m.created_at) < CHAT_BURST_WINDOW_MS).length >= CHAT_BURST_LIMIT;
}

/** Chỉ giữ đường dẫn trong site (không lấy domain, không query dài) làm ngữ cảnh cho nhân viên. */
export function cleanPagePath(raw: unknown): string | null {
  const value = String(raw ?? "").trim();
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  return value.split("#")[0].slice(0, 300) || null;
}

/** Nhân viên chỉ cần thấy tên gọi, không lộ họ đầy đủ cho người mua. */
export function staffDisplayName(name: string | null | undefined): string {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : "";
}

/**
 * Ai thật sự đọc được thư báo chat của người mua khi chưa nhân viên nào nhận cuộc.
 * Hộp thư chung mặc định (hello@veximtrade.com) nằm trên domain gửi, là catch-all của Resend
 * Inbound: thư báo quay về webhook và bị bỏ như thư tự gửi. Nên gửi tới email đăng nhập của nhân
 * viên đang hoạt động có quyền trả lời chat, bỏ mọi địa chỉ thuộc domain gửi; không còn ai thì
 * giữ hộp thư chung như cũ.
 */
export function staffDeskRecipients(
  users: { email: string; is_active: boolean; can_reply: boolean }[],
  desk: string,
  isOwnAddress: (email: string) => boolean,
): string[] {
  const list = [desk, ...users.filter((u) => u.is_active && u.can_reply).map((u) => u.email)]
    .map((e) => (e ?? "").trim().toLowerCase())
    .filter((e) => e && !isOwnAddress(e));
  return list.length ? [...new Set(list)] : [desk];
}

import type { EmailMessage } from "@/lib/types";

/** Không nhắc người mua dày hơn mức này. */
export const CONFIRM_RESEND_MS = 3 * 86_400_000;

/** Lần gần nhất email mời xác nhận gửi được (thư tự động duy nhất tới người mua khi RFQ còn chờ xác nhận). */
export function lastConfirmMail(messages: Pick<EmailMessage, "kind" | "direction" | "status" | "created_at" | "sent_at">[]): string | null {
  return messages.filter((m) => m.kind === "auto" && m.direction === "buyer" && (m.status === "sent" || m.status === "simulated"))
    .map((m) => m.sent_at ?? m.created_at).sort().at(-1) ?? null;
}

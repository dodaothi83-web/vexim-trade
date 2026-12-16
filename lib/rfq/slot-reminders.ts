import "server-only";

import type { DataStore } from "@/lib/db/types";
import { escapeHtml, wrapPlainEmail } from "@/lib/email/templates";
import { SITE_URL } from "@/lib/site";
import type { EmailMessage, Rfq } from "@/lib/types";
import { isOpenPolicyRfq } from "./buyer-contact";
import { sendRfqNoticeOnce } from "./direct-followup";
import { RFQ_SLOT_REMIND_BEFORE_MS, slotReminderDue } from "./slots";

/** Mốc nhắc mỗi lượt giữ suất, ghi trong hộp thư RFQ để không gửi hai lần. */
export const slotReminderStage = (matchId: string) => `slot_due:${matchId}`;

/** Email chỉ báo tin và dẫn link, không nhận báo giá hay trả lời qua email. */
export function buildSlotReminder(rfq: Pick<Rfq, "code">, matchId: string, dueAt: string) {
  const subject = `[${rfq.code}] Còn dưới 12 giờ để gửi báo giá`;
  const link = `${SITE_URL}/supplier/portal/rfqs/${encodeURIComponent(matchId)}`;
  const due = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" })
    .format(new Date(dueAt));
  const body = `<p>Bạn đang giữ một suất báo giá cho yêu cầu mua hàng ${escapeHtml(rfq.code)} trên Vexim Trade.</p>
    <p>Suất hết hạn lúc <b>${escapeHtml(due)}</b> (giờ Việt Nam). Nếu chưa gửi báo giá trước giờ này, suất sẽ mở lại cho nhà cung cấp khác.</p>
    <p><a href="${escapeHtml(link)}">Đăng nhập để gửi báo giá</a></p>
    <p>Email này chỉ để thông báo, không nhận báo giá hay trả lời.</p>`;
  return { subject, html: wrapPlainEmail({ title: escapeHtml(subject), body }),
    text: `${subject}\nHết hạn lúc ${due} (giờ Việt Nam).\n${link}\nEmail này chỉ để thông báo.` };
}

/**
 * Nhắc nhà cung cấp một lần khi suất còn ≤ 12 giờ mà chưa gửi báo giá (chạy trong /api/cron/rfq-sla).
 * Gửi tới tài khoản cổng đang hoạt động của nhà cung cấp, không dùng địa chỉ cũ.
 */
export async function runSlotReminders(store: DataStore, options: { nowMs?: number } = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const now = new Date(nowMs);
  const report = { checked: 0, reminded: 0, skipped: 0, failed: 0 };
  const matches = await store.listHeldRfqSlotsDueBefore(new Date(nowMs + RFQ_SLOT_REMIND_BEFORE_MS).toISOString());
  const histories = new Map<string, EmailMessage[]>();
  for (const match of matches) {
    try {
      if (!slotReminderDue(match, now) || match.supplier_replied_at) { report.skipped++; continue; }
      report.checked++;
      const rfq = await store.getRfq(match.rfq_id);
      if (!rfq || !isOpenPolicyRfq(rfq) || ["won", "lost", "spam"].includes(rfq.status)) { report.skipped++; continue; }
      const account = await store.getUserBySupplierId(match.supplier_id);
      if (!account?.is_active || account.role !== "supplier" || account.supplier_id !== match.supplier_id) { report.skipped++; continue; }
      const history = histories.get(rfq.id) ?? await store.listMessagesForRfq(rfq.id);
      histories.set(rfq.id, history);
      const outcome = await sendRfqNoticeOnce(store, { rfq, match, kind: "rfq_followup", stage: slotReminderStage(match.id),
        direction: "supplier", to: account.email.trim(), mail: buildSlotReminder(rfq, match.id, match.response_due_at!), history });
      if (outcome === "sent") report.reminded++;
      else if (outcome === "failed") report.failed++;
      else report.skipped++;
    } catch (error) {
      report.failed++;
      console.error("[rfq-slots] reminder failed", match.id, error);
    }
  }
  return report;
}

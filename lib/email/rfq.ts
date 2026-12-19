/** RFQ email is a link-only notification. Quotes, instructions and replies live in
 * authenticated portals. Account recovery and non-RFQ email services are unchanged.
 */
import { COMPANY, FROM_ADDRESS, MAIL_DOMAIN } from "@/lib/config";
import { escapeHtml, wrapPlainEmail } from "@/lib/email/templates";
import { SITE_URL } from "@/lib/site";
import { getStore } from "@/lib/db";
import { rfqChannel } from "@/lib/rfq/channel";
import type { Rfq, Buyer } from "@/lib/types";
import { transport } from "./send";

const DESK_INBOX = process.env.RFQ_INTERNAL_EMAIL?.trim() || `hello@${MAIL_DOMAIN}`;
const buyerUrl = (id: string) => `${SITE_URL}/buyer/account/requests/${encodeURIComponent(id)}`;

export async function sendRfqAckBuyer({ rfq, buyer }: { rfq: Rfq; buyer: Buyer }): Promise<void> {
  const direct = rfqChannel(rfq) === "direct";
  const title = `${direct ? "Quote request saved" : "Buying request received"} (Ref ${rfq.code})`;
  const link = buyerUrl(rfq.id);
  const body = `<p>${direct ? (rfq.status === "new" ? "Your quote request is saved; delivery to the supplier will retry automatically." : "Your quote request is now with the supplier(s) you selected. You and the suppliers manage these transactions directly; Vexim Trade is not the intermediary.") :
    "We have received your buying request. Vexim reviews it, then suppliers in your product category quote you directly. Quotes appear in your account."}</p>
    <p><a href="${escapeHtml(link)}">Sign in to view your request, quotes and conversations</a></p>
    <p>${direct ? "If no supplier fits, post a buying request instead. " : ""}Do not reply to this notification: email replies do not update your request.</p>`;
  const html = wrapPlainEmail({ title: escapeHtml(title), body });
  const result = await transport({ to: buyer.email ? [buyer.email] : [], from: FROM_ADDRESS,
    subject: title, html, text: `${title}\n${link}\nSign in to manage this request; this email is a notification only.` });
  await getStore().addMessage({
    buyer_id: rfq.buyer_id, supplier_id: null, rfq_id: rfq.id, rfq_match_id: null,
    kind: "auto", stage: null, direction: "buyer", thread_id: `rfq-${rfq.id}-buyer`,
    subject: title, to_emails: buyer.email ? [buyer.email] : [], cc_emails: [], bcc_emails: [],
    body_html: html, body_text: `${title}\n${link}`, attachments: [], rfc_message_id: null,
    status: result.status, provider: result.provider, error: result.error, created_by: null,
    sent_at: result.ok ? new Date().toISOString() : null,
  }).catch((error) => console.error("[rfq] buyer notice not logged", error));
}

/** RFQ chung only: direct RFQs must not enter the staff review queue. */
export async function sendRfqNewInternal({ rfq }: { rfq: Rfq; buyer: Buyer }): Promise<void> {
  if (rfqChannel(rfq) !== "sourcing") return;
  const subject = `${rfq.status === "spam" ? "[SPAM]" : rfq.status === "needs_review" ? "[REVIEW]" : "[RFQ chung chờ duyệt]"} ${rfq.code}`;
  const link = `${SITE_URL}/crm/rfqs/${encodeURIComponent(rfq.id)}`;
  const html = wrapPlainEmail({ title: escapeHtml(subject), body:
    `<p>Có RFQ chung mới chờ duyệt đăng lên bảng.</p><p><a href="${escapeHtml(link)}">Mở RFQ trong CRM</a></p><p>Thư chỉ để báo tin.</p>` });
  const result = await transport({ to: [DESK_INBOX], from: FROM_ADDRESS, subject, html, text: `${subject}\n${link}` });
  // Ghi kết quả để biết thư nội bộ có đi không (trước đây lỗi bị nuốt, không ai biết).
  await getStore().addAuditLog({ actor_id: null, actor_email: null, entity: "rfq", entity_id: rfq.id,
    action: result.ok ? "internal_notice_sent" : "internal_notice_failed",
    after: { to: DESK_INBOX, status: result.status, provider: result.provider, error: result.error } })
    .catch((error) => console.error("[rfq] không ghi được nhật ký thư nội bộ", error));
  if (!result.ok) throw new Error(`Thư nội bộ RFQ chưa gửi được: ${result.error ?? "không rõ lỗi"}`);
}

/** Báo nhân viên: RFQ chung chờ duyệt đăng quá lâu (việc duy nhất của Vexim với RFQ chung). */
export async function sendSlaAlert({ rfq, assignedToEmail }: { rfq: Rfq; assignedToEmail?: string | null }): Promise<void> {
  if (rfqChannel(rfq) !== "sourcing") return;
  const subject = `RFQ chờ duyệt đăng lên bảng (${rfq.code})`;
  const link = `${SITE_URL}/crm/rfqs/${encodeURIComponent(rfq.id)}`;
  const html = wrapPlainEmail({ title: escapeHtml(subject), body:
    `<p>Một RFQ chung đang chờ duyệt đăng. Nhà cung cấp chưa thấy yêu cầu cho tới khi bài được đăng.</p><p><a href="${escapeHtml(link)}">Mở RFQ trong CRM</a></p>` });
  const result = await transport({ to: [...new Set([DESK_INBOX, assignedToEmail].filter((s): s is string => !!s))],
    from: FROM_ADDRESS, subject, html, text: `${subject}\n${link}` });
  if (!result.ok || result.status !== "sent") throw new Error(`Cảnh báo SLA chưa được gửi: ${result.error ?? "Resend chưa gửi thật"}`);
}

export const __test = { FROM_ADDRESS, DESK_INBOX, COMPANY };

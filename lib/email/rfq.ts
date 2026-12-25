/** RFQ email is a link-only notification. Quotes, instructions and replies live in
 * authenticated portals. Account recovery and non-RFQ email services are unchanged.
 */
import { COMPANY, FROM_ADDRESS, MAIL_DOMAIN } from "@/lib/config";
import { escapeHtml, wrapPlainEmail } from "@/lib/email/templates";
import { SITE_URL } from "@/lib/site";
import { getStore } from "@/lib/db";
import { rfqChannel } from "@/lib/rfq/channel";
import { rfqProductParts } from "@/lib/rfq/product-text";
import { whatsappLink } from "@/lib/whatsapp";
import type { AppUser, Rfq, Buyer } from "@/lib/types";
import { hasPermission } from "@/lib/auth/permissions";
import { transport } from "./send";
import { isOwnMailAddress } from "./sender";

const DESK_INBOX = process.env.RFQ_INTERNAL_EMAIL?.trim() || `hello@${MAIL_DOMAIN}`;

/**
 * Người thật sự đọc được thư báo RFQ của nhân viên.
 *
 * Domain gửi (veximtrade.com) là hộp thư catch-all của Resend Inbound: thư gửi tới
 * hello@veximtrade.com quay về webhook và bị bỏ như thư "tự gửi" (lib/mail/inbound.ts),
 * nên không ai nhận được. Lỗi thật 18/12/2026: RFQ-20261218-00002 vào mà không ai được báo.
 * Vì vậy gửi thêm tới email đăng nhập của nhân viên đang hoạt động có quyền xử lý RFQ,
 * và bỏ mọi địa chỉ thuộc domain gửi. Hộp thư chung chỉ giữ khi nó nằm ngoài domain đó.
 */
export function rfqStaffAlertRecipients(
  users: Pick<AppUser, "email" | "role" | "is_active">[],
  extra: (string | null | undefined)[] = [],
  desk: string = DESK_INBOX,
): string[] {
  const reachable = (email: string | null | undefined): email is string =>
    !!email?.trim() && !isOwnMailAddress(email);
  const staff = users
    .filter((u) => u.is_active && hasPermission(u.role, "rfq.manage"))
    .map((u) => u.email);
  const list = [desk, ...extra, ...staff].filter(reachable).map((e) => e.trim().toLowerCase());
  // Không còn ai ngoài domain thì vẫn gửi hộp thư chung như trước để không mất dấu.
  return list.length ? [...new Set(list)] : [desk];
}

async function rfqStaffInbox(extra: (string | null | undefined)[] = []): Promise<string[]> {
  const users = await getStore().listUsers().catch((error) => {
    console.error("[rfq] không đọc được nhân viên để gửi thư báo RFQ", error);
    return [] as AppUser[];
  });
  return rfqStaffAlertRecipients(users, extra);
}
const buyerUrl = (id: string) => `${SITE_URL}/buyer/account/requests/${encodeURIComponent(id)}`;

/** Đủ để nhắn người mua ngay từ email: hàng cần tìm và số WhatsApp, không có số thì ghi email. */
function managedLead(rfq: Rfq, buyer: Buyer): string {
  const phone = buyer.phone?.trim();
  const link = whatsappLink(phone, buyer.country, `Ref ${rfq.code}`);
  const contact = link ? `WhatsApp: <a href="${escapeHtml(link)}">${escapeHtml(phone!)}</a>`
    : phone ? `Số điện thoại: ${escapeHtml(phone)} (chưa rõ mã nước)`
    : `Email: ${escapeHtml(buyer.email ?? "chưa có")} (chưa có số điện thoại)`;
  return `<p>Người mua cần Vexim tìm nhà cung cấp. Hãy liên hệ để xác nhận yêu cầu và báo phí.</p>
    <p>Sản phẩm: ${escapeHtml(rfqProductParts(rfq).product || "chưa rõ")}<br>${contact}</p>`;
}

export async function sendRfqAckBuyer({ rfq, buyer }: { rfq: Rfq; buyer: Buyer }): Promise<void> {
  const direct = rfqChannel(rfq) === "direct";
  const managed = rfqChannel(rfq) === "managed";
  const title = `${direct ? "Quote request saved" : managed ? "We received your request" : "Buying request received"} (Ref ${rfq.code})`;
  const link = buyerUrl(rfq.id);
  const body = `<p>${direct ? (rfq.status === "new" ? "Your quote request is saved; delivery to the supplier will retry automatically." : "Your quote request is now with the supplier(s) you selected. You and the suppliers manage these transactions directly; Vexim Trade is not the intermediary.") :
    managed ? "Vexim will contact you on WhatsApp to confirm what you need and the fee. Your request is not public." :
    "We have received your buying request. Vexim checks it within 1 working day, then suppliers in your product category quote you directly. Quotes appear in your account."}</p>
    <p><a href="${escapeHtml(link)}">${managed ? "Sign in to follow your request" : "Sign in to view your request, quotes and conversations"}</a></p>
    <p>${direct ? "If no supplier fits, post a buying request instead. " : ""}${managed ? "Please do not reply to this email. Replies do not update your request." : "Do not reply to this notification: email replies do not update your request."}</p>`;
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

/**
 * RFQ Vexim nhập mà người mua chưa xác nhận (tin từ sàn khác, hoặc chưa đồng ý chia sẻ liên hệ).
 * Nói thật Vexim lấy tin ở đâu, chưa ai thấy liên hệ, và người mua quyết định bằng cách đăng nhập.
 */
export async function sendBuyerConfirmRequest({ rfq, buyer, sourceUrl }: { rfq: Rfq; buyer: Buyer; sourceUrl: string | null }): Promise<{ ok: boolean }> {
  let host: string | null = null;
  try { host = sourceUrl ? new URL(sourceUrl).hostname.replace(/^www\./, "") : null; } catch { host = null; }
  const title = `Please confirm your buying request (Ref ${rfq.code})`;
  const link = buyerUrl(rfq.id);
  // Nội dung yêu cầu ở trong tài khoản, không ở trong email; link tin gốc đủ để người mua nhận ra tin của mình.
  const intro = host
    ? `Vexim Trade, a marketplace for Vietnamese suppliers, found a buying request on ${host} that appears to be yours.`
    : "Vexim Trade, a marketplace for Vietnamese suppliers, recorded a buying request for you.";
  const offer = "If you confirm it, up to 8 Vietnamese suppliers can open the request, see your company, name, email and phone, and contact you. It is free.";
  const hidden = "Until you confirm, suppliers cannot see who you are.";
  const no = `Not yours, or not interested? Open the same link to remove it, or write to ${COMPANY.contactEmail}.`;
  const html = wrapPlainEmail({ title: escapeHtml(title), body: `<p>${escapeHtml(intro)}${host ? ` <a href="${escapeHtml(sourceUrl!)}">See the original post</a>.` : ""}</p><p>${offer}</p><p>${hidden}</p>
    <p><a href="${escapeHtml(link)}">Sign in with this email to confirm or remove it</a></p><p>${escapeHtml(no)}</p>` });
  const text = `${title}\n${intro}${host ? `\nOriginal post: ${sourceUrl}` : ""}\n${offer}\n${hidden}\nConfirm or remove it: ${link}\n${no}`;
  const result = await transport({ to: buyer.email ? [buyer.email] : [], from: FROM_ADDRESS, subject: title, html, text });
  await getStore().addMessage({
    buyer_id: rfq.buyer_id, supplier_id: null, rfq_id: rfq.id, rfq_match_id: null,
    kind: "auto", stage: null, direction: "buyer", thread_id: `rfq-${rfq.id}-buyer`,
    subject: title, to_emails: buyer.email ? [buyer.email] : [], cc_emails: [], bcc_emails: [],
    body_html: html, body_text: text, attachments: [], rfc_message_id: null,
    status: result.status, provider: result.provider, error: result.error, created_by: null,
    sent_at: result.ok ? new Date().toISOString() : null,
  }).catch((error) => console.error("[rfq] confirm request not logged", error));
  return { ok: result.ok };
}

/** RFQ chung only: direct RFQs must not enter the staff review queue. RFQ nhờ Vexim tìm cũng báo ở đây, với link riêng. */
export async function sendRfqNewInternal({ rfq, buyer }: { rfq: Rfq; buyer: Buyer }): Promise<void> {
  const channel = rfqChannel(rfq);
  if (channel !== "sourcing" && channel !== "managed") return;
  const managed = channel === "managed";
  // Yêu cầu nghi spam vẫn giữ nhãn luồng qua Vexim để nhân viên không nhầm với RFQ công khai.
  const flag = rfq.status === "spam" ? "[SPAM]" : rfq.status === "needs_review" ? "[REVIEW]" : null;
  const subject = `${managed ? `${flag ? `${flag} ` : ""}[RFQ qua Vexim]` : flag ?? "[RFQ chung chờ duyệt]"} ${rfq.code}`;
  const link = `${SITE_URL}/crm/${managed ? "managed-rfqs" : "rfqs"}/${encodeURIComponent(rfq.id)}`;
  const html = wrapPlainEmail({ title: escapeHtml(subject), body:
    `${managed ? managedLead(rfq, buyer) : "<p>Có RFQ chung mới chờ duyệt đăng lên bảng.</p>"}<p><a href="${escapeHtml(link)}">Mở RFQ trong CRM</a></p><p>Thư chỉ để báo tin.</p>` });
  const to = await rfqStaffInbox();
  const result = await transport({ to, from: FROM_ADDRESS, subject, html, text: `${subject}\n${link}` });
  // Ghi kết quả để biết thư nội bộ có đi không (trước đây lỗi bị nuốt, không ai biết).
  await getStore().addAuditLog({ actor_id: null, actor_email: null, entity: "rfq", entity_id: rfq.id,
    action: result.ok ? "internal_notice_sent" : "internal_notice_failed",
    after: { to, status: result.status, provider: result.provider, error: result.error } })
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
  const result = await transport({ to: await rfqStaffInbox([assignedToEmail]),
    from: FROM_ADDRESS, subject, html, text: `${subject}\n${link}` });
  if (!result.ok || result.status !== "sent") throw new Error(`Cảnh báo SLA chưa được gửi: ${result.error ?? "Resend chưa gửi thật"}`);
}

export const __test = { FROM_ADDRESS, DESK_INBOX, COMPANY };

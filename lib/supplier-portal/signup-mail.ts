import "server-only";

import { SERVICE_FROM_ADDRESS } from "@/lib/config";
import { getStore } from "@/lib/db";
import type { DataStore } from "@/lib/db/types";
import { transport } from "@/lib/email/send";
import { escapeHtml, wrapPlainEmail } from "@/lib/email/templates";
import type { EmailMessage } from "@/lib/types";

import { notificationOrigin } from "./notify";
import { SUPPLIER_REMINDER_KIND } from "./reminders";

/**
 * Nhắc nộp hồ sơ doanh nghiệp cho tài khoản nhà cung cấp đã đăng ký nhưng chưa nộp (chủ dự án duyệt
 * 02/12/2026). Thư 1 sau 1 ngày kể từ lúc đăng ký, thư 2 sau 4 ngày (cách thư 1 ít nhất 2 ngày), rồi
 * thôi hẳn. Tài khoản chưa có hàng `suppliers`, nên nhật ký gắn theo thread `supplier-signup-<userId>`
 * trong `email_messages` (kind `supplier_reminder`, supplier_id null): chạy lại không gửi trùng.
 */
export const SIGNUP_THREAD_PREFIX = "supplier-signup-";
export const SIGNUP_REMINDER_DAYS = [1, 4] as const;
const SIGNUP_MIN_GAP_DAYS = 2;
/** Tài khoản quá cũ (dữ liệu trước khi có thư này) không nhận thư: tránh gửi dồn một lượt. */
const SIGNUP_MAX_AGE_DAYS = 30;
const MAX_PER_RUN = 40;
const DAY = 86_400_000;

type Mail = { subject: string; html: string; text: string };

/** Thư thứ mấy cần gửi bây giờ (0 hoặc 1), hoặc null. */
export function signupReminderDue(input: { createdAt: string | null | undefined; sentAt: readonly string[]; nowMs?: number }): number | null {
  const now = input.nowMs ?? Date.now();
  const created = input.createdAt ? Date.parse(input.createdAt) : NaN;
  if (!Number.isFinite(created)) return null;
  const age = now - created;
  if (age > SIGNUP_MAX_AGE_DAYS * DAY) return null;
  const sent = input.sentAt.map((at) => Date.parse(at)).filter(Number.isFinite);
  const step = sent.length;
  if (step >= SIGNUP_REMINDER_DAYS.length) return null;
  if (age < SIGNUP_REMINDER_DAYS[step] * DAY) return null;
  if (step > 0 && now - Math.max(...sent) < SIGNUP_MIN_GAP_DAYS * DAY) return null;
  return step;
}

export function buildSignupReminderEmail(input: { name?: string | null; step: number; origin: string }): Mail {
  const greeting = input.name?.trim() ? `Chào ${input.name.trim()},` : "Chào bạn,";
  const link = { label: "Hoàn thiện hồ sơ doanh nghiệp", href: `${input.origin}/supplier/portal` };
  const first = input.step === 0;
  const subject = first ? "Còn một bước để mở cổng nhà cung cấp trên Vexim Trade" : "Tài khoản nhà cung cấp của bạn vẫn chưa có hồ sơ";
  const paragraphs = first ? [
    "Cảm ơn bạn đã tạo tài khoản nhà cung cấp trên Vexim Trade. Tài khoản đã sẵn sàng, chỉ còn một bước là nộp hồ sơ doanh nghiệp để Vexim mở cổng cho bạn đăng sản phẩm và nhận yêu cầu báo giá từ người mua.",
    "Phần bắt buộc chỉ mất khoảng 5 phút. Bạn nên chuẩn bị sẵn:",
  ] : [
    "Tài khoản nhà cung cấp của bạn trên Vexim Trade đã tạo được vài ngày nhưng chưa có hồ sơ doanh nghiệp. Khi chưa có hồ sơ, Vexim chưa thể mở cổng, nên bạn chưa đăng được sản phẩm và người mua chưa tìm thấy bạn.",
    "Bạn chỉ cần điền những thông tin sau:",
  ];
  const list = [
    "Tên công ty và mã số thuế",
    "Loại hình: nhà máy, công ty thương mại hay hợp tác xã",
    "Mặt hàng chính và ngành hàng",
    "Tên và số điện thoại người phụ trách",
  ];
  const after = first ? [
    "Sau khi bạn nộp, Vexim xem hồ sơ rồi mở cổng và báo cho bạn qua email. Nếu cần hỗ trợ, cứ trả lời thư này.",
  ] : [
    "Nếu bạn gặp khó khăn khi điền, cứ trả lời thư này kèm số điện thoại, Vexim sẽ gọi lại hỗ trợ.",
    "Đây là thư nhắc cuối về việc này.",
  ];
  const html = wrapPlainEmail({
    title: subject,
    body: [
      `<p>${escapeHtml(greeting)}</p>`,
      ...paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`),
      `<ul>${list.map((li) => `<li>${escapeHtml(li)}</li>`).join("")}</ul>`,
      ...after.map((p) => `<p>${escapeHtml(p)}</p>`),
      `<p><a href="${escapeHtml(link.href)}"><strong>${escapeHtml(link.label)}</strong></a></p>`,
      "<p>Vexim Trade</p>",
    ].join("\n"),
  });
  const text = [
    greeting, "",
    ...paragraphs.flatMap((p) => [p, ""]),
    ...list.map((li) => `- ${li}`), "",
    ...after.flatMap((p) => [p, ""]),
    `${link.label}: ${link.href}`, "",
    "Vexim Trade",
  ].join("\n");
  return { subject, html, text };
}

export interface SignupReminderReport { checked: number; sent: number; failed: number; error: string | null }

const delivered = (m: EmailMessage) => m.status === "sent" || m.status === "simulated";

/** Lượt quét hằng ngày (gộp trong cron rfq-sla và supplier-reminders). Chạy lại nhiều lần không gửi trùng. */
export async function sendSignupReminders(opts: { store?: DataStore; send?: typeof transport; now?: Date; origin?: string } = {}): Promise<SignupReminderReport> {
  const store = opts.store ?? getStore();
  const send = opts.send ?? transport;
  const now = opts.now ?? new Date();
  const origin = opts.origin ?? notificationOrigin();
  const report: SignupReminderReport = { checked: 0, sent: 0, failed: 0, error: null };

  let users: Awaited<ReturnType<DataStore["listUsers"]>>;
  let messages: EmailMessage[];
  try {
    [users, messages] = await Promise.all([store.listUsers(), store.listMessagesOfKind(SUPPLIER_REMINDER_KIND)]);
  } catch (err) {
    report.error = err instanceof Error ? err.message : String(err);
    console.error("[supplier-signup-reminder] cannot read source data:", report.error);
    return report;
  }

  const sentBy = new Map<string, string[]>();
  for (const m of messages) {
    if (!m.thread_id?.startsWith(SIGNUP_THREAD_PREFIX) || !delivered(m)) continue;
    const userId = m.thread_id.slice(SIGNUP_THREAD_PREFIX.length);
    sentBy.set(userId, [...(sentBy.get(userId) ?? []), m.sent_at ?? m.created_at]);
  }

  for (const user of users) {
    if (user.role !== "supplier" || !user.is_active || user.supplier_id) continue;
    const email = user.email?.trim().toLowerCase();
    if (!email || !email.includes("@")) continue;
    const step = signupReminderDue({ createdAt: user.created_at, sentAt: sentBy.get(user.id) ?? [], nowMs: now.getTime() });
    if (step === null) continue;
    report.checked += 1;
    if (report.sent + report.failed >= MAX_PER_RUN) break;
    const mail = buildSignupReminderEmail({ name: user.name, step, origin });
    let status: "sent" | "simulated" | "failed" = "failed";
    let provider: EmailMessage["provider"] = "local";
    let error: string | null = null;
    try {
      const result = await send({ to: [email], from: SERVICE_FROM_ADDRESS, subject: mail.subject, html: mail.html, text: mail.text });
      provider = result.provider;
      error = result.error;
      if (result.ok && (result.status === "sent" || result.status === "simulated")) status = result.status;
      else error = result.error ?? "Chưa được Resend nhận.";
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    try {
      await store.addMessage({
        buyer_id: null, supplier_id: null, prospect_id: null, rfq_id: null, rfq_match_id: null,
        kind: SUPPLIER_REMINDER_KIND, stage: null, direction: "supplier", thread_id: `${SIGNUP_THREAD_PREFIX}${user.id}`,
        subject: mail.subject, to_emails: [email], cc_emails: [], bcc_emails: [],
        body_html: mail.html, body_text: mail.text, attachments: [], rfc_message_id: null, read_at: null,
        status, provider, error, created_by: null, sent_at: status === "failed" ? null : now.toISOString(),
      } as unknown as Omit<EmailMessage, "id" | "created_at" | "sent_at"> & { sent_at?: string | null });
    } catch (err) {
      console.error("[supplier-signup-reminder] cannot log email_messages", user.id, err);
    }
    if (status === "failed") report.failed += 1; else report.sent += 1;
  }
  return report;
}

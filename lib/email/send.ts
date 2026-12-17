import { Resend } from "resend";

import { FROM_ADDRESS, resendConfigured } from "@/lib/config";
import { getStore } from "@/lib/db";
import { formatFrom, senderAddressFor } from "@/lib/email/sender";
import { planDelivery } from "@/lib/email/suppression";
import { suppressedEmails } from "@/lib/email/suppression-store";
import { wrapPlainEmail } from "@/lib/email/templates";
import { loadForSend, toRef } from "@/lib/mail/attachments";
import type { EmailAttachment } from "@/lib/types";

export interface OutgoingMail {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  /**
   * Địa chỉ ghi ở header From. Bỏ trống = dùng địa chỉ chức năng (EMAIL_FROM).
   * Thư cho buyer luôn nên truyền vào địa chỉ cá nhân của người phụ trách
   * (dung@veximtrade.com) — xem lib/email/sender.ts.
   */
  from?: string | null;
  /**
   * Reply-To; bỏ trống thì email client mặc định trả lời đúng địa chỉ From.
   * Nhiều địa chỉ: thư trả lời tới tất cả, ví dụ người mua và hộp định tuyến RFQ để lưu bản sao.
   */
  replyTo?: string | string[] | null;
  /** Header RFC tuỳ chỉnh (In-Reply-To / References) để Gmail gom đúng mạch thư */
  headers?: Record<string, string>;
  html: string;
  text?: string;
  /** base64 chỉ tồn tại trong bộ nhớ lúc gửi qua Resend — KHÔNG lưu vào DB */
  attachments?: { filename: string; content: string; contentType: string }[];
}

export interface TransportResult {
  ok: boolean;
  status: "sent" | "simulated" | "failed";
  provider: "resend" | "local";
  error: string | null;
}

function replyToHeader(value: OutgoingMail["replyTo"]): string | string[] | undefined {
  if (Array.isArray(value)) {
    const list = value.map((v) => v.trim()).filter(Boolean);
    return list.length > 1 ? list : list[0] || undefined;
  }
  return value?.trim() || undefined;
}

/** Một lần gọi Resend chậm hơn mức này được ghi là thất bại (luồng gửi lại sẽ xử lý), thay vì
 * treo request tới khi hết thời gian của hàm serverless. */
export const RESEND_TIMEOUT_MS = 15_000;

/** Lớp vận chuyển duy nhất: có RESEND_API_KEY thì gửi thật, không thì ở chế độ demo */
export async function transport(mail: OutgoingMail): Promise<TransportResult> {
  const recipients = mail.to.filter(Boolean);
  if (recipients.length === 0) {
    return { ok: false, status: "failed", provider: "local", error: "Không có người nhận" };
  }
  // Địa chỉ đã bounce cứng hoặc đã báo cáo thư rác thì dừng ngay tại đây, trước
  // khi chạm Resend: gửi tiếp chỉ làm giảm uy tín của domain hello@veximtrade.com
  // cho mọi người nhận khác. Đây là chốt duy nhất cho mọi đường thư trong hệ thống.
  const suppressed = await suppressedEmails([...recipients, ...(mail.cc ?? []), ...(mail.bcc ?? [])]);
  const plan = planDelivery(mail, suppressed);
  if (plan.blocked) {
    return { ok: false, status: "failed", provider: "local", error: plan.reason ?? "Địa chỉ đã ngừng nhận thư." };
  }
  mail = plan.mail;
  const to = mail.to;
  if (!resendConfigured()) {
    // Never report success for an email that production could not actually send.
    if (process.env.NODE_ENV === "production") return {
      ok: false, status: "failed", provider: "local", error: "RESEND_API_KEY chưa được cấu hình.",
    };
    return { ok: true, status: "simulated", provider: "local", error: null };
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Resend không phản hồi sau ${RESEND_TIMEOUT_MS / 1000} giây`)), RESEND_TIMEOUT_MS);
    });
    const { error } = await Promise.race([timeout, resend.emails.send({
      from: mail.from?.trim() || FROM_ADDRESS,
      replyTo: replyToHeader(mail.replyTo),
      to,
      cc: mail.cc?.length ? mail.cc.filter(Boolean) : undefined,
      bcc: mail.bcc?.length ? mail.bcc.filter(Boolean) : undefined,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      attachments: mail.attachments?.length ? mail.attachments : undefined,
      headers: mail.headers && Object.keys(mail.headers).length ? mail.headers : undefined,
    })]);
    if (error) {
      return { ok: false, status: "failed", provider: "resend", error: `${error.name}: ${error.message}` };
    }
    return { ok: true, status: "sent", provider: "resend", error: null };
  } catch (err) {
    return {
      ok: false,
      status: "failed",
      provider: "resend",
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface ResolvedSender {
  /** "Nguyễn Văn Dung <dung@veximtrade.com>" – giá trị đưa vào header From */
  header: string;
  /** "dung@veximtrade.com" – dùng cho Reply-To và dòng liên hệ trong chữ ký */
  address: string;
  name: string | null;
}

/**
 * Tìm địa chỉ gửi cá nhân của một người (theo email đăng nhập hoặc theo họ tên),
 * tính trên toàn đội ngũ để xử lý trùng tên. Không khớp ai (buyer chưa gán phụ
 * trách, tên không có tài khoản) thì trả null -> transport dùng địa chỉ chức năng.
 */
export async function resolveSender(opts: {
  byEmail?: string | null;
  byName?: string | null;
}): Promise<ResolvedSender | null> {
  const store = getStore();
  const users = await store.listUsers().catch(() => []);
  if (!users.length) return null;
  const byEmail = (opts.byEmail ?? "").trim().toLowerCase();
  const byName = (opts.byName ?? "").trim().toLowerCase();
  const user =
    (byEmail
      ? users.find((u) => u.email.trim().toLowerCase() === byEmail)
      : undefined) ??
    (byName ? users.find((u) => (u.name ?? "").trim().toLowerCase() === byName) : undefined);
  if (!user) return null;
  const address = senderAddressFor(user, users);
  if (!address) return null;
  return { header: formatFrom(user.name, address), address, name: user.name ?? null };
}

export function threadId(direction: "buyer" | "supplier", primary: string): string {
  return `${direction}:${primary.trim().toLowerCase()}`;
}

/* ================================================================== */
/* EMAIL DO ĐỘI NGŨ TỰ SOẠN (trình soạn thảo kiểu Gmail/Zoho)          */
/* ================================================================== */

export interface ManualMailInput {
  buyerId?: string | null;
  supplierId?: string | null;
  prospectId?: string | null;
  direction: "buyer" | "supplier";
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  /** nội dung HTML do trình soạn thảo tạo ra */
  bodyHtml: string;
  bodyText?: string;
  /** các dòng metadata tệp đính kèm (nội dung thật nằm trong Storage, không ở DB) */
  attachments?: EmailAttachment[];
  author?: string | null;
  /** Email đăng nhập của người soạn — dùng để suy ra địa chỉ gửi cá nhân */
  authorEmail?: string | null;
  /** RFC Message-ID của thư đang trả lời — để Gmail/Outlook gom chung thread */
  inReplyTo?: string | null;
  /** Chuỗi References (các Message-ID trước đó trong thread) */
  references?: string | null;
}

export interface ManualMailResult {
  ok: boolean;
  status: "sent" | "simulated" | "failed";
  error: string | null;
  messageId: string | null;
}

export async function sendManualMail(input: ManualMailInput): Promise<ManualMailResult> {
  // Email tự soạn => khung trơn giống email thường (không banner/card/footer).
  const html = wrapPlainEmail({
    title: input.subject,
    body: input.bodyHtml,
  });

  // Đọc nội dung tệp từ kho lưu trữ (base64 chỉ để chuyển cho Resend, không ghi DB).
  // Không đọc được tệp thì DỪNG trước khi gửi để không gửi thiếu tệp.
  let forSend: { filename: string; content: string; contentType: string }[] | undefined;
  if (input.attachments?.length) {
    forSend = await loadForSend(input.attachments);
  }

  const headers: Record<string, string> = {};
  if (input.inReplyTo) headers["In-Reply-To"] = input.inReplyTo;
  if (input.references) headers["References"] = input.references;
  // Người thật soạn thư thì gửi từ địa chỉ mang tên người đó (cả thư buyer lẫn thư NCC).
  const sender = await resolveSender({ byEmail: input.authorEmail ?? null, byName: input.author ?? null });
  const res = await transport({
    to: input.to,
    cc: input.cc,
    bcc: input.bcc,
    from: sender?.header ?? null,
    replyTo: sender?.address ?? null,
    subject: input.subject,
    html,
    text: input.bodyText,
    attachments: forSend,
    headers,
  });
  const store = getStore();
  const saved = await store
    .addMessage({
      buyer_id: input.buyerId ?? null,
      supplier_id: input.supplierId ?? null,
      ...(input.prospectId ? { prospect_id: input.prospectId } : {}),
      kind: "manual",
      stage: null,
      direction: input.direction,
      thread_id: threadId(input.direction, input.to[0] ?? ""),
      subject: input.subject,
      to_emails: input.to,
      cc_emails: input.cc ?? [],
      bcc_emails: input.bcc ?? [],
      body_html: html,
      body_text: input.bodyText ?? "",
      attachments: (input.attachments ?? []).map(toRef),
      status: res.status,
      provider: res.provider,
      error: res.error,
      created_by: input.author ?? null,
      sent_at: res.ok ? new Date().toISOString() : null,
    })
    .catch(() => null);

  return {
    ok: res.ok,
    status: res.status,
    error: res.error,
    messageId: saved?.id ?? null,
  };
}

export async function saveDraft(input: ManualMailInput): Promise<string | null> {
  const html = wrapPlainEmail({ title: input.subject || "(bản nháp)", body: input.bodyHtml });
  const saved = await getStore()
    .addMessage({
      buyer_id: input.buyerId ?? null,
      supplier_id: input.supplierId ?? null,
      ...(input.prospectId ? { prospect_id: input.prospectId } : {}),
      kind: "manual",
      stage: null,
      direction: input.direction,
      thread_id: threadId(input.direction, input.to[0] ?? "(chưa có người nhận)"),
      subject: input.subject || "(không có tiêu đề)",
      to_emails: input.to,
      cc_emails: input.cc ?? [],
      bcc_emails: input.bcc ?? [],
      body_html: html,
      body_text: input.bodyText ?? "",
      attachments: (input.attachments ?? []).map(toRef),
      status: "draft",
      provider: "local",
      error: null,
      created_by: input.author ?? null,
      sent_at: null,
    })
    .catch(() => null);
  return saved?.id ?? null;
}

/**
 * Lưu đè lên chính bản nháp đang mở. Gmail chỉ giữ MỘT bản nháp cho một lần soạn;
 * nếu mỗi lần bấm "Lưu nháp" lại thêm một dòng thì Hộp thư ngập bản nháp trùng nhau,
 * nên bản nháp đã mở ra là bản được ghi lại (id giữ nguyên, liên kết ?draft= không đổi).
 */
export async function updateDraft(id: string, input: ManualMailInput): Promise<boolean> {
  const html = wrapPlainEmail({ title: input.subject || "(bản nháp)", body: input.bodyHtml });
  try {
    await getStore().updateMessage(id, {
      buyer_id: input.buyerId ?? null,
      supplier_id: input.supplierId ?? null,
      ...(input.prospectId ? { prospect_id: input.prospectId } : {}),
      // direction/thread_id giữ nguyên của lần lưu đầu: bản nháp vẫn là cùng một mạch thư
      kind: "manual",
      stage: null,
      subject: input.subject || "(không có tiêu đề)",
      to_emails: input.to,
      cc_emails: input.cc ?? [],
      bcc_emails: input.bcc ?? [],
      body_html: html,
      attachments: (input.attachments ?? []).map(toRef),
      status: "draft",
      error: null,
      sent_at: null,
    });
    return true;
  } catch (err) {
    console.error("[draft] không cập nhật được bản nháp", id, err);
    return false;
  }
}

import type { EmailMessage } from "../types.ts";

/**
 * Người gửi trong Hộp thư là ai: liên hệ đã biết, người gửi lạ, hay đã bị đánh dấu rác.
 *
 * Dùng chung cho: webhook thư đến (có báo ngay cho nhân viên không), danh sách Hộp thư
 * (nhãn và bộ lọc), badge chưa đọc ở menu và báo cáo hằng ngày.
 *
 * - "known": mạch thư gắn với người mua, khách hàng mục tiêu hoặc nhà cung cấp có trong hệ thống,
 *   hoặc Vexim đã từng gửi thư cho địa chỉ đó (có thư đi trong cùng mạch).
 * - "unknown": người gửi lạ. Thư vẫn lưu, mở ra xem và trả lời được, nhưng không báo ngay.
 * - "blocked": người gửi thuộc danh sách rác (theo tên miền, hoặc theo địa chỉ với hộp thư miễn phí).
 *   Thư vẫn lưu để tra cứu, không hiện trong hộp chính và không báo.
 *
 * Chỉ đổi cách hiển thị và thông báo: không xoá thư, không đổi bản ghi người mua.
 */
export type SenderTrust = "known" | "unknown" | "blocked";

/** "Kenny <kenny@getindexaro.com>" -> "kenny@getindexaro.com" */
export function bareMailAddress(input: string | null | undefined): string {
  const raw = (input ?? "").trim();
  const angle = raw.match(/<([^>]+)>/);
  return (angle ? angle[1] : raw).trim().toLowerCase();
}

export function mailDomain(input: string | null | undefined): string {
  const address = bareMailAddress(input);
  const at = address.lastIndexOf("@");
  return at > 0 ? address.slice(at + 1) : "";
}

/**
 * Hộp thư miễn phí: không bao giờ chặn cả tên miền (sẽ chặn nhầm người mua thật dùng Gmail),
 * chỉ chặn đúng địa chỉ đó.
 */
const FREE_MAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.com.vn", "ymail.com", "hotmail.com", "outlook.com", "live.com",
  "msn.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.de",
  "mail.com", "zoho.com", "yandex.com", "yandex.ru", "mail.ru", "qq.com", "163.com", "126.com", "sina.com",
  "naver.com", "daum.net", "hanmail.net", "web.de", "rediffmail.com",
]);

/** Khoá chặn cho một người gửi: tên miền, hoặc địa chỉ đầy đủ nếu là hộp thư miễn phí. */
export function blockKeyFor(from: string | null | undefined): string | null {
  const address = bareMailAddress(from);
  const domain = mailDomain(address);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return null;
  return FREE_MAIL_DOMAINS.has(domain) ? address : domain;
}

export function senderBlocked(from: string | null | undefined, blocked: ReadonlySet<string>): boolean {
  if (!blocked.size) return false;
  const address = bareMailAddress(from);
  const domain = mailDomain(address);
  return blocked.has(address) || (!!domain && !FREE_MAIL_DOMAINS.has(domain) && blocked.has(domain));
}

type TrustRow = Pick<EmailMessage, "kind" | "buyer_id" | "prospect_id" | "supplier_id" | "created_by">;

/** Phân loại một mạch thư (các thư cùng thread_id). */
export function threadTrust(messages: readonly TrustRow[], blocked: ReadonlySet<string>): SenderTrust {
  const known = messages.some((m) => m.buyer_id || m.prospect_id || m.supplier_id || m.kind !== "inbound");
  if (known) return "known";
  const lastInbound = [...messages].reverse().find((m) => m.kind === "inbound");
  return lastInbound && senderBlocked(lastInbound.created_by, blocked) ? "blocked" : "unknown";
}

/** Gom thư theo mạch và trả về phân loại của từng mạch. */
export function trustByThread<T extends TrustRow & Pick<EmailMessage, "id" | "thread_id">>(
  messages: readonly T[],
  blocked: ReadonlySet<string>,
): Map<string, SenderTrust> {
  const groups = new Map<string, T[]>();
  for (const m of messages) {
    const key = m.thread_id || `msg:${m.id}`;
    const list = groups.get(key);
    if (list) list.push(m);
    else groups.set(key, [m]);
  }
  return new Map([...groups].map(([key, list]) => [key, threadTrust(list, blocked)]));
}

export const threadKeyOf = (m: Pick<EmailMessage, "id" | "thread_id">) => m.thread_id || `msg:${m.id}`;

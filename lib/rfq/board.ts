import { canonicalCountryName } from "@/lib/countries";
import { countryShortEn } from "@/lib/public/country";
import type { Rfq, RfqBoardPost } from "@/lib/types";
import { rfqChannel } from "@/lib/rfq/channel";
import { isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { buyerProductTitle } from "@/lib/buyer/request-summary";
import { BUSINESS_VI, FREQUENCY_VI } from "@/lib/rfq/buyer-labels";
export { BUSINESS_VI, FREQUENCY_VI };

/**
 * Bảng "Yêu cầu mua hàng" (15/12/2026). Quy tắc chung, dùng ở CRM, cổng NCC và email:
 * - Mọi RFQ chung (người mua không chọn nhà cung cấp) lên bảng sau khi Vexim duyệt; RFQ gửi thẳng NCC không bao giờ lên bảng.
 * - Bài đăng là bản sao đã ẩn danh do nhân viên duyệt. Không có tên công ty, người liên hệ, email,
 *   điện thoại, website, tệp đính kèm; số lượng hiện theo khoảng.
 * - Cảng đến và tần suất mua hiện khi người mua cho biết (chủ dự án chốt 24/12/2026).
 * - Giá mục tiêu chỉ hiện khi người mua đã chia sẻ giá cho nhà cung cấp (specs.share_target_price).
 * - Thứ tự chỉ theo thời gian đăng. Gói dịch vụ và xác thực không ảnh hưởng.
 */
export const BOARD_POST_DAYS = 30;
const CLOSED_RFQ = new Set(["won", "lost", "spam"]);

/**
 * RFQ được phép đăng: RFQ chung, chưa đóng, không bị cách ly spam. Điểm spam tự động chỉ là tín hiệu:
 * nhân viên đọc dấu hiệu rồi tự cách ly hoặc duyệt đăng.
 */
export function rfqBoardEligible(rfq: Pick<Rfq, "specs" | "status" | "source_page" | "source_product_id" | "preferred_supplier_ids">): boolean {
  return rfqChannel(rfq) === "sourcing" && isOpenPolicyRfq(rfq) && !CLOSED_RFQ.has(rfq.status);
}

/** Bài đang mở: đã duyệt, chưa hết hạn, RFQ gốc chưa chốt/mất/spam. */
export function boardPostOpen(post: Pick<RfqBoardPost, "status" | "expires_at">, rfqStatus: string | null | undefined, now = Date.now()): boolean {
  if (post.status !== "published" || !post.expires_at) return false;
  if (rfqStatus && CLOSED_RFQ.has(rfqStatus)) return false;
  return Date.parse(post.expires_at) > now;
}

const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi;
/** Email đã che bằng maskEmail: "a***@s***.com" hoặc "a***@***". */
const MASKED_EMAIL = /[^\s@*]\*{3}@(?:[^\s@*]\*{3}\.[a-z]{2,}|\*{3})(?![^\s.,;:!?)\]}"'])/gi;
const URL_LIKE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|co|de|uk|us|vn|eu|biz|info|shop|store)(?:\/\S*)?\b/gi;
const PHONE = /(?:\+|\b)\d[\d\s().-]{7,}\d\b/g;

/*
 * Che thông tin người mua bằng *** (17/12/2026, chủ dự án chốt): chỉ còn một chế độ "ẩn danh".
 * Giữ lại một chút để nhà cung cấp thấy đây là người mua thật, nhưng không đủ để tự liên hệ:
 * - Công ty: chữ cái đầu mỗi từ, giữ loại hình ("G*** N*** T*** GmbH").
 * - Người: chữ cái đầu mỗi từ ("J*** S***").
 * - Email: chữ đầu phần tên, chữ đầu tên miền và đuôi cuối ("j***@g***.de"); tên miền thường là tên công ty.
 * - Điện thoại: mã nước (khi có dấu +) và 2 số cuối ("+49 *** 78").
 * - Website: chữ đầu và đuôi cuối ("h***.de").
 */
const LEGAL_FORMS = new Set(["co", "co.", "ltd", "ltd.", "llc", "inc", "inc.", "corp", "corp.", "corporation", "company", "limited",
  "gmbh", "ag", "kg", "sa", "s.a.", "sas", "sarl", "srl", "spa", "s.p.a.", "bv", "b.v.", "nv", "pty", "plc", "jsc", "lp", "llp",
  "pte", "sdn", "bhd", "oy", "ab", "as", "a/s", "kft", "sp.", "z", "o.o.", "&", "and", "tnhh", "cp", "cty", "công", "ty"]);

function maskWord(word: string): string {
  const chars = Array.from(word);
  const first = chars.find((c) => /\p{L}|\p{N}/u.test(c));
  return first ? `${first}***` : word;
}

/** "Golden Nuts Trading GmbH" → "G*** N*** T*** GmbH". */
export function maskCompany(value: string | null | undefined): string | null {
  const text = (value ?? "").trim().replace(/\s+/g, " ");
  if (!text) return null;
  return text.split(" ").map((w) => LEGAL_FORMS.has(w.toLowerCase().replace(/,$/, "")) ? w : maskWord(w)).join(" ");
}

/** "John Smith" → "J*** S***". */
export function maskPersonName(value: string | null | undefined): string | null {
  const text = (value ?? "").trim().replace(/\s+/g, " ");
  return text ? text.split(" ").map(maskWord).join(" ") : null;
}

/** "www.hamburgfoods.de/contact" → "h***.de". */
export function maskHost(value: string | null | undefined): string | null {
  const host = (value ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#:\s]/)[0];
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 2) return null;
  return `${maskWord(parts[0])}.${parts[parts.length - 1]}`;
}

/** "john.smith@goldennuts.de" → "j***@g***.de". */
export function maskEmail(value: string | null | undefined): string | null {
  const [local, domain] = (value ?? "").trim().split("@");
  if (!local || !domain) return null;
  return `${maskWord(local)}@${maskHost(domain) ?? "***"}`;
}

/** "+49 30 1234 5678" → "+49 *** 78"; số không có dấu + → "*** 78". */
export function maskPhone(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  const digits = text.replace(/\D/g, "");
  if (digits.length < 6) return null;
  const code = text.startsWith("+") ? `+${digits.slice(0, 2)} ` : "";
  return `${code}*** ${digits.slice(-2)}`;
}

export type MaskedBuyer = { company: string | null; contact: string | null; email: string | null; phone: string | null };

/** Liên hệ người mua đã che, dùng trên thẻ bài. Không bao giờ trả giá trị gốc. */
export function maskedBuyerContact(contact: Record<string, unknown> | null | undefined): MaskedBuyer | null {
  const str = (value: unknown) => (typeof value === "string" ? value : "");
  const c = contact ?? {};
  const masked = { company: maskCompany(str(c.company)), contact: maskPersonName(str(c.contact_name)), email: maskEmail(str(c.email)), phone: maskPhone(str(c.phone)) };
  return Object.values(masked).some(Boolean) ? masked : null;
}

const escapeRe = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Che thông tin nhận diện người mua trong tiêu đề và mô tả bài (cả lúc soạn nháp lẫn lúc hiển thị):
 * email, link, số điện thoại, tên công ty và tên người được thay bằng bản che ***, không gạch bỏ.
 * Nhân viên vẫn đọc lại trước khi đăng (người mua có thể viết tên công ty theo cách khác).
 */
export function redactBoardText(text: string, identity: { company?: string | null; contactName?: string | null; website?: string | null } = {}): string {
  let out = text
    .replace(EMAIL, (m) => maskEmail(m) ?? "***")
    .replace(URL_LIKE, (m) => { const tail = /[.,;:!?)]+$/.exec(m)?.[0] ?? ""; return (maskHost(m.slice(0, m.length - tail.length)) ?? "***") + tail; })
    .replace(PHONE, (m) => maskPhone(m) ?? "***");
  const website = identity.website?.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  for (const [value, mask] of [[identity.company, maskCompany], [identity.contactName, maskPersonName], [website, maskHost]] as const) {
    const term = (value ?? "").trim();
    if (term.length < 3) continue;
    out = out.replace(new RegExp(escapeRe(term), "gi"), (m) => mask(m) ?? "***");
  }
  return out.trim();
}

const MT_BUCKETS: Array<[number, string]> = [[1, "Dưới 1"], [5, "1–5"], [20, "5–20"], [50, "20–50"], [100, "50–100"], [500, "100–500"]];

/** Số lượng theo khoảng để không lộ đơn hàng cụ thể (32 MT → "20–50 MT"). */
export function boardQuantityLabel(quantity: number | null | undefined, unit: string | null | undefined): string | null {
  if (!quantity || !(quantity > 0)) return null;
  const isKg = (unit ?? "").toLowerCase() === "kg";
  const mt = isKg ? quantity / 1000 : quantity;
  const bucket = MT_BUCKETS.find(([limit]) => mt < limit);
  const label = bucket ? bucket[1] : "Trên 500";
  return `${label} MT`;
}


/** Nhãn số lượng theo khoảng cho trang tiếng Anh: "Dưới 1 MT" → "Under 1 MT", "Trên 500 MT" → "Over 500 MT". */
export function boardQuantityLabelEn(label: string | null | undefined): string | null {
  if (!label) return null;
  const match = /^(Dưới|Trên) (\d+) MT$/.exec(label.trim());
  if (match) return `${match[1] === "Dưới" ? "Under" : "Over"} ${match[2]} MT`;
  return label.replace(/ MT$/, " MT");
}

/**
 * "Nhà nhập khẩu tại Germany"; thiếu loại hình thì "Người mua tại Germany". Tên nước luôn bằng tiếng Anh
 * (tên ngắn UAE, USA, UK), cả trên thẻ tiếng Việt (chủ dự án chốt 16/12/2026).
 */
export function boardBuyerLabel(businessType: string | null | undefined, country: string | null | undefined): string {
  const who = BUSINESS_VI[(businessType ?? "").trim()] ?? "Người mua";
  const where = countryShortEn(country);
  return where ? `${who} tại ${where}` : who;
}

/** Bản nháp ẩn danh từ RFQ; nhân viên sửa trước khi đăng. Không bao giờ chép liên hệ người mua. */
export function draftBoardPost(rfq: Rfq, categorySlug: string | null): Partial<RfqBoardPost> {
  const specs = (rfq.specs ?? {}) as Record<string, unknown>;
  const contact = (specs.buyer_contact ?? {}) as Record<string, unknown>;
  const str = (value: unknown) => (typeof value === "string" ? value : "");
  const identity = { company: str(contact.company), contactName: str(contact.contact_name), website: str(contact.website) };
  const title = redactBoardText(buyerProductTitle(rfq.product_text) || rfq.product_text, identity).slice(0, 200);
  const grade = str(specs.grade).trim();
  const packaging = str(specs.packaging).trim();
  // Tên sản phẩm ở dòng đầu đã là tiêu đề: không lặp lại trong mô tả.
  const lines = rfq.product_text.trim().replace(/\r\n/g, "\n").split("\n");
  const details = lines.length > 1 && redactBoardText(lines[0], identity).trim() === title ? lines.slice(1).join("\n").trim() : rfq.product_text.trim();
  const description = redactBoardText([
    details,
    grade && `Quy cách: ${grade}.`,
    packaging && `Đóng gói: ${packaging}.`,
  ].filter(Boolean).join("\n"), identity).slice(0, 2000);
  const price = specs.share_target_price === true && rfq.target_price
    ? `${rfq.target_price} ${rfq.target_price_currency ?? "USD"}/${str(specs.target_price_unit) || "kg"}`
    : null;
  const month = str(specs.shipment_month);
  return {
    buyer_label: boardBuyerLabel(str(contact.business_type), rfq.destination_country),
    title,
    description,
    category_slug: categorySlug,
    quantity_label: boardQuantityLabel(rfq.quantity, rfq.unit),
    // Tên chuẩn khi nhận ra; tên lạ (thành phố, gõ sai) giữ nguyên để nhân viên thấy và chọn lại nước.
    destination_country: canonicalCountryName(rfq.destination_country) ?? (rfq.destination_country?.trim().slice(0, 80) || null),
    incoterm: rfq.incoterm?.trim().slice(0, 20) || null,
    shipment_month: /^\d{4}-\d{2}$/.test(month) ? month : null,
    target_price_label: price,
    certifications: str(specs.certifications).trim().slice(0, 300) || null,
    frequency: rfq.frequency && rfq.frequency !== "One-time" ? FREQUENCY_VI[rfq.frequency] ?? rfq.frequency : null,
    destination_port: redactBoardText(str(specs.destination_port), identity).slice(0, 120) || null,
  };
}

/** "2027-03" → "Tháng 3/2027". */
export function boardMonthVi(value: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  return match ? `Tháng ${Number(match[2])}/${match[1]}` : null;
}

export function boardDaysLeft(expiresAt: string | null, now = Date.now()): number {
  if (!expiresAt) return 0;
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 86_400_000));
}

/**
 * Chặn lần cuối trước khi đăng: còn email, website, số điện thoại hay tên công ty/người liên hệ của
 * người mua trong nội dung công khai thì không cho đăng (nhân viên sửa xong mới đăng được).
 */
export function boardTextLeaks(texts: Array<string | null | undefined>, identity: { company?: string | null; contactName?: string | null; email?: string | null } = {}): boolean {
  // Email đã che ("a***@s***.com", đúng dạng maskEmail) không phải liên hệ thật: bỏ ra trước khi dò.
  const joined = texts.filter(Boolean).join("\n").replace(MASKED_EMAIL, " ");
  if (new RegExp(EMAIL.source, "i").test(joined) || new RegExp(PHONE.source).test(joined) || new RegExp(URL_LIKE.source, "i").test(joined)) return true;
  const lower = joined.toLowerCase();
  return [identity.company, identity.contactName, identity.email].some((value) => {
    const term = (value ?? "").trim().toLowerCase();
    return term.length >= 3 && lower.includes(term);
  });
}

/** Danh tính người mua lấy từ bản chụp liên hệ trong RFQ (chỉ dùng để kiểm, không bao giờ hiện). */
export function rfqBuyerIdentity(rfq: Pick<Rfq, "specs">) {
  const contact = ((rfq.specs ?? {}) as Record<string, unknown>).buyer_contact as Record<string, unknown> | undefined;
  const str = (value: unknown) => (typeof value === "string" ? value : null);
  return { company: str(contact?.company), contactName: str(contact?.contact_name), email: str(contact?.email), website: str(contact?.website) };
}

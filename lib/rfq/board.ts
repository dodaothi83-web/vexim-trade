import { canonicalCountryName } from "@/lib/countries";
import type { Rfq, RfqBoardPost } from "@/lib/types";
import { rfqChannel } from "@/lib/rfq/channel";
import { buyerProductTitle } from "@/lib/buyer/request-summary";

/**
 * Bảng "Yêu cầu mua hàng" (15/12/2026). Quy tắc chung, dùng ở CRM, cổng NCC và email:
 * - Chỉ RFQ chung (Vexim điều phối) mà người mua đã bật "đăng ẩn danh"; RFQ gửi thẳng NCC không bao giờ lên bảng.
 * - Bài đăng là bản sao đã ẩn danh do nhân viên duyệt. Không có tên công ty, người liên hệ, email,
 *   điện thoại, website, tệp đính kèm hay cảng cụ thể; số lượng hiện theo khoảng.
 * - Giá mục tiêu chỉ hiện khi người mua đã chia sẻ giá cho nhà cung cấp (specs.share_target_price).
 * - Thứ tự chỉ theo thời gian đăng. Gói dịch vụ và xác thực không ảnh hưởng.
 */
export const BOARD_POST_DAYS = 30;
const CLOSED_RFQ = new Set(["won", "lost", "spam"]);

export function rfqBoardOptIn(rfq: Pick<Rfq, "specs">): boolean {
  return rfq.specs?.board_opt_in === true;
}

/** RFQ được phép tạo bài đăng: RFQ chung, người mua đồng ý, chưa đóng, không nghi spam. */
export function rfqBoardEligible(rfq: Pick<Rfq, "specs" | "status" | "spam_score" | "source_page" | "source_product_id" | "preferred_supplier_ids">): boolean {
  return rfqChannel(rfq) === "sourcing" && rfqBoardOptIn(rfq) && !CLOSED_RFQ.has(rfq.status) && (rfq.spam_score ?? 0) < 40;
}

/** Bài đang mở: đã duyệt, chưa hết hạn, RFQ gốc chưa chốt/mất/spam. */
export function boardPostOpen(post: Pick<RfqBoardPost, "status" | "expires_at">, rfqStatus: string | null | undefined, now = Date.now()): boolean {
  if (post.status !== "published" || !post.expires_at) return false;
  if (rfqStatus && CLOSED_RFQ.has(rfqStatus)) return false;
  return Date.parse(post.expires_at) > now;
}

const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi;
const URL_LIKE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|co|de|uk|us|vn|eu|biz|info|shop|store)(?:\/\S*)?\b/gi;
const PHONE = /(?:\+|\b)\d[\d\s().-]{7,}\d\b/g;

/**
 * Gạch thông tin nhận diện người mua khỏi phần mô tả công khai. Chỉ là bước đầu: nhân viên vẫn
 * đọc lại trước khi đăng (người mua có thể viết tên công ty theo cách khác).
 */
export function redactBoardText(text: string, identity: { company?: string | null; contactName?: string | null; website?: string | null } = {}): string {
  let out = text.replace(EMAIL, "[đã ẩn]").replace(URL_LIKE, "[đã ẩn]").replace(PHONE, "[đã ẩn]");
  for (const value of [identity.company, identity.contactName, identity.website?.replace(/^https?:\/\//, "").replace(/\/.*$/, "")]) {
    const term = (value ?? "").trim();
    if (term.length < 3) continue;
    out = out.replace(new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "[đã ẩn]");
  }
  return out.replace(/(\[đã ẩn\][\s,;]*){2,}/g, "[đã ẩn] ").trim();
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

/** Tên nước tiếng Việt cho các thị trường hay gặp; nước khác giữ nguyên tên người mua gõ. */
export const COUNTRY_VI: Record<string, string> = {
  "united states": "Mỹ", us: "Mỹ", usa: "Mỹ", "united kingdom": "Anh", uk: "Anh", germany: "Đức", netherlands: "Hà Lan",
  france: "Pháp", italy: "Ý", spain: "Tây Ban Nha", poland: "Ba Lan", "united arab emirates": "UAE", "saudi arabia": "Ả Rập Xê Út",
  india: "Ấn Độ", japan: "Nhật Bản", "south korea": "Hàn Quốc", korea: "Hàn Quốc", china: "Trung Quốc", singapore: "Singapore",
  australia: "Úc", canada: "Canada", brazil: "Brazil", mexico: "Mexico", "south africa": "Nam Phi", eu: "EU", "middle east": "Trung Đông",
};
export function countryVi(country: string | null | undefined): string {
  const value = (country ?? "").trim();
  return COUNTRY_VI[value.toLowerCase()] ?? value;
}

const BUSINESS_VI: Record<string, string> = {
  "Importer / Distributor": "Nhà nhập khẩu",
  "Brand / Manufacturer": "Nhà sản xuất",
  Wholesaler: "Nhà bán buôn",
  Retailer: "Nhà bán lẻ",
  "Trading company": "Công ty thương mại",
};
export const FREQUENCY_VI: Record<string, string> = {
  "One-time": "Một lần", Monthly: "Hằng tháng", Quarterly: "Hằng quý", Spot: "Mua lẻ", Contract: "Hợp đồng dài hạn",
};

/** "Nhà nhập khẩu tại Đức"; thiếu loại hình thì "Người mua tại Đức". */
export function boardBuyerLabel(businessType: string | null | undefined, country: string | null | undefined): string {
  const who = BUSINESS_VI[(businessType ?? "").trim()] ?? "Người mua";
  const where = countryVi(country);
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
  const description = redactBoardText([
    rfq.product_text.trim(),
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
  const joined = texts.filter(Boolean).join("\n");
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

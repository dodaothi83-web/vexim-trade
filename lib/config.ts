/**
 * Đọc biến môi trường an toàn cho cả server lẫn client bundle.
 * Ở server: lấy từ process.env. Ở browser bundle: process.env không có giá trị
 * thật nên mọi thứ rơi về mặc định trong file này.
 */
const env: Record<string, string | undefined> =
  typeof process !== "undefined" && process.env ? process.env : {};

/** Thông tin công ty; email là hộp thư vận hành, contactEmail là liên hệ công khai trên website. */
export const COMPANY = {
  name: env.EMAIL_FROM_NAME?.trim() || "Vexim Trade",
  email: env.EMAIL_FROM?.trim() || "hello@veximtrade.com",
  website: env.COMPANY_WEBSITE?.trim() || "https://veximtrade.com",
  phone: env.COMPANY_PHONE?.trim() || "+84373685634",
  address:
    env.COMPANY_ADDRESS?.trim() ||
    "Số 25/6 Ngõ 51 Ngoạ Long, Tây Tựu, Hà Nội, Việt Nam",
  /** Địa chỉ hiển thị trong bản footer tiếng Anh; giữ tên riêng và số nhà theo bản gốc. */
  addressEn:
    env.COMPANY_ADDRESS_EN?.trim() ||
    "No. 25/6, Alley 51, Ngoạ Long, Tây Tựu, Hanoi, Vietnam",
  /**
   * Tên pháp nhân in hoa (VEXIM GLOBAL CO., LTD) — dùng ở chữ ký email, nơi buyer
   * cần đúng tên đăng ký chứ không phải thương hiệu "Vexim Trade". Đổi qua COMPANY_LEGAL_NAME.
   */
  legalName: env.COMPANY_LEGAL_NAME?.trim() || "VEXIM GLOBAL CO., LTD",
  /** Công ty mẹ vận hành Vexim Trade và có dịch vụ tư vấn tuân thủ xuất khẩu. Chỉ hiện để nhận diện, không bán chéo. */
  parentName: "Vexim Global",
  parentWebsite: "https://www.veximglobal.com",
  parentWebsiteLabel: "veximglobal.com",
  /** Email liên hệ công khai, gồm phản ánh, khiếu nại và yêu cầu về dữ liệu cá nhân. */
  contactEmail: env.COMPANY_CONTACT_EMAIL?.trim() || "contact@veximglobal.com",
  /** Người đại diện theo pháp luật, công khai trên trang thông tin chủ quản nền tảng */
  legalRepresentative: env.COMPANY_LEGAL_REPRESENTATIVE?.trim() || "Lương Văn Học",
  /** Người chịu trách nhiệm sàn giao dịch thương mại điện tử, công khai ở chân trang và trang chủ quản */
  platformResponsible: env.COMPANY_PLATFORM_RESPONSIBLE?.trim() || "Lương Văn Học",
  /** Ngày hiệu lực của quy chế hoạt động đang công khai trên website */
  platformRulesEffectiveDate: env.COMPANY_PLATFORM_RULES_EFFECTIVE_DATE?.trim() || "01/11/2026",
  /** Số điện thoại hiển thị có khoảng trắng ở chân trang; trường phone giữ dạng dùng cho tel: */
  phoneDisplay: env.COMPANY_PHONE_DISPLAY?.trim() || "+84 373 685 634",
  /** Số WhatsApp để người mua nhắn Vexim, dùng ở email và trang công khai (chủ sàn cung cấp 23/12/2026). */
  whatsappDisplay: "+84 865 334 593",
  whatsappUrl: "https://wa.me/84865334593",
  /** Mã số doanh nghiệp, đồng thời là mã số thuế của công ty */
  taxCode: env.COMPANY_TAX_CODE?.trim() || "0111040294",
  /** Ngày cấp đăng ký doanh nghiệp lần đầu */
  registrationDate: env.COMPANY_REGISTRATION_DATE?.trim() || "29/04/2025",
  tagline: "Vietnam Export Sourcing Partner",
  /**
   * Hồ sơ công khai của công ty, dùng cho `sameAs` trong schema Organization để
   * máy tìm kiếm/AI nối website với đúng thực thể. Chỉ khai URL công khai, tồn
   * tại thật (khớp các liên kết ở components/social-links.tsx).
   */
  socialProfiles: [
    "https://www.linkedin.com/company/vexim-global/",
    "https://www.facebook.com/profile.php?id=61568290953268",
  ] as const,
};

/** Kiểu thông tin công ty – dùng khi truyền từ server xuống client */
export type CompanyInfo = typeof COMPANY;

/**
 * Domain DÙNG CHUNG cho mọi địa chỉ gửi của hệ thống — phải là domain đã verify
 * trong Resend (Resend cho phép gửi từ bất kỳ local-part nào của domain đã verify,
 * không cần tạo mailbox). Mặc định MAIL_DOMAIN = domain của EMAIL_FROM; chỉ đặt
 * MAIL_DOMAIN khi muốn tách domain gửi khỏi địa chỉ chức năng.
 * Đây cũng là domain nhận thư (catch-all) của Resend Inbound: thư buyer trả lời
 * dung@veximtrade.com chảy về đúng webhook /api/webhooks/resend đang dùng.
 */
export const MAIL_DOMAIN: string = (
  env.MAIL_DOMAIN?.trim() ||
  COMPANY.email.split("@")[1]?.trim() ||
  "veximtrade.com"
)
  .replace(/^@/, "")
  .toLowerCase();

/** Địa chỉ chức năng (role address) – dùng cho thư hệ thống và thư NCC */
export const ROLE_ADDRESS = COMPANY.email;

/** Người gửi mặc định cho các email tự động không gắn với người cụ thể */
export const FROM_ADDRESS = `${COMPANY.name} <${COMPANY.email}>`;

/** Tách "Tên <a@b>" hoặc "a@b" thành local-part + domain, đã viết thường. */
function splitAddress(input: string): { local: string; domain: string } {
  const angle = input.match(/<([^>]+)>/);
  const bare = (angle ? angle[1] : input).trim().toLowerCase();
  const [local = "", domain = ""] = bare.split("@");
  return { local: local.replace(/[^a-z0-9._-]/g, ""), domain: domain.trim() };
}

/**
 * Địa chỉ gửi cho **thư dịch vụ tự động** gửi nhà cung cấp: nhắc hoàn thiện hồ sơ,
 * quyết định duyệt/trả hồ sơ, chứng nhận sắp hết hạn.
 *
 * Vì sao không dùng hộp thư bán hàng: địa chỉ dạng `sales@` bị bộ lọc xếp vào nhóm
 * hộp thư đại trà/quảng cáo, nên thư dễ rơi vào tab Quảng cáo. `hello@` đọc như thư
 * từ bộ phận vận hành và không gắn với việc chào hàng.
 *
 * Chỉ nhận local-part của MAIL_DOMAIN; đặt domain khác (chưa verify trong Resend)
 * sẽ bị bỏ qua để không làm hỏng việc gửi. Đổi qua `EMAIL_SERVICE_FROM`.
 */
export const SERVICE_ADDRESS: string = (() => {
  const raw = env.EMAIL_SERVICE_FROM?.trim() || "hello";
  const parsed = splitAddress(raw);
  const local = parsed.local || "hello";
  return `${local}@${parsed.domain && parsed.domain === MAIL_DOMAIN ? parsed.domain : MAIL_DOMAIN}`;
})();

/** Header From đầy đủ cho thư dịch vụ tự động, ví dụ `Vexim Trade <hello@veximtrade.com>` */
export const SERVICE_FROM_ADDRESS = `${COMPANY.name} <${SERVICE_ADDRESS}>`;

export function resendConfigured(): boolean {
  return Boolean(env.RESEND_API_KEY);
}

/** Khi chưa có RESEND_API_KEY thì không gửi thật, chỉ ghi log để xem trước */
export function emailMode(): "resend" | "local" {
  return resendConfigured() ? "resend" : "local";
}

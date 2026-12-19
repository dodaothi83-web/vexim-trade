import brandColors from "@/lib/brand/colors.json";
import { COMPANY, type CompanyInfo } from "@/lib/config";

export interface EmailPayload {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(input: string | null | undefined): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function money(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "N/A";
  return `USD ${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

const BRAND = brandColors.primary;
const INK = brandColors.text;
const MUTED = brandColors.muted;
const LINE = brandColors.border;
const SOFT = brandColors.surface;

/** Khung email THƯƠNG HIỆU cho email TỰ ĐỘNG (cập nhật tiến độ, thông báo hệ thống):
 *  banner + card + một footer duy nhất ở cuối card. */
export function wrapEmailShell(opts: {
  title: string;
  body: string;
  preheader?: string;
  /** Cho phép truyền thông tin công ty từ server xuống (bản xem trước ở client) */
  company?: CompanyInfo;
}): string {
  const brand = opts.company ?? COMPANY;
  const footer = `${escapeHtml(brand.name)} | ${escapeHtml(brand.address)}<br/>
    ${escapeHtml(brand.phone)} | <a href="${escapeHtml(brand.website)}" style="color:${BRAND};text-decoration:none;">${escapeHtml(brand.website)}</a><br/>
    ${escapeHtml(brand.parentName)} | <a href="${escapeHtml(brand.parentWebsite)}" style="color:${BRAND};text-decoration:none;">${escapeHtml(brand.parentWebsiteLabel)}</a>`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(opts.title)}</title>
  </head>
  <body style="margin:0;padding:0;background:${brandColors.surface};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader ?? opts.title)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${brandColors.surface};padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="620" cellpadding="0" cellspacing="0" style="width:100%;max-width:620px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid ${LINE};">
            <tr>
              <td style="background:${BRAND};padding:20px 28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="color:#ffffff;font-size:20px;font-weight:800;letter-spacing:.4px;">${escapeHtml(brand.name.toUpperCase())}</td>
                    <td align="right" style="color:${brandColors.selected};font-size:12px;">${escapeHtml(brand.tagline)}</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr><td style="padding:28px;" class="vxt-body"><div class="vxt-inner">${opts.body}</div></td></tr>
            <tr>
              <td style="background:${SOFT};padding:20px 28px;border-top:1px solid ${LINE};font-size:12px;color:${MUTED};line-height:18px;">${footer}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/**
 * Khung email TRƠN cho email đội ngũ tự soạn: nền trắng, không banner thương hiệu,
 * không khung card, không footer lặp — nhìn như email trao đổi 1:1 thông thường.
 * Nội dung chảy từ lề trái, trọn chiều ngang khung đọc (KHÔNG bọc giữa màn hình
 * như newsletter — trên màn hình rộng cột căn giữa trông rất lạ).
 * Không dùng table-layout/banner/ảnh/link theo dõi: càng ít dấu vết "email marketing"
 * thì càng ít cơ hội bị xếp vào tab Quảng cáo.
 * Nhận diện thương hiệu nằm trong chữ ký ở cuối nội dung (xem lib/email/signature.ts).
 * Vẫn giữ marker `vxt-inner` để unwrapEmailShell tách lại nội dung khi mở nháp/trả lời.
 */
export function wrapPlainEmail(opts: {
  title: string;
  body: string;
  preheader?: string;
}): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(opts.title)}</title>
  </head>
  <body style="margin:0;padding:0;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:${INK};">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader ?? opts.title)}</div>
    <div class="vxt-body"><div class="vxt-inner">${opts.body}</div></div>
  </body>
</html>`;
}

export function summaryTable(rows: { label: string; value: string }[], header: string, labelWidth = "42%"): string {
  const body = rows
    .filter((r) => r.value && !["—", "N/A", "Chưa có"].includes(r.value)) // copy-allow: "—" chỉ để ẩn placeholder cũ
    .map(
      (r) => `<tr>
        <td style="padding:9px 12px;border-bottom:1px solid ${LINE};color:${MUTED};font-size:13px;width:${labelWidth};">${escapeHtml(r.label)}</td>
        <td style="padding:9px 12px;border-bottom:1px solid ${LINE};color:${INK};font-size:13px;font-weight:600;">${escapeHtml(r.value)}</td>
      </tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:10px;overflow:hidden;">
    <tr><td style="background:${SOFT};padding:10px 12px;font-size:12px;font-weight:700;color:${INK};letter-spacing:.4px;">${escapeHtml(header)}</td></tr>
    <tr><td style="padding:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${body}</table></td></tr>
  </table>`;
}

/**
 * Thêm lề MÔ PHỎNG khung đọc của client email cho các iframe xem trước TRONG APP.
 * HTML gửi đi cố ý không có padding (Gmail/Outlook/Apple Mail tự thêm lề của chúng);
 * iframe trần trong app không có lề đó nên chữ dính mép khung — chỉ bản xem trước
 * trong app được thêm lề, tệp tải xuống và email gửi đi giữ nguyên.
 */
export function withPreviewPadding(html: string): string {
  const style = '<style data-vxt-preview>body{padding:14px 20px !important;}</style>';
  if (html.includes("</head>")) return html.replace("</head>", `${style}</head>`);
  return `${style}${html}`;
}

/** Lấy lại phần nội dung bên trong khung email (dùng khi mở bản nháp / trả lời) */
export function unwrapEmailShell(html: string): string {
  // Khung thương hiệu kết thúc bằng </div></td>, khung trơn bằng </div></div></body>
  const m = html.match(/<div class="vxt-inner">([\s\S]*)<\/div>(?:<\/td>|<\/div>\s*<\/body>)/);
  return m ? m[1] : html;
}

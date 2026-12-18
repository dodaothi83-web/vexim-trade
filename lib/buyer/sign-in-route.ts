/**
 * Trang đăng nhập người mua /buyer/sign-in: bản dựng sẵn (tĩnh) cho lượt vào thông thường, hằng số
 * dùng chung cho middleware.ts và route app/(auth)/buyer/sign-in/render/[lang].
 *
 * Vì sao: trang từng là force-dynamic vì đọc cookie ngôn ngữ, phiên người mua và `searchParams`,
 * nên mỗi lượt mở đều chờ máy chủ dựng lại (Vercel báo MISS, Cache-Control no-store). Phần khung
 * (ảnh, chữ, form trống) giống nhau với mọi người, nên middleware viết lại (URL trên trình duyệt
 * KHÔNG đổi) sang bản dựng sẵn theo ngôn ngữ:
 *
 *  - Ngôn ngữ: `?lang=vi|en` nếu có, không thì cookie `vexim_locale`, không thì tiếng Anh. Đi vào
 *    đường dẫn để mỗi ngôn ngữ một bản cache.
 *  - `?next=` (đích quay lại) KHÔNG đổi khung trang: form và tab đọc nó từ URL trình duyệt sau khi
 *    tải, nên lượt vào từ "lưu sản phẩm", "tải PDF", "gửi RFQ" vẫn nhận bản dựng sẵn.
 *  - Có cookie phiên người mua (`vxt_buyer`): giữ bản động, vì trang động tự xác minh phiên và
 *    đưa người đã đăng nhập đi tiếp. Middleware không tự xác minh: cookie hỏng chỉ tốn một lượt
 *    dựng động, không bao giờ làm ai bị kẹt.
 *  - `?error=` (link trong thư hỏng/hết hạn) và `?oauth=` (lỗi Google): giữ bản động để hiện câu lỗi.
 *
 * Gõ thẳng /buyer/sign-in/render/<lang> sẽ được middleware chuyển về /buyer/sign-in(?lang=vi).
 * Không import "server-only" hay node: chạy được trong middleware (Edge).
 */
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/i18n/config";

export const BUYER_SIGN_IN_PATH = "/buyer/sign-in";
export const BUYER_SIGN_IN_RENDER_PATH = `${BUYER_SIGN_IN_PATH}/render`;
export const BUYER_SIGN_IN_RENDER_LANGS = ["en", "vi"] as const satisfies readonly Locale[];

/** Tham số làm đổi nội dung trang dựng phía máy chủ (xem app/(auth)/buyer/sign-in/page.tsx). */
export const BUYER_SIGN_IN_CONTENT_PARAMS = ["error", "oauth"] as const;

export function buyerSignInRenderPath(locale: Locale): string {
  return `${BUYER_SIGN_IN_RENDER_PATH}/${locale}`;
}

/** Đường dẫn bản dựng sẵn cho một lượt xem /buyer/sign-in; null khi cần bản động. */
export function buyerSignInRenderTarget(input: {
  pathname: string;
  method: string;
  search: URLSearchParams;
  /** Cookie ngôn ngữ của request (đã tính cả `?lang` vừa ghi, nếu có). */
  localeCookie: string | undefined;
  /** Giá trị cookie phiên người mua; rỗng coi như không có (đăng xuất ghi chuỗi rỗng). */
  buyerSession: string | undefined;
}): string | null {
  if (input.method !== "GET" && input.method !== "HEAD") return null;
  if (input.pathname !== BUYER_SIGN_IN_PATH && input.pathname !== `${BUYER_SIGN_IN_PATH}/`) return null;
  if (input.buyerSession) return null;
  if (BUYER_SIGN_IN_CONTENT_PARAMS.some((key) => input.search.get(key)?.trim())) return null;
  const lang = input.search.get("lang");
  const locale: Locale = isLocale(lang) ? lang : isLocale(input.localeCookie) ? input.localeCookie : DEFAULT_LOCALE;
  return buyerSignInRenderPath(locale);
}

/** URL công khai để chuyển hướng khi ai đó gõ thẳng route nội bộ; null nếu không phải route đó. */
export function publicBuyerSignInUrlFor(pathname: string): string | null {
  if (pathname !== BUYER_SIGN_IN_RENDER_PATH && !pathname.startsWith(`${BUYER_SIGN_IN_RENDER_PATH}/`)) return null;
  const vi = `${BUYER_SIGN_IN_RENDER_PATH}/vi`;
  return pathname === vi || pathname.startsWith(`${vi}/`) ? `${BUYER_SIGN_IN_PATH}?lang=vi` : BUYER_SIGN_IN_PATH;
}

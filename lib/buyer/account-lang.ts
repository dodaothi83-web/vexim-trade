/**
 * Ngôn ngữ của khu vực tài khoản người mua (và trang đăng nhập dẫn vào đó).
 *
 * Website công khai đổi ngôn ngữ bằng `?lang=vi` trên URL (header, thanh menu dưới, rail đều đọc
 * URL). Còn các trang tài khoản render phía máy chủ đọc cookie `vexim_locale`. Hai nguồn lệch nhau
 * nên `/buyer/account?lang=vi` từng hiện toàn tiếng Anh. Middleware dùng file này để nối hai nguồn:
 *
 *  - URL có `?lang=vi|en` (trên tài khoản người mua và trang đăng nhập): ghi lại vào cookie, và
 *    dùng ngay cho lượt render này.
 *  - Trang tài khoản người mua không có `?lang` mà cookie là `vi`: chuyển hướng thêm `?lang=vi`,
 *    để header và menu (đọc URL) nói cùng ngôn ngữ với nội dung (đọc cookie).
 *
 * Không import "server-only" hay node: chạy được trong middleware (Edge).
 */
import { LOCALE_COOKIE, isLocale, type Locale } from "@/lib/i18n/config";

/** Trang tài khoản người mua: ngôn ngữ phải hiện trên URL. */
const ACCOUNT_PATH_RE = /^\/buyer\/account(?:\/|$)/;
/** Trang nhận `?lang` để ghi cookie: tài khoản người mua, đăng nhập người mua, cửa chọn loại tài khoản. */
const LANG_SYNC_PATH_RE = /^\/(?:buyer|sign-in)(?:\/|$)/;

export function isBuyerAccountPath(pathname: string): boolean {
  return ACCOUNT_PATH_RE.test(pathname);
}

export type BuyerLangStep =
  | { kind: "none" }
  /** Ghi `locale` vào cookie (phản hồi) và cho lượt render này đọc luôn. */
  | { kind: "persist"; locale: Locale }
  /** Chuyển hướng tới cùng trang có thêm `?lang=vi`. */
  | { kind: "redirect"; search: string };

export function buyerLangStep(input: { pathname: string; method: string; search: URLSearchParams; cookie: string | undefined }): BuyerLangStep {
  if (!LANG_SYNC_PATH_RE.test(input.pathname)) return { kind: "none" };
  const lang = input.search.get("lang");
  if (isLocale(lang)) return lang === input.cookie ? { kind: "none" } : { kind: "persist", locale: lang };
  // Chỉ lượt xem (GET/HEAD): Server Action (POST) phải chạy đúng route, không bị chuyển hướng.
  if (input.method !== "GET" && input.method !== "HEAD") return { kind: "none" };
  if (!isBuyerAccountPath(input.pathname) || input.cookie !== "vi") return { kind: "none" };
  const search = new URLSearchParams(input.search);
  search.set("lang", "vi");
  return { kind: "redirect", search: `?${search.toString()}` };
}

/** Cookie ngôn ngữ một năm, giống công tắc ngôn ngữ ở trang đăng nhập (components/locale-switch.tsx). */
export const BUYER_LANG_COOKIE = { name: LOCALE_COOKIE, maxAge: 31536000, path: "/", sameSite: "lax" as const };

/**
 * Link từ trang công khai vào tài khoản/đăng nhập: luôn ghi rõ `?lang=` theo ngôn ngữ đang xem.
 * Ghi cả `en`: người đang xem bản tiếng Anh mà cookie còn `vi` (từng chọn trước đó) vẫn vào bản
 * tiếng Anh, không bị đổi ngôn ngữ giữa chừng.
 */
export function withBuyerLang(href: string, lang: string | null | undefined): string {
  const locale = lang === "vi" ? "vi" : "en";
  const hash = href.indexOf("#");
  const base = hash === -1 ? href : href.slice(0, hash);
  const tail = hash === -1 ? "" : href.slice(hash);
  if (/[?&]lang=/.test(base)) return href;
  return `${base}${base.includes("?") ? "&" : "?"}lang=${locale}${tail}`;
}

/**
 * Link giữa các trang tài khoản: tiếng Việt thì mang `?lang=vi` (không thì middleware phải chuyển
 * hướng thêm một lượt mỗi lần đổi tab); tiếng Anh giữ link gốc vì cookie đã là `en`.
 */
export function accountLink(href: string, locale: string | null | undefined): string {
  return locale === "vi" ? withBuyerLang(href, "vi") : href;
}

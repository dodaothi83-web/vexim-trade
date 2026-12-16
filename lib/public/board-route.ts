/**
 * Trang công khai /buying-requests: bản dựng sẵn (ISR) theo ngôn ngữ, hằng số dùng chung cho
 * middleware.ts, route app/(public)/buying-requests/render/[lang] và các component đọc pathname.
 *
 * Vì sao: trang đọc `searchParams` (?lang=, ?cat=) nên trước đây phải render động mỗi lượt xem
 * (máy chủ dựng lại HTML và tra CSDL). Middleware giờ viết lại (rewrite, URL trên trình duyệt KHÔNG đổi):
 *
 *   /buying-requests          → /buying-requests/render/en
 *   /buying-requests?lang=vi  → /buying-requests/render/vi
 *
 * Hai bản này được CDN trả ngay, làm mới mỗi 5 phút (số suất còn lại, số ngày còn lại) và ngay khi
 * bài hoặc suất thay đổi (lib/public/revalidate-board.ts). Lọc ngành hàng (?cat=) vẫn đi bản động:
 * các URL đó không cho lập chỉ mục và ít lượt xem. URL công khai, canonical và hreflang giữ nguyên.
 *
 * Gõ thẳng /buying-requests/render/... sẽ được middleware chuyển về URL công khai tương ứng.
 */
export const BOARD_PUBLIC_PATH = "/buying-requests";
export const BOARD_RENDER_PREFIX = `${BOARD_PUBLIC_PATH}/render`;
export const BOARD_RENDER_LANGS = ["en", "vi"] as const;
export type BoardRenderLang = (typeof BOARD_RENDER_LANGS)[number];

export function boardRenderPath(lang: BoardRenderLang): string {
  return `${BOARD_RENDER_PREFIX}/${lang}`;
}

/**
 * Đường dẫn bản dựng sẵn cho một lượt xem /buying-requests; null khi cần bản động (đang lọc ngành hàng
 * hoặc không phải trang này). Tham số khác (utm_*, gclid…) không đổi nội dung nên vẫn nhận bản dựng sẵn.
 */
export function boardRenderTarget(pathname: string, params: URLSearchParams): string | null {
  if (pathname !== BOARD_PUBLIC_PATH && pathname !== `${BOARD_PUBLIC_PATH}/`) return null;
  if (params.get("cat")?.trim()) return null;
  return boardRenderPath(params.get("lang") === "vi" ? "vi" : "en");
}

/** Pathname công khai của route nội bộ /buying-requests/render/...; null nếu không phải route đó. */
export function publicBoardPathFor(pathname: string): string | null {
  if (pathname !== BOARD_RENDER_PREFIX && !pathname.startsWith(`${BOARD_RENDER_PREFIX}/`)) return null;
  return BOARD_PUBLIC_PATH;
}

/** URL công khai (kèm ?lang=vi) để chuyển hướng khi ai đó gõ thẳng route nội bộ. */
export function publicBoardUrlFor(pathname: string): string | null {
  if (publicBoardPathFor(pathname) === null) return null;
  return pathname.replace(/\/$/, "") === boardRenderPath("vi") ? `${BOARD_PUBLIC_PATH}?lang=vi` : BOARD_PUBLIC_PATH;
}

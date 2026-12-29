/**
 * Trang công khai nội dung tĩnh có hai ngôn ngữ (?lang=vi): bản dựng sẵn theo ngôn ngữ, hằng số dùng chung
 * cho middleware.ts, các route <trang>/render/[lang] và component đọc pathname.
 *
 * Vì sao: đọc `searchParams` để biết ngôn ngữ thì trang phải render động mỗi lượt xem; không đọc thì
 * ?lang=vi nhận nhầm bản tiếng Anh. Middleware viết lại (URL trên trình duyệt KHÔNG đổi):
 *
 *   /for-suppliers          → /for-suppliers/render/en
 *   /for-suppliers?lang=vi  → /for-suppliers/render/vi
 *
 * Gõ thẳng /<trang>/render/... sẽ được middleware chuyển về URL công khai tương ứng.
 */
export const LANG_PAGES = ["/for-suppliers", "/for-suppliers/plans", "/about", "/how-we-verify", "/pricing"] as const;
export const LANG_PAGE_LANGS = ["en", "vi"] as const;
export type LangPageLang = (typeof LANG_PAGE_LANGS)[number];

const RENDER = "/render";

function pageOf(pathname: string): string | null {
  const clean = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  return (LANG_PAGES as readonly string[]).includes(clean) ? clean : null;
}

/** Đường dẫn bản dựng sẵn của một trang theo ngôn ngữ, dùng cho cả rewrite lẫn revalidatePath. */
export function langPageRenderPath(page: (typeof LANG_PAGES)[number], lang: LangPageLang): string {
  return `${page}${RENDER}/${lang}`;
}

/** Đường dẫn bản dựng sẵn cho một lượt xem; null nếu không phải trang song ngữ tĩnh. Query khác bị bỏ qua. */
export function langPageRenderTarget(pathname: string, params: URLSearchParams): string | null {
  const page = pageOf(pathname);
  return page ? `${page}${RENDER}/${params.get("lang") === "vi" ? "vi" : "en"}` : null;
}

function renderParts(pathname: string): { page: string; lang: string | null } | null {
  for (const page of LANG_PAGES) {
    const prefix = `${page}${RENDER}`;
    if (pathname === prefix || pathname === `${prefix}/`) return { page, lang: null };
    if (pathname.startsWith(`${prefix}/`)) return { page, lang: pathname.slice(prefix.length + 1).replace(/\/$/, "") };
  }
  return null;
}

/** Pathname công khai của route nội bộ; null nếu không phải route đó. */
export function publicLangPagePathFor(pathname: string): string | null {
  return renderParts(pathname)?.page ?? null;
}

/** URL công khai (kèm ?lang=vi) để chuyển hướng khi ai đó gõ thẳng route nội bộ. */
export function publicLangPageUrlFor(pathname: string): string | null {
  const parts = renderParts(pathname);
  if (!parts) return null;
  return parts.lang === "vi" ? `${parts.page}?lang=vi` : parts.page;
}

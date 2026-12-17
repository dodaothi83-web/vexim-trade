/**
 * Trang hồ sơ nhà cung cấp /suppliers/<slug>: bản tiếng Việt dựng sẵn (ISR), hằng số dùng chung cho
 * middleware.ts, route app/(public)/suppliers/supplier-render/vi/[slug] và component đọc pathname.
 *
 * Vì sao: trang dựng sẵn không đọc `searchParams`, nên ?lang=vi trước đây nhận bản tiếng Anh.
 * Middleware viết lại (URL trên trình duyệt KHÔNG đổi):
 *
 *   /suppliers/<slug>?lang=vi  → /suppliers/supplier-render/vi/<slug>
 *
 * Bản tiếng Anh giữ route cũ /suppliers/<slug>. Gõ thẳng route nội bộ sẽ được chuyển về URL công khai.
 * Vì vậy "supplier-render" không được dùng làm slug nhà cung cấp.
 */
export const SUPPLIER_RENDER_SEGMENT = "supplier-render";
export const SUPPLIER_RENDER_PREFIX = `/suppliers/${SUPPLIER_RENDER_SEGMENT}`;

const PUBLIC_SUPPLIER_PATH = /^\/suppliers\/([^/]+)\/?$/;
const RENDER_SUPPLIER_PATH = /^\/suppliers\/supplier-render\/vi\/([^/]+)\/?$/;

export function supplierRenderPath(slug: string): string {
  return `${SUPPLIER_RENDER_PREFIX}/vi/${slug}`;
}

/** Đường dẫn bản tiếng Việt dựng sẵn; null khi lượt xem không phải trang hồ sơ tiếng Việt. */
export function supplierRenderTarget(pathname: string, params: URLSearchParams): string | null {
  if (params.get("lang") !== "vi") return null;
  const match = PUBLIC_SUPPLIER_PATH.exec(pathname);
  if (!match || match[1] === SUPPLIER_RENDER_SEGMENT) return null;
  return supplierRenderPath(match[1]);
}

/** Pathname công khai của route nội bộ; null nếu không phải route đó. */
export function publicSupplierPathFor(pathname: string): string | null {
  if (pathname !== SUPPLIER_RENDER_PREFIX && !pathname.startsWith(`${SUPPLIER_RENDER_PREFIX}/`)) return null;
  const match = RENDER_SUPPLIER_PATH.exec(pathname);
  return match ? `/suppliers/${match[1]}` : "/";
}

/** URL công khai (kèm ?lang=vi) để chuyển hướng khi ai đó gõ thẳng route nội bộ. */
export function publicSupplierUrlFor(pathname: string): string | null {
  const path = publicSupplierPathFor(pathname);
  if (path === null) return null;
  return RENDER_SUPPLIER_PATH.test(pathname) ? `${path}?lang=vi` : path;
}

/**
 * Trang chi tiết sản phẩm: bản tĩnh (ISR) cho khách và bản động cho người có phiên đăng nhập
 * nội bộ (nhân viên / nhà cung cấp) — hằng số dùng chung cho middleware.ts, route
 * app/(public)/staff-product-view và các component đọc pathname.
 *
 * Vì sao: /products/[slug]/[productId] từng là force-dynamic (đọc cookie ngôn ngữ + phiên),
 * nên mỗi lượt xem đều chờ máy chủ dựng lại trang và tra Supabase. Giờ trang được dựng một lần
 * rồi phục vụ từ CDN (làm mới mỗi giờ; sửa sản phẩm thì trang đó làm mới ngay, xem
 * revalidateProductEdit trong lib/public/revalidate-public.ts). Người có cookie phiên hợp lệ được middleware viết lại (URL không đổi) sang
 * /staff-product-view/... — render động như trước: xem trước danh mục chưa công khai, không đếm
 * lượt xem của chính mình. Gõ thẳng /staff-product-view/... sẽ được chuyển về URL công khai.
 */
export const STAFF_PRODUCT_VIEW_PREFIX = "/staff-product-view";

const PUBLIC_PRODUCT_PATH = /^\/products\/([^/]+)\/([^/]+)\/?$/;
const STAFF_PRODUCT_PATH = /^\/staff-product-view\/([^/]+)\/([^/]+)\/?$/;

/** /products/<slug>/<id> → /staff-product-view/<slug>/<id>; null nếu không phải trang chi tiết. */
export function staffProductViewPath(pathname: string): string | null {
  const match = PUBLIC_PRODUCT_PATH.exec(pathname);
  return match ? `${STAFF_PRODUCT_VIEW_PREFIX}/${match[1]}/${match[2]}` : null;
}

/** URL công khai của route nội bộ /staff-product-view/...; null nếu không phải route đó. */
export function publicProductUrlFor(pathname: string): string | null {
  if (pathname !== STAFF_PRODUCT_VIEW_PREFIX && !pathname.startsWith(`${STAFF_PRODUCT_VIEW_PREFIX}/`)) return null;
  const match = STAFF_PRODUCT_PATH.exec(pathname);
  return match ? `/products/${match[1]}/${match[2]}` : "/products";
}

/** Bản dựng sẵn tiếng Việt: /products/<slug>/<id>?lang=vi được viết lại (URL không đổi) sang đây. */
export const PRODUCT_RENDER_VI_PREFIX = "/products/product-render/vi";
const PRODUCT_RENDER_PATH = /^\/products\/product-render\/vi\/([^/]+)\/([^/]+)\/?$/;

export function productRenderPath(slug: string, productId: string): string {
  return `${PRODUCT_RENDER_VI_PREFIX}/${slug}/${productId}`;
}

/** Đích viết lại cho khách xem ?lang=vi; null nếu không phải trang chi tiết hoặc không phải tiếng Việt. */
export function productRenderTarget(pathname: string, params: URLSearchParams): string | null {
  if (params.get("lang") !== "vi" || pathname.startsWith("/products/product-render")) return null;
  const match = PUBLIC_PRODUCT_PATH.exec(pathname);
  if (!match || match[1] === "category-render") return null;
  return productRenderPath(match[1], match[2]);
}

/** Pathname công khai của bản dựng sẵn tiếng Việt; null nếu không phải route đó. */
export function publicProductRenderPathFor(pathname: string): string | null {
  if (pathname !== "/products/product-render" && !pathname.startsWith("/products/product-render/")) return null;
  const match = PRODUCT_RENDER_PATH.exec(pathname);
  return match ? `/products/${match[1]}/${match[2]}` : "/products";
}

/** URL công khai (kèm ?lang=vi) để chuyển hướng khi ai đó gõ thẳng route nội bộ tiếng Việt. */
export function publicProductRenderUrlFor(pathname: string): string | null {
  const path = publicProductRenderPathFor(pathname);
  if (!path) return null;
  return path === "/products" ? path : `${path}?lang=vi`;
}

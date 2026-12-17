import "server-only";

import { cache } from "react";

import type { ProductLang } from "@/lib/i18n/product-page";

/**
 * Cờ theo từng request: trang sản phẩm đang render cho bản động dành cho người có phiên
 * (app/(public)/staff-product-view, xem lib/public/product-route.ts) hay bản tĩnh cho khách.
 *
 * Bản tĩnh tuyệt đối không được đọc cookie/phiên (đọc là Next.js buộc render động, mất cache
 * CDN), nên trang chỉ gọi getSession() khi cờ này bật. React cache() giữ một object riêng cho
 * mỗi request và dùng chung giữa generateMetadata với trang, nên route nội bộ chỉ cần bật cờ
 * trước khi gọi lại đúng component của app/(public)/products/[slug]/[productId]/page.tsx.
 */
const viewState = cache((): { staff: boolean; lang: ProductLang } => ({ staff: false, lang: "en" }));

export function enableStaffProductView(): void {
  viewState().staff = true;
}

export function isStaffProductView(): boolean {
  return viewState().staff;
}

/**
 * Ngôn ngữ của lượt render: bản tĩnh tiếng Anh mặc định; route dựng sẵn tiếng Việt
 * (app/(public)/products/product-render/vi) và bản động cho người có phiên (đọc ?lang=vi) bật trước khi
 * gọi lại component trang. Trang không tự đọc searchParams, nên bản tĩnh vẫn dựng sẵn được.
 */
export function setProductViewLang(lang: ProductLang): void {
  viewState().lang = lang;
}

export function productViewLang(): ProductLang {
  return viewState().lang;
}

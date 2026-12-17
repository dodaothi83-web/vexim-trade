import type { Metadata } from "next";

import { productLang } from "@/lib/i18n/product-page";
import { enableStaffProductView, setProductViewLang } from "@/lib/public/product-staff-view";
import PublicProductDetail, { generateMetadata as generateProductMetadata } from "../../../products/[slug]/[productId]/page";

/**
 * Bản ĐỘNG của trang chi tiết sản phẩm cho người có cookie phiên hợp lệ (nhân viên / nhà cung
 * cấp). Không ai thấy URL này: middleware.ts viết lại /products/<slug>/<id> sang đây khi có phiên
 * (xem lib/public/product-route.ts). Dùng CHUNG mã với trang công khai, chỉ bật cờ để trang được
 * đọc phiên: xem trước danh mục chưa công khai và không đếm lượt xem của chính mình.
 * Bản này render động nên đọc thẳng ?lang=vi.
 */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; productId: string }>; searchParams: Promise<{ lang?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  enableStaffProductView();
  setProductViewLang(productLang((await searchParams)?.lang));
  return generateProductMetadata({ params });
}

export default async function StaffProductDetail({ params, searchParams }: Props) {
  enableStaffProductView();
  setProductViewLang(productLang((await searchParams)?.lang));
  return <PublicProductDetail params={params} />;
}

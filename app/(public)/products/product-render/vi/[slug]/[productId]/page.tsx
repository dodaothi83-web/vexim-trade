import type { Metadata } from "next";

import { setProductViewLang } from "@/lib/public/product-staff-view";
import PublicProductDetail, { generateMetadata as generateProductMetadata } from "../../../../[slug]/[productId]/page";

/**
 * Bản dựng sẵn (ISR) tiếng Việt của trang chi tiết sản phẩm. Không ai thấy URL này: middleware.ts
 * viết lại /products/<slug>/<id>?lang=vi sang đây cho khách (xem lib/public/product-route.ts).
 * Dùng CHUNG mã với trang tiếng Anh, chỉ bật cờ ngôn ngữ; sửa sản phẩm thì thẻ trang
 * (tagProductPage) làm mới cả hai bản.
 */
// 1 giờ, khớp trang tiếng Anh.
export const revalidate = 3600;

/** Không dựng trước lúc build; trang được dựng ở lượt xem đầu rồi cache. */
export function generateStaticParams(): Array<{ slug: string; productId: string }> {
  return [];
}

type Props = { params: Promise<{ slug: string; productId: string }> };

export async function generateMetadata(props: Props): Promise<Metadata> {
  setProductViewLang("vi");
  return generateProductMetadata(props);
}

export default async function VietnameseProductDetail(props: Props) {
  setProductViewLang("vi");
  return <PublicProductDetail {...props} />;
}

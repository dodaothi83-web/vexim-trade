import "server-only";

import { unstable_cache } from "next/cache";

import type { HomeFeedProduct } from "@/components/home-product-feed";
import { listPublicCategoryProducts, loadPublicProductCatalogSnapshot } from "@/lib/public/product-catalog";

/**
 * Sản phẩm công khai của một danh mục, cache dùng chung cho mọi người xem (khối "Sản phẩm cùng
 * ngành hàng" ở tài khoản người mua).
 *
 * Vì sao: trang tài khoản render riêng cho từng người mua (không cache được cả trang), nên trước
 * đây mỗi lần đổi tab lại đọc ảnh và chứng nhận của mọi sản phẩm trong các danh mục từ cơ sở dữ
 * liệu. Danh sách này là dữ liệu công khai, giống nhau với mọi người, nên cache được; phần riêng
 * (bỏ sản phẩm đã lưu, lọc theo ngành đã lưu) vẫn làm sau, theo từng người, ở buyerRecommendations().
 *
 * Giữ tối đa MAX sản phẩm đầu danh sách: đủ để còn 10 gợi ý kể cả khi người mua đã lưu tối đa 100
 * sản phẩm cùng một danh mục, và mục cache luôn nhỏ. Thẻ "public-catalog" như bản catalogue, nên
 * nhà cung cấp/nhân viên sửa sản phẩm là cache này cũng được làm mới.
 */
const MAX = 120;

export const cachedCategoryProducts = unstable_cache(
  async (slug: string): Promise<HomeFeedProduct[]> => {
    const snapshot = await loadPublicProductCatalogSnapshot();
    const category = snapshot.categories.find((c) => c.slug === slug && c.status === "published" && c.is_published);
    if (!category) return [];
    return (await listPublicCategoryProducts(category, { snapshot })).slice(0, MAX).map((p) => ({ ...p, categorySlug: category.slug }));
  },
  ["buyer-reco-category-products-v1"],
  { revalidate: 600, tags: ["public-catalog"] },
);

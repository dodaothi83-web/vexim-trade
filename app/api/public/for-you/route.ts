import { NextResponse } from "next/server";

import { getBuyerUser } from "@/lib/auth/buyer-session";
import { readIntroductions } from "@/lib/buyer/introductions";
import { getStore } from "@/lib/db";
import { FOR_YOU_MAX_PRODUCTS, forYouCategoryIds, forYouSuppliers, type ForYouSupplier } from "@/lib/public/for-you";
import { getCategoryTitle } from "@/lib/public/category-names";
import { listPublicCategoryFamilyProducts, loadPublicProductCatalogSnapshot } from "@/lib/public/product-catalog";
import { balanceHomepageCategories, HOME_FEED_PER_SUPPLIER, homeRotationWindow, rotateForWindow } from "@/lib/public/supplier-product-order";
import type { HomeFeedProduct } from "@/components/home-product-feed";

export const runtime = "nodejs";

export type ForYouResponse = {
  categories: Array<{ slug: string; name: { en: string; vi: string } }>;
  products: HomeFeedProduct[];
  suppliers: ForYouSupplier[];
};

const EMPTY: ForYouResponse = { categories: [], products: [], suppliers: [] };
const json = (body: ForYouResponse) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });

/**
 * Khối "Dành cho bạn" trên trang chủ. Trang chủ là bản dựng sẵn (ISR) giống nhau cho mọi người,
 * nên phần riêng của từng người mua do trình duyệt gọi route này SAU khi trang đã hiện (cùng cách với
 * /api/public/session). Khách chưa đăng nhập, hoặc người mua chưa có ngành nào, nhận danh sách rỗng và
 * khối tự ẩn.
 *
 * Chỉ đọc: không ghi lại lượt xem hay hành vi nào.
 */
export async function GET() {
  const account = await getBuyerUser().catch(() => null);
  if (!account?.verified_at) return json(EMPTY);

  const chosen = readIntroductions(account.introductions).categories ?? [];
  const rfqs = await getStore().listBuyerRfqsByEmail(account.email).catch(() => []);
  const snapshot = await loadPublicProductCatalogSnapshot().catch(() => null);
  if (!snapshot) return json(EMPTY);

  const ids = forYouCategoryIds(chosen, rfqs.map((r) => r.category_id), snapshot.categories);
  if (!ids.length) return json(EMPTY);
  const categories = ids.map((id) => snapshot.categories.find((c) => c.id === id)!);

  const groups = await Promise.all(categories.map(async (category) => ({
    category,
    products: await listPublicCategoryFamilyProducts(category, { snapshot }).catch(() => []),
  })));
  // Cùng cách trộn với khối sản phẩm trang chủ: luân phiên theo giờ, trần mỗi nhà cung cấp; không ưu tiên xác thực.
  const window = homeRotationWindow(Date.now());
  const products: HomeFeedProduct[] = balanceHomepageCategories(
    groups.map(({ category, products: list }) => rotateForWindow(list, (p) => p.id, window)
      .filter((p) => !p.isDemo)
      .map((p) => ({ ...p, categorySlug: p.categorySlug || category.slug }))),
    HOME_FEED_PER_SUPPLIER,
  ).slice(0, FOR_YOU_MAX_PRODUCTS);
  if (!products.length) return json(EMPTY);

  return json({
    categories: categories.map((c) => ({ slug: c.slug, name: { en: getCategoryTitle(c, "en"), vi: getCategoryTitle(c, "vi") } })),
    products,
    suppliers: forYouSuppliers(products),
  });
}

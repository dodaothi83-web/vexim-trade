import { NextResponse } from "next/server";

import { getBuyerUser } from "@/lib/auth/buyer-session";
import { normalizeSignals } from "@/lib/buyer/interest-signals";
import { readIntroductions } from "@/lib/buyer/introductions";
import { getStore } from "@/lib/db";
import {
  allocateByScore, categoryForQuery, FOR_YOU_MAX_PRODUCTS, FOR_YOU_WEIGHT, forYouSuppliers, scoreForYouCategories,
  type ForYouSignal, type ForYouSupplier,
} from "@/lib/public/for-you";
import { getCategoryTitle } from "@/lib/public/category-names";
import { listPublicCategoryFamilyProducts, loadPublicProductCatalogSnapshot } from "@/lib/public/product-catalog";
import { publicProductCategorySlug } from "@/lib/public/product-selection";
import { HOME_FEED_PER_SUPPLIER, homeRotationWindow, rotateForWindow } from "@/lib/public/supplier-product-order";
import type { HomeFeedProduct } from "@/components/home-product-feed";

export const runtime = "nodejs";

export type ForYouResponse = {
  categories: Array<{ slug: string; name: { en: string; vi: string } }>;
  /** Khối dựa trên hành vi (true) hay chỉ trên ngành tự chọn (false): đổi câu giới thiệu cho đúng. */
  fromActivity: boolean;
  products: HomeFeedProduct[];
  suppliers: ForYouSupplier[];
};

const EMPTY: ForYouResponse = { categories: [], fromActivity: false, products: [], suppliers: [] };
const json = (body: ForYouResponse) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);
/** Thân request tối đa: 60 tín hiệu ngắn là chưa tới 8 KB. */
const MAX_BODY = 16_000;

/**
 * Khối "Dành cho bạn" trên trang chủ. Trang chủ là bản dựng sẵn (ISR) giống nhau cho mọi người, nên phần
 * riêng của từng người mua do trình duyệt gọi route này SAU khi trang đã hiện (cùng cách với
 * /api/public/session).
 *
 * Trình duyệt gửi kèm lượt xem và từ khoá tìm kiếm 30 ngày gần nhất (lưu trên máy người mua, xem
 * lib/buyer/interest-signals.ts). Máy chủ chỉ dùng để chấm điểm ngành rồi bỏ: không ghi lượt xem hay
 * hành vi nào. Khách chưa đăng nhập, hoặc người mua chưa có tín hiệu nào, nhận danh sách rỗng.
 */
export async function POST(request: Request) {
  const account = await getBuyerUser().catch(() => null);
  if (!account?.verified_at) return json(EMPTY);

  const text = await request.text().catch(() => "");
  let body: unknown = null;
  if (text.length <= MAX_BODY) { try { body = JSON.parse(text); } catch { body = null; } }
  const now = Date.now();
  const browsing = normalizeSignals(body && typeof body === "object" ? (body as { signals?: unknown }).signals : null, now);

  const store = getStore();
  const [snapshot, rfqs, chats] = await Promise.all([
    loadPublicProductCatalogSnapshot().catch(() => null),
    store.listBuyerRfqsByEmail(account.email).catch(() => []),
    store.listChatConversations({ buyerEmail: account.email, limit: 50 }).catch(() => []),
  ]);
  if (!snapshot) return json(EMPTY);

  const productById = new Map(snapshot.products.map((p) => [p.id, p]));
  const categoryOfProduct = (id: string | null | undefined) => {
    const product = id ? productById.get(id) : undefined;
    return product ? publicProductCategorySlug(product, snapshot.categories) : null;
  };
  const queryCategories = snapshot.categories.map((c) => ({ ...c, names: [getCategoryTitle(c, "en"), getCategoryTitle(c, "vi")] }));
  const queryProducts = snapshot.products.map((p) => ({
    categoryKey: snapshot.categoryByProduct.get(p.id) ?? publicProductCategorySlug(p, snapshot.categories),
    text: [p.name, ...Object.values(p.name_i18n ?? {}), ...(p.keywords ?? [])].filter((v) => typeof v === "string").join(" "),
  }));

  const { high, medium, low } = FOR_YOU_WEIGHT;
  const activity: ForYouSignal[] = [
    ...rfqs.map((r) => ({ category: r.category_id, weight: high, at: time(r.created_at) })),
    ...chats.filter((c) => c.product_id).map((c) => ({ category: categoryOfProduct(c.product_id), weight: high, at: time(c.last_message_at ?? c.created_at) })),
    ...(account.saved?.products ?? []).map((p) => ({ category: p.categorySlug, weight: high, at: 0 })),
    ...browsing.map((s) => ({
      category: s.t === "c" ? s.v : s.t === "p" ? categoryOfProduct(s.v) : categoryForQuery(s.v, queryCategories, queryProducts),
      weight: medium * s.n,
      at: s.at,
    })),
  ];
  const chosen: ForYouSignal[] = (readIntroductions(account.introductions).categories ?? []).map((id) => ({ category: id, weight: low, at: 0 }));
  const scores = scoreForYouCategories([...activity, ...chosen], snapshot.categories);
  if (!scores.length) return json(EMPTY);
  const fromActivity = scoreForYouCategories(activity, snapshot.categories).length > 0;

  const window = homeRotationWindow(now);
  const groups = await Promise.all(scores.map(async ({ id, score }) => {
    const category = snapshot.categories.find((c) => c.id === id)!;
    const list = await listPublicCategoryFamilyProducts(category, { snapshot }).catch(() => []);
    // Trong một ngành: luân phiên theo giờ như khối sản phẩm trang chủ; không ưu tiên xác thực.
    const items: HomeFeedProduct[] = rotateForWindow(list, (p) => p.id, window)
      .filter((p) => !p.isDemo)
      .map((p) => ({ ...p, categorySlug: p.categorySlug || category.slug }));
    return { category, score, items };
  }));
  const shown = groups.filter((g) => g.items.length);
  const products = allocateByScore(shown, FOR_YOU_MAX_PRODUCTS, HOME_FEED_PER_SUPPLIER);
  if (!products.length) return json(EMPTY);

  return json({
    categories: shown.map(({ category: c }) => ({ slug: c.slug, name: { en: getCategoryTitle(c, "en"), vi: getCategoryTitle(c, "vi") } })),
    fromActivity,
    products,
    suppliers: forYouSuppliers(products),
  });
}

/**
 * Khối "Dành cho bạn" trên trang chủ: sản phẩm và nhà cung cấp của các ngành người mua quan tâm.
 *
 * Tệp thuần (không đọc CSDL, không import "@/") để scripts/check-home-for-you.mjs nạp thẳng bằng Node.
 * Phần đọc dữ liệu nằm ở app/api/public/for-you/route.ts.
 *
 * Nguồn ngành, theo thứ tự ưu tiên:
 *   1. Ngành người mua tự chọn (buyer_users.introductions.categories).
 *   2. Ngành của các yêu cầu báo giá người mua đã gửi, mới nhất trước.
 * Ngành con được quy về ngành lớn. Ngành chưa đăng thì bỏ qua.
 *
 * Xếp hạng: giữ đúng cách trộn của khối sản phẩm trang chủ (luân phiên theo giờ, mỗi nhà cung cấp
 * tối đa HOME_FEED_PER_SUPPLIER thẻ). Xác thực KHÔNG được ưu tiên (quy tắc 12/2026, AGENTS.md).
 */

/** Tối đa ngần này ngành, để khối không loãng khi người mua chọn nhiều ngành. */
export const FOR_YOU_MAX_CATEGORIES = 4;
/** Số thẻ sản phẩm tối đa trả về (lưới tự chia trang). */
export const FOR_YOU_MAX_PRODUCTS = 15;
/** Số nhà cung cấp tối đa hiện ở dải dưới lưới sản phẩm. */
export const FOR_YOU_MAX_SUPPLIERS = 6;

export type ForYouCategoryRow = { id: string; parent_id?: string | null; status?: string | null; is_published?: boolean | null };

/**
 * Ngành lớn đang đăng mà người mua quan tâm, giữ thứ tự ưu tiên, không trùng, tối đa FOR_YOU_MAX_CATEGORIES.
 */
export function forYouCategoryIds(
  chosen: readonly string[],
  rfqCategoryIds: readonly (string | null | undefined)[],
  categories: readonly ForYouCategoryRow[],
  max: number = FOR_YOU_MAX_CATEGORIES,
): string[] {
  const byId = new Map(categories.map((c) => [c.id.toLowerCase(), c]));
  const published = (c: ForYouCategoryRow | undefined) => !!c && c.status === "published" && !!c.is_published;
  const out: string[] = [];
  for (const raw of [...chosen, ...rfqCategoryIds]) {
    if (typeof raw !== "string" || !raw) continue;
    const own = byId.get(raw.toLowerCase());
    const top = own?.parent_id ? byId.get(own.parent_id.toLowerCase()) : own;
    if (!top || !published(top) || out.includes(top.id)) continue;
    out.push(top.id);
    if (out.length >= max) break;
  }
  return out;
}

export type ForYouSupplier = { id: string; name: string; href: string; image: string | null; province: string; categorySlugs: string[] };

/**
 * Nhà cung cấp hiện ở dải dưới: lấy theo đúng thứ tự xuất hiện trong lưới sản phẩm (đã luân phiên),
 * mỗi nhà cung cấp một lần. Không sắp lại theo xác thực.
 */
export function forYouSuppliers<T extends { supplierId: string; supplierName: string; supplierSlug: string | null; supplierProfileImage: string | null; province: string; categorySlug: string }>(
  products: readonly T[],
  max: number = FOR_YOU_MAX_SUPPLIERS,
): ForYouSupplier[] {
  const out = new Map<string, ForYouSupplier>();
  for (const p of products) {
    const found = out.get(p.supplierId);
    if (found) {
      if (!found.categorySlugs.includes(p.categorySlug)) found.categorySlugs.push(p.categorySlug);
      continue;
    }
    if (out.size >= max) continue;
    out.set(p.supplierId, {
      id: p.supplierId,
      name: p.supplierName,
      href: `/suppliers/${encodeURIComponent(p.supplierSlug || p.supplierId)}`,
      image: p.supplierProfileImage,
      province: p.province,
      categorySlugs: [p.categorySlug],
    });
  }
  return [...out.values()];
}

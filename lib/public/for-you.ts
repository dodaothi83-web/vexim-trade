/**
 * Khối "Dành cho bạn" trên trang chủ: sản phẩm và nhà cung cấp của các ngành người mua quan tâm.
 *
 * Tệp thuần (không đọc CSDL, không import "@/") để scripts/check-home-for-you.mjs nạp thẳng bằng Node.
 * Phần đọc dữ liệu nằm ở app/api/public/for-you/route.ts.
 *
 * Mỗi ngành được chấm điểm theo hành vi của người mua (chủ sàn chốt 18/12/2026):
 *   - Cao (FOR_YOU_WEIGHT.high): yêu cầu báo giá đã gửi, sản phẩm đã chat, sản phẩm đã lưu.
 *   - Trung bình (FOR_YOU_WEIGHT.medium): sản phẩm và danh mục đã xem, từ khoá đã tìm, trong 30 ngày.
 *   - Thấp (FOR_YOU_WEIGHT.low): ngành tự chọn lúc đăng ký. Mục này dùng chính cho email, ở đây chỉ làm
 *     nền cho người mua mới chưa có hành vi nào.
 * Ngành con được quy về ngành lớn, ngành chưa đăng bị bỏ. Ngành điểm cao được nhiều thẻ hơn.
 *
 * Trong một ngành, thứ tự sản phẩm giữ đúng cách trộn của trang chủ (luân phiên theo giờ, mỗi nhà cung cấp
 * tối đa HOME_FEED_PER_SUPPLIER thẻ). Xác thực KHÔNG được ưu tiên (quy tắc 12/2026, AGENTS.md).
 */

/** Tối đa ngần này ngành, để khối không loãng. */
export const FOR_YOU_MAX_CATEGORIES = 4;
/** Số thẻ sản phẩm tối đa trả về (lưới tự chia trang). */
export const FOR_YOU_MAX_PRODUCTS = 15;
/** Số nhà cung cấp tối đa hiện ở dải dưới lưới sản phẩm. */
export const FOR_YOU_MAX_SUPPLIERS = 6;
/** Điểm cho mỗi tín hiệu. Lượt xem lặp lại đã được giới hạn ở phía trình duyệt (lib/buyer/interest-signals.ts). */
export const FOR_YOU_WEIGHT = { high: 5, medium: 2, low: 1 } as const;

export type ForYouCategoryRow = { id: string; slug: string; parent_id?: string | null; status?: string | null; is_published?: boolean | null };
/** Một tín hiệu: ngành (mã hoặc slug, ngành con cũng được), điểm, thời điểm (ms). */
export type ForYouSignal = { category: string | null | undefined; weight: number; at: number };
export type ForYouCategoryScore = { id: string; score: number; at: number };

/** Ngành lớn đang đăng chứa ngành này (theo mã hoặc slug); null khi không có hoặc chưa đăng. */
export function topCategoryFor(key: string | null | undefined, categories: readonly ForYouCategoryRow[]): ForYouCategoryRow | null {
  if (typeof key !== "string" || !key) return null;
  const needle = key.toLowerCase();
  const own = categories.find((c) => c.id.toLowerCase() === needle || c.slug.toLowerCase() === needle);
  const top = own?.parent_id ? categories.find((c) => c.id === own.parent_id) : own;
  return top && top.status === "published" && top.is_published ? top : null;
}

/** Cộng điểm theo ngành lớn; điểm bằng nhau thì ngành có hoạt động gần nhất đứng trước. */
export function scoreForYouCategories(
  signals: readonly ForYouSignal[],
  categories: readonly ForYouCategoryRow[],
  max: number = FOR_YOU_MAX_CATEGORIES,
): ForYouCategoryScore[] {
  const byId = new Map<string, ForYouCategoryScore>();
  for (const signal of signals) {
    if (!(signal.weight > 0)) continue;
    const top = topCategoryFor(signal.category, categories);
    if (!top) continue;
    const at = Number.isFinite(signal.at) ? signal.at : 0;
    const row = byId.get(top.id) ?? { id: top.id, score: 0, at: 0 };
    row.score += signal.weight;
    row.at = Math.max(row.at, at);
    byId.set(top.id, row);
  }
  return [...byId.values()].sort((a, b) => b.score - a.score || b.at - a.at || a.id.localeCompare(b.id)).slice(0, max);
}

/**
 * Từ khoá đã tìm thuộc ngành nào: khớp tên hoặc slug ngành (kể cả ngành con) trước; không khớp thì lấy
 * ngành có nhiều sản phẩm khớp từ khoá nhất. Trả về mã ngành lớn, tối đa một ngành cho mỗi từ khoá.
 */
export function categoryForQuery(
  query: string,
  categories: ReadonlyArray<ForYouCategoryRow & { names: readonly string[] }>,
  products: ReadonlyArray<{ categoryKey: string | null; text: string }>,
): string | null {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return null;
  const named = categories.find((c) => [c.slug.replace(/-/g, " "), ...c.names].some((name) => {
    const n = name.trim().toLowerCase();
    return n.length >= 2 && (n.includes(q) || q.includes(n));
  }));
  const fromName = named ? topCategoryFor(named.id, categories) : null;
  if (fromName) return fromName.id;
  const counts = new Map<string, number>();
  for (const p of products) {
    if (!p.text.toLowerCase().includes(q)) continue;
    const top = topCategoryFor(p.categoryKey, categories);
    if (top) counts.set(top.id, (counts.get(top.id) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

/**
 * Chia thẻ theo điểm ngành (round-robin có trọng số, kiểu "smooth weighted"): ngành điểm gấp đôi được
 * khoảng gấp đôi số thẻ, nhưng ngành nào có sản phẩm cũng có mặt sớm. Thứ tự trong từng ngành giữ
 * nguyên; mỗi nhà cung cấp tối đa `perSupplier` thẻ trên cả khối.
 */
export function allocateByScore<T extends { id: string; supplierId: string }>(
  groups: ReadonlyArray<{ score: number; items: readonly T[] }>,
  max: number,
  perSupplier: number,
): T[] {
  const state = groups.map((g) => ({ weight: Math.max(0, g.score), items: g.items, next: 0, current: 0 }));
  const perSupplierCount = new Map<string, number>();
  const seen = new Set<string>();
  const out: T[] = [];
  const takeFrom = (s: (typeof state)[number]): T | null => {
    while (s.next < s.items.length) {
      const item = s.items[s.next++];
      if (seen.has(item.id) || (perSupplierCount.get(item.supplierId) ?? 0) >= perSupplier) continue;
      return item;
    }
    return null;
  };
  while (out.length < max) {
    const live = state.filter((s) => s.weight > 0 && s.next < s.items.length);
    if (!live.length) break;
    const total = live.reduce((sum, s) => sum + s.weight, 0);
    for (const s of live) s.current += s.weight;
    const pick = live.reduce((best, s) => (s.current > best.current ? s : best));
    pick.current -= total;
    const item = takeFrom(pick);
    if (!item) continue;
    seen.add(item.id);
    perSupplierCount.set(item.supplierId, (perSupplierCount.get(item.supplierId) ?? 0) + 1);
    out.push(item);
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

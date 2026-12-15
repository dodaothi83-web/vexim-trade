import type { DataStore } from "@/lib/db/types";
import type { RfqBoardPost } from "@/lib/types";
import { boardPostOpen } from "@/lib/rfq/board";
import { isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { RFQ_QUOTE_SLOTS, slotsLeft } from "@/lib/rfq/slots";

/**
 * `slots` chỉ có ở RFQ chung theo chính sách mở (giữ chỗ báo giá): số chỗ còn trống trên 8.
 * Bài cũ (Vexim mời báo giá) giữ `slots: null` và đếm lượt quan tâm như trước.
 */
export type BoardFeedPost = RfqBoardPost & { interestCount: number; slots: { left: number; total: number } | null };

/**
 * Bài đang mở trên bảng, mới đăng trước. Thứ tự chỉ theo thời gian đăng (không theo gói hay xác thực).
 * RFQ gốc đã chốt/mất/spam thì bài tự ẩn dù nhân viên chưa bấm đóng.
 */
export async function listOpenBoardPosts(store: DataStore, now = Date.now()): Promise<BoardFeedPost[]> {
  const posts = (await store.listRfqBoardPosts({ status: "published" })).slice(0, 300);
  const rfqs = new Map(await Promise.all(posts.map(async (post) =>
    [post.rfq_id, await store.getRfq(post.rfq_id).catch(() => null)] as const)));
  const open = posts.filter((post) => rfqs.get(post.rfq_id) && boardPostOpen(post, rfqs.get(post.rfq_id)?.status, now));
  const responses = await store.listRfqBoardResponses({ postIds: open.map((p) => p.id) });
  const counts = new Map<string, number>();
  for (const r of responses) if (r.kind === "interest") counts.set(r.post_id, (counts.get(r.post_id) ?? 0) + 1);
  const at = new Date(now);
  const slots = new Map(await Promise.all(open.filter((post) => isOpenPolicyRfq(rfqs.get(post.rfq_id)!)).map(async (post) =>
    [post.id, { left: slotsLeft(await store.listRfqMatches(post.rfq_id), at), total: RFQ_QUOTE_SLOTS }] as const)));
  return open
    .map((post) => ({ ...post, interestCount: counts.get(post.id) ?? 0, slots: slots.get(post.id) ?? null }))
    .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
}

/** Ngành hàng nhà cung cấp nhận email: ngành trong hồ sơ, trừ ngành đã tắt; cộng ngành tự bật thêm. */
export function followedCategories(profileSlugs: string[], follows: Array<{ category_slug: string; enabled: boolean }>): string[] {
  const off = new Set(follows.filter((f) => !f.enabled).map((f) => f.category_slug));
  const on = follows.filter((f) => f.enabled).map((f) => f.category_slug);
  return [...new Set([...profileSlugs.filter((slug) => !off.has(slug)), ...on])];
}

/**
 * Bài mới cho một nhà cung cấp (thẻ Tổng quan và số đếm trên menu): bài đang mở, đăng trong `days` ngày,
 * thuộc ngành đang theo dõi, nhà cung cấp chưa phản hồi. Chỉ đọc bài gần đây nên nhẹ.
 */
export async function recentBoardPostsForSupplier(store: DataStore,
  supplier: { id: string; requested_category_slugs?: string[] | null }, now = Date.now(), days = 14): Promise<RfqBoardPost[]> {
  const posts = await store.listRfqBoardPosts({ status: "published", publishedSince: new Date(now - days * 86_400_000).toISOString() });
  if (!posts.length) return [];
  const [follows, mine] = await Promise.all([
    store.listSupplierBoardFollows(supplier.id).catch(() => []),
    store.listRfqBoardResponses({ supplierId: supplier.id }),
  ]);
  const followed = new Set(followedCategories(supplier.requested_category_slugs ?? [], follows));
  const responded = new Set(mine.map((r) => r.post_id));
  const candidates = posts.filter((p) => p.category_slug && followed.has(p.category_slug) && !responded.has(p.id)).slice(0, 50);
  const open = await Promise.all(candidates.map(async (post) => {
    const status = (await store.getRfq(post.rfq_id).catch(() => null))?.status;
    return status && boardPostOpen(post, status, now) ? post : null;
  }));
  return open.filter((p): p is RfqBoardPost => !!p)
    .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
}

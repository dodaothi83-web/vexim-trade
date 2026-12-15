import type { DataStore } from "@/lib/db/types";
import type { RfqBoardPost } from "@/lib/types";
import { boardPostOpen } from "@/lib/rfq/board";

export type BoardFeedPost = RfqBoardPost & { interestCount: number };

/**
 * Bài đang mở trên bảng, mới đăng trước. Thứ tự chỉ theo thời gian đăng (không theo gói hay xác thực).
 * RFQ gốc đã chốt/mất/spam thì bài tự ẩn dù nhân viên chưa bấm đóng.
 */
export async function listOpenBoardPosts(store: DataStore, now = Date.now()): Promise<BoardFeedPost[]> {
  const posts = (await store.listRfqBoardPosts({ status: "published" })).slice(0, 300);
  const statuses = new Map(await Promise.all(posts.map(async (post) =>
    [post.rfq_id, (await store.getRfq(post.rfq_id).catch(() => null))?.status ?? null] as const)));
  const open = posts.filter((post) => statuses.get(post.rfq_id) && boardPostOpen(post, statuses.get(post.rfq_id), now));
  const responses = await store.listRfqBoardResponses({ postIds: open.map((p) => p.id) });
  const counts = new Map<string, number>();
  for (const r of responses) if (r.kind === "interest") counts.set(r.post_id, (counts.get(r.post_id) ?? 0) + 1);
  return open
    .map((post) => ({ ...post, interestCount: counts.get(post.id) ?? 0 }))
    .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
}

/** Ngành hàng nhà cung cấp nhận email: ngành trong hồ sơ, trừ ngành đã tắt; cộng ngành tự bật thêm. */
export function followedCategories(profileSlugs: string[], follows: Array<{ category_slug: string; enabled: boolean }>): string[] {
  const off = new Set(follows.filter((f) => !f.enabled).map((f) => f.category_slug));
  const on = follows.filter((f) => f.enabled).map((f) => f.category_slug);
  return [...new Set([...profileSlugs.filter((slug) => !off.has(slug)), ...on])];
}

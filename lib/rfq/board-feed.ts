import type { DataStore } from "@/lib/db/types";
import type { RfqBoardPost } from "@/lib/types";
import { boardPostOpen, maskedBuyerContact, type MaskedBuyer } from "@/lib/rfq/board";
import { awaitingBuyerConfirm, isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { RFQ_QUOTE_SLOTS, slotsLeft } from "@/lib/rfq/slots";
import { demoRfqIds, showDemoEverywhere } from "@/lib/rfq/demo";

/**
 * Bài RFQ chung đang mở kèm số suất báo giá còn trống trên 8 và liên hệ người mua ĐÃ CHE bằng ***
 * (maskedBuyerContact). Giá trị gốc không bao giờ ra khỏi hàm này.
 */
export type BoardFeedPost = RfqBoardPost & { slots: { left: number; total: number }; buyer_masked: MaskedBuyer | null;
  /** Vexim nhập, chưa xác thực với người mua: hiện như RFQ thường nhưng chưa mở được, không hiện liên hệ kể cả bản che. */
  awaiting_buyer?: boolean;
  /** Chính người mua đã đăng nhập bằng email này để gửi hoặc xác nhận RFQ. */
  buyer_signed_in?: boolean };

/**
 * Bài đang mở trên bảng, mới đăng trước. Thứ tự chỉ theo thời gian đăng (không theo gói hay xác thực).
 * RFQ gốc đã chốt/mất/spam thì bài tự ẩn dù nhân viên chưa bấm đóng.
 * Bài demo (lib/rfq/demo.ts) bị lọc, trừ khi `includeDemo` (cổng NCC demo) hoặc VEXIM_SHOW_DEMO=true.
 */
export async function listOpenBoardPosts(store: DataStore, now = Date.now(),
  options: { includeFull?: boolean; includeDemo?: boolean } = {}): Promise<BoardFeedPost[]> {
  const posts = (await store.listRfqBoardPosts({ status: "published" })).slice(0, 300);
  const rfqs = new Map(await Promise.all(posts.map(async (post) =>
    [post.rfq_id, await store.getRfq(post.rfq_id).catch(() => null)] as const)));
  const live = posts.filter((post) => {
    const rfq = rfqs.get(post.rfq_id);
    return !!rfq && isOpenPolicyRfq(rfq) && boardPostOpen(post, rfq.status, now);
  });
  const demo = options.includeDemo || showDemoEverywhere() ? new Set<string>()
    : await demoRfqIds(store, live.map((post) => ({ post, rfq: rfqs.get(post.rfq_id) })));
  const open = live.filter((post) => !demo.has(post.rfq_id));
  const at = new Date(now);
  const withSlots = await Promise.all(open.map(async (post) => {
    const rfq = rfqs.get(post.rfq_id);
    const awaiting = !!rfq && awaitingBuyerConfirm(rfq);
    const contact = awaiting ? undefined : (rfq?.specs as Record<string, unknown> | undefined)?.buyer_contact as Record<string, unknown> | undefined;
    return { ...post, slots: { left: slotsLeft(await store.listRfqMatches(post.rfq_id), at), total: RFQ_QUOTE_SLOTS },
      buyer_masked: maskedBuyerContact(contact), awaiting_buyer: awaiting,
      buyer_signed_in: !awaiting && rfq?.specs?.buyer_contact_consent_source === "rfq_form" };
  }));
  // Đủ 8 nhà cung cấp mở thì bài rời khỏi bảng (17/12/2026). Cổng NCC xin cả bài đủ lượt để
  // nhà cung cấp đã mở vẫn thấy liên hệ và nút chat của mình.
  return withSlots.filter((post) => options.includeFull || post.slots.left > 0)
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
 * thuộc ngành đang theo dõi, nhà cung cấp chưa mở RFQ. Chỉ đọc bài gần đây nên nhẹ.
 */
export async function recentBoardPostsForSupplier(store: DataStore,
  supplier: { id: string; requested_category_slugs?: string[] | null; is_demo?: boolean | null }, now = Date.now(), days = 14): Promise<RfqBoardPost[]> {
  const posts = await store.listRfqBoardPosts({ status: "published", publishedSince: new Date(now - days * 86_400_000).toISOString() });
  if (!posts.length) return [];
  const [follows, mine] = await Promise.all([
    store.listSupplierBoardFollows(supplier.id).catch(() => []),
    store.listRfqMatchesBySupplier(supplier.id),
  ]);
  const followed = new Set(followedCategories(supplier.requested_category_slugs ?? [], follows));
  const claimed = new Set(mine.map((m) => m.rfq_id));
  const candidates = posts.filter((p) => p.category_slug && followed.has(p.category_slug) && !claimed.has(p.rfq_id)).slice(0, 50);
  const open = (await Promise.all(candidates.map(async (post) => {
    const rfq = await store.getRfq(post.rfq_id).catch(() => null);
    return rfq && isOpenPolicyRfq(rfq) && !awaitingBuyerConfirm(rfq) && boardPostOpen(post, rfq.status, now) ? { post, rfq } : null;
  }))).filter((e): e is { post: RfqBoardPost; rfq: NonNullable<typeof e>["rfq"] } => !!e);
  const demo = supplier.is_demo || showDemoEverywhere() ? new Set<string>() : await demoRfqIds(store, open);
  return open.map((e) => e.post).filter((p) => !demo.has(p.rfq_id))
    .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""));
}

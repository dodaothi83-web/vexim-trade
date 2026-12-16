import type { DataStore } from "@/lib/db/types";
import type { RfqBoardPost } from "@/lib/types";
import { buyerCompanyCheck, buyerVolumeNote, namedBuyerProfile, type NamedBuyerProfile } from "@/lib/rfq/board-display";

/**
 * Tín hiệu người mua trên thẻ bài, CHỈ cho cổng nhà cung cấp đã đăng nhập (16/12/2026).
 * Trang công khai /buying-requests, trang chủ và email không gọi hàm này nên luôn ẩn danh.
 * - named: tên công ty khi người mua chọn hiện tên và Vexim đã kiểm tra công ty (không có email/điện thoại).
 * - checked: Vexim đã kiểm tra người mua (áp dụng cả bài ẩn danh).
 * - history: số yêu cầu người mua đã đăng lên bảng và số lần đã chọn báo giá; tính từ dữ liệu thật.
 * - volume: khối lượng tham khảo người mua tự nhập.
 * Không ảnh hưởng thứ tự bài (vẫn theo ngày đăng).
 */
export type BoardBuyerSignals = {
  named: NamedBuyerProfile | null;
  checked: boolean;
  volume: string | null;
  history: { posted: number; selected: number } | null;
};

/** Lịch sử chỉ hiện khi có ý nghĩa: đã đăng từ 2 yêu cầu hoặc đã chọn báo giá ít nhất 1 lần. */
export function historyWorthShowing(history: { posted: number; selected: number }): boolean {
  return history.posted >= 2 || history.selected >= 1;
}

export async function boardBuyerSignals(store: DataStore, posts: Array<Pick<RfqBoardPost, "id" | "rfq_id">>): Promise<Map<string, BoardBuyerSignals>> {
  const result = new Map<string, BoardBuyerSignals>();
  if (!posts.length) return result;
  const rfqs = new Map(await Promise.all(posts.map(async (post) =>
    [post.rfq_id, await store.getRfq(post.rfq_id).catch(() => null)] as const)));
  const everPosted = new Set((await store.listRfqBoardPosts().catch(() => [] as RfqBoardPost[]))
    .filter((p) => !!p.published_at).map((p) => p.rfq_id));
  const buyerIds = [...new Set([...rfqs.values()].map((rfq) => rfq?.buyer_id).filter((id): id is string => !!id))].slice(0, 100);
  const histories = new Map(await Promise.all(buyerIds.map(async (buyerId) => {
    const own = await store.listRfqs({ buyerId }).catch(() => null);
    if (!own) return [buyerId, null] as const;
    return [buyerId, {
      posted: own.filter((rfq) => everPosted.has(rfq.id)).length,
      selected: own.filter((rfq) => rfq.closed_reason === "buyer_selected_quote").length,
    }] as const;
  })));
  for (const post of posts) {
    const rfq = rfqs.get(post.rfq_id);
    if (!rfq) continue;
    const history = histories.get(rfq.buyer_id) ?? null;
    result.set(post.id, {
      named: namedBuyerProfile(rfq),
      checked: !!buyerCompanyCheck(rfq),
      volume: buyerVolumeNote(rfq),
      history: history && historyWorthShowing(history) ? history : null,
    });
  }
  return result;
}

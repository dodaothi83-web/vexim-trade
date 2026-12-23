import type { DataStore } from "@/lib/db/types";
import { rfqChannel } from "@/lib/rfq/channel";
import { isOpenPolicyRfq } from "@/lib/rfq/buyer-contact";
import { managedStage } from "@/lib/rfq/managed";

/**
 * Việc duy nhất của Vexim trong RFQ chung: duyệt bài trước khi lên bảng.
 * Đếm RFQ chung còn mở chưa có quyết định đăng (chưa có bài hoặc mới là nháp).
 * Huy hiệu menu CRM, chuông và email tổng hợp dùng chung số này.
 */
export async function countOpenRfqsAwaitingReview(store: DataStore): Promise<number> {
  const [routing, posts] = await Promise.all([store.listPendingRfqRouting(), store.listRfqBoardPosts()]);
  const decided = new Set(posts.filter((p) => p.status !== "draft").map((p) => p.rfq_id));
  return routing.filter((r) => rfqChannel(r) === "sourcing" && isOpenPolicyRfq(r) && !decided.has(r.id)).length;
}

/** Yêu cầu nhờ Vexim tìm còn ở bước "Mới": chưa ai tư vấn cho người mua. */
export async function countNewManagedRfqs(store: DataStore): Promise<number> {
  return (await store.listPendingRfqRouting()).filter((r) => rfqChannel(r) === "managed" && managedStage(r) === "new").length;
}

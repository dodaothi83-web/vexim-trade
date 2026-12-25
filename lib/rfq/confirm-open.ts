import type { DataStore } from "@/lib/db/types";
import type { Rfq } from "@/lib/types";
import { BOARD_POST_DAYS } from "@/lib/rfq/board";
import { afterResponse } from "@/lib/rfq/background";
import { sendInstantBoardAlerts } from "@/lib/rfq/instant-alert";
import { notifyBuyerRfqStatus } from "@/lib/rfq/buyer-notify";

/**
 * RFQ vừa xác thực xong người mua. Bài đang đăng thì tính lại ngày đăng để đủ thời gian nhận báo giá,
 * rồi mới gửi email cho nhà cung cấp và người mua. Nơi gọi tự làm mới trang công khai.
 */
export async function openConfirmedBoardPost(store: DataStore, rfq: Rfq, now: Date): Promise<void> {
  const post = await store.getRfqBoardPostByRfq(rfq.id);
  if (post?.status !== "published") return;
  await store.saveRfqBoardPost(rfq.id, { published_at: now.toISOString(),
    expires_at: new Date(now.getTime() + BOARD_POST_DAYS * 86_400_000).toISOString() });
  await afterResponse("instant board alert", () => sendInstantBoardAlerts(store, rfq.id));
  await afterResponse("buyer board notice", () => notifyBuyerRfqStatus(rfq, "board_published"));
}

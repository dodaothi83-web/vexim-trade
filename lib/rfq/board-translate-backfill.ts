import "server-only";

import type { DataStore } from "@/lib/db/types";
import { rfqBuyerIdentity } from "@/lib/rfq/board";
import { listOpenBoardPosts } from "@/lib/rfq/board-feed";
import { boardNeedsTranslation } from "@/lib/rfq/board-translate-core";
import { translateBoardPost } from "@/lib/rfq/board-translate";
import { revalidatePublicBoard } from "@/lib/public/revalidate-board";
import type { BoardPostTranslation } from "@/lib/types";

/** Lưu bản dịch rồi làm mới trang công khai (bản dựng sẵn ISR) để người mua thấy ngay. */
export async function saveBoardTranslation(store: DataStore, rfqId: string, translated: BoardPostTranslation) {
  await store.saveRfqBoardPost(rfqId, { translated });
  revalidatePublicBoard();
}

/**
 * Dịch lại các bài đang mở chưa có bản dịch (bài đăng trước khi có tính năng). Mỗi lượt tối đa `limit` bài,
 * ba bài song song, để không vượt thời gian của một yêu cầu. Bài lỗi thì bỏ qua, lượt sau thử lại.
 */
export async function backfillBoardTranslations(store: DataStore, limit: number, now = Date.now()) {
  const pending = (await listOpenBoardPosts(store, now)).filter(boardNeedsTranslation);
  const batch = pending.slice(0, limit);
  let translated = 0;
  let failed = 0;
  for (let i = 0; i < batch.length; i += 3) {
    await Promise.all(batch.slice(i, i + 3).map(async (post) => {
      const rfq = await store.getRfq(post.rfq_id).catch(() => null);
      const result = rfq ? await translateBoardPost(post, rfqBuyerIdentity(rfq)) : null;
      if (!result) { failed++; return; }
      await saveBoardTranslation(store, post.rfq_id, result);
      translated++;
    }));
  }
  return { translated, failed, remaining: pending.length - batch.length };
}

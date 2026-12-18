import "server-only";

import { cache } from "react";
import type { DataStore } from "@/lib/db/types";

/**
 * Kho dữ liệu nhớ tạm trong MỘT request cho các lượt đọc chỉ-đọc bị gọi lặp.
 *
 * Vì sao: bảng Yêu cầu mua hàng của cổng NCC đọc cùng một RFQ tới ba lần mỗi bài (dựng danh sách,
 * tín hiệu người mua, liên hệ đã mở) và đọc danh sách bài đăng hai lần, thành hàng trăm lượt gọi
 * Supabase cho một lần bấm "Mở RFQ" từ trang công khai. Bọc kho này thì mỗi RFQ chỉ đọc một lần.
 *
 * `cache` của React chỉ sống trong một request: request sau, kể cả ngay sau khi NCC mở RFQ, vẫn
 * đọc dữ liệu mới. Chỉ dùng cho trang đọc; hàm ghi đi thẳng xuống kho gốc như cũ.
 */
const memoFor = cache((store: DataStore) => {
  const rfqs = new Map<string, ReturnType<DataStore["getRfq"]>>();
  const boardPosts = new Map<string, ReturnType<DataStore["listRfqBoardPosts"]>>();
  const getRfq: DataStore["getRfq"] = (id) => {
    let hit = rfqs.get(id);
    if (!hit) {
      hit = store.getRfq(id);
      rfqs.set(id, hit);
      hit.catch(() => rfqs.delete(id)); // Lỗi không bị nhớ: lượt sau thử lại.
    }
    return hit;
  };
  const listRfqBoardPosts: DataStore["listRfqBoardPosts"] = (options) => {
    const key = JSON.stringify(options ?? {});
    let hit = boardPosts.get(key);
    if (!hit) {
      hit = store.listRfqBoardPosts(options);
      boardPosts.set(key, hit);
      hit.catch(() => boardPosts.delete(key));
    }
    return hit;
  };
  return new Proxy(store, {
    get(target, prop, receiver) {
      if (prop === "getRfq") return getRfq;
      if (prop === "listRfqBoardPosts") return listRfqBoardPosts;
      return Reflect.get(target, prop, receiver);
    },
  });
});

export function requestMemoStore(store: DataStore): DataStore {
  return memoFor(store);
}

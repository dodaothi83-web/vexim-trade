"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";

import { usePublicPathname } from "@/hooks/use-public-pathname";
import { usePublicSession } from "@/lib/buyer/public-session-context";
import { addSignal, INTEREST_STORAGE_KEY, normalizeSignals, signalsForLocation, type InterestSignal } from "@/lib/buyer/interest-signals";

/** Danh sách lượt xem/tìm đang giữ trên trình duyệt (đã bỏ mục quá 30 ngày). */
export function readInterestSignals(now = Date.now()): InterestSignal[] {
  try {
    return normalizeSignals(JSON.parse(window.localStorage.getItem(INTEREST_STORAGE_KEY) || "[]"), now);
  } catch {
    return [];
  }
}

/**
 * Ghi lại danh mục, sản phẩm đã xem và từ khoá đã tìm cho khối "Dành cho bạn" trên trang chủ.
 *
 * Chỉ ghi khi người mua đã đăng nhập, và chỉ ghi trên trình duyệt này (localStorage), không gửi lên máy
 * chủ lúc ghi. Xem lib/buyer/interest-signals.ts. Đặt trong <Suspense> (dùng useSearchParams trên trang dựng sẵn).
 */
export function BuyerInterestRecorder() {
  const pathname = usePublicPathname();
  // Trang tìm kiếm đổi ?q= tại chỗ (router.replace), đường dẫn giữ nguyên: theo dõi cả từ khoá.
  const query = useSearchParams()?.get("q") ?? "";
  const { buyerEmail } = usePublicSession();
  useEffect(() => {
    if (!buyerEmail) return;
    // Đọc URL thật trên trình duyệt: trang dựng sẵn có thể thấy đường dẫn nội bộ sau khi middleware viết lại.
    const found = signalsForLocation(window.location.pathname, window.location.search);
    if (!found.length) return;
    try {
      const now = Date.now();
      let list = readInterestSignals(now);
      for (const { t, v } of found) list = addSignal(list, t, v, now);
      window.localStorage.setItem(INTEREST_STORAGE_KEY, JSON.stringify(list));
    } catch { /* trình duyệt chặn bộ nhớ (chế độ riêng tư): bỏ qua, không ảnh hưởng trang */ }
  }, [pathname, query, buyerEmail]);
  return null;
}

"use client";

import type { ReactNode } from "react";

import { usePublicSession } from "@/lib/buyer/public-session-context";
import { orderHomeBoard } from "@/lib/rfq/home-board-order";

/**
 * Lưới thẻ yêu cầu mua hàng trên trang chủ. Trang dựng sẵn chung nên server gửi sẵn vài bài đang mở
 * (mới đăng trước); trình duyệt chọn 4 thẻ để hiện. Nhà cung cấp đã đăng nhập thấy bài thuộc ngành mình
 * theo dõi trước, kèm nhãn nhỏ; khách và người mua thấy 4 bài mới nhất như bản dựng sẵn.
 */
export function HomeBoardCards({ items, max, mineLabel, className }: {
  items: Array<{ id: string; slug: string | null; card: ReactNode }>;
  max: number; mineLabel: string; className: string;
}) {
  const { supplierCategories } = usePublicSession();
  const mine = new Set(supplierCategories);
  const shown = orderHomeBoard(items.map((item) => item.slug), supplierCategories, max).map((i) => items[i]);
  return (
    <ul className={className}>
      {shown.map((item) => (
        <li key={item.id} className="relative w-[85%] shrink-0 snap-start pt-2.5 sm:w-auto" data-mine={item.slug && mine.has(item.slug) ? "" : undefined}>
          {item.card}
          {item.slug && mine.has(item.slug) && <span className="pointer-events-none absolute right-3 top-0 rounded-full bg-brand-700 px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">{mineLabel}</span>}
        </li>
      ))}
    </ul>
  );
}

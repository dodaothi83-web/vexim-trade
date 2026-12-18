"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { usePublicSession } from "@/lib/buyer/public-session-context";

/**
 * Nút trên bảng yêu cầu mua hàng công khai đổi theo phiên đăng nhập. Trang là bản dựng sẵn dùng chung
 * cho mọi người nên server không biết ai đang xem: khách thấy "Đăng nhập để mở RFQ" (/login), còn nhà
 * cung cấp đã đăng nhập thấy nút mở thẳng bài đó trong cổng nhà cung cấp. Phiên đọc từ
 * /api/public/session sau khi trang hiện (cùng nguồn với nút "My dashboard" trên header).
 */
export function SupplierAwareLink({ guestHref, guestLabel, supplierHref, supplierLabel, className, children }: {
  guestHref: string; guestLabel: string; supplierHref: string; supplierLabel: string; className?: string; children?: ReactNode;
}) {
  const { portalHref } = usePublicSession();
  const supplier = portalHref?.startsWith("/supplier/portal") ?? false;
  // Nhấn lún nhẹ ngay khi chạm: trên điện thoại trang đích (cổng NCC hoặc đăng nhập) cần một nhịp
  // để tải, cú chạm phải có phản hồi ngay.
  return <Link href={supplier ? supplierHref : guestHref} data-supplier-session={supplier ? "" : undefined}
    className={`${className ?? ""} transition active:scale-[0.97] active:opacity-90 motion-reduce:active:scale-100`}>
    {supplier ? supplierLabel : guestLabel}{children}
  </Link>;
}

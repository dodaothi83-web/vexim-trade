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
  return <Link href={supplier ? supplierHref : guestHref} className={className} data-supplier-session={supplier ? "" : undefined}>
    {supplier ? supplierLabel : guestLabel}{children}
  </Link>;
}

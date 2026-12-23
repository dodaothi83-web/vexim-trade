"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { usePublicSession } from "@/lib/buyer/public-session-context";

export type PublicViewer = "guest" | "buyer" | "supplier";

/**
 * Ai đang xem trang công khai. Trang là bản dựng sẵn dùng chung nên server không biết; phiên đọc từ
 * /api/public/session sau khi trang hiện (cùng nguồn với nút "My dashboard" trên header). Nhân viên
 * Vexim (cổng CRM) được coi như khách để thấy đúng giao diện công khai.
 */
export function usePublicViewer(): PublicViewer {
  const { portalHref, buyerEmail } = usePublicSession();
  if (portalHref?.startsWith("/supplier/portal")) return "supplier";
  if (buyerEmail && !portalHref) return "buyer";
  return "guest";
}

/**
 * Nút trên bảng yêu cầu mua hàng công khai đổi theo người xem: khách thấy "Đăng nhập để mở RFQ"
 * (/login), nhà cung cấp đã đăng nhập mở thẳng bài đó trong cổng nhà cung cấp, người mua đã đăng nhập
 * (khi có buyerHref) được mời đăng một yêu cầu tương tự thay vì nút dành cho nhà cung cấp.
 */
export function SupplierAwareLink({ guestHref, guestLabel, supplierHref, supplierLabel, buyerHref, buyerLabel, className, children }: {
  guestHref: string; guestLabel: string; supplierHref: string; supplierLabel: string;
  buyerHref?: string; buyerLabel?: string; className?: string; children?: ReactNode;
}) {
  const viewer = usePublicViewer();
  const buyer = viewer === "buyer" && buyerHref && buyerLabel;
  const href = viewer === "supplier" ? supplierHref : buyer ? buyerHref : guestHref;
  const label = viewer === "supplier" ? supplierLabel : buyer ? buyerLabel : guestLabel;
  // Nhấn lún nhẹ ngay khi chạm: trên điện thoại trang đích (cổng NCC hoặc đăng nhập) cần một nhịp
  // để tải, cú chạm phải có phản hồi ngay.
  return <Link href={href} data-supplier-session={viewer === "supplier" ? "" : undefined} data-viewer={viewer}
    className={`${className ?? ""} transition active:scale-[0.97] active:opacity-90 motion-reduce:active:scale-100`}>
    {label}{children}
  </Link>;
}

/** Ẩn phần dành cho nhà cung cấp khi người xem thuộc nhóm trong `hideFor` (vd: người mua đã đăng nhập). */
export function HideForViewer({ hideFor, children }: { hideFor: PublicViewer[]; children: ReactNode }) {
  const viewer = usePublicViewer();
  return hideFor.includes(viewer) ? null : <>{children}</>;
}

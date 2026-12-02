import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./print.css";

/**
 * Bản in A4 (PDF) của trang sản phẩm và hồ sơ doanh nghiệp. Máy chủ mở trang này bằng Chromium rồi
 * in ra PDF (app/api/public/pdf). Chỉ chứa dữ liệu đang công khai; không cho công cụ tìm kiếm lập chỉ mục.
 */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function PrintLayout({ children }: { children: ReactNode }) {
  return <main className="pr">{children}</main>;
}

import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * Một form yêu cầu duy nhất (16/12/2026): mọi nút "Nhận báo giá / Get quotes" mở form RFQ `/rfq`.
 * Tên nút đổi (16/12/2026): người mua hiểu "Get quotes" ngay, và không nhầm với
 * dịch vụ nhờ Vexim tìm hàng hộ.
 * Hộp nhập nhanh "Yêu cầu tìm nguồn" đã bỏ; RFQ được tạo ngay khi gửi (có SLA và email nội bộ).
 * Bài lên bảng Yêu cầu mua hàng vẫn do Vexim duyệt trước.
 */
export const SOURCING_FORM_HREF = "/rfq";

/** Nút trên đầu trang (header và blog), cùng kiểu với nút cũ. */
export function SourcingRequestLink({ isVi = false }: { isVi?: boolean }) {
  return <Link href={isVi ? `${SOURCING_FORM_HREF}?lang=vi` : SOURCING_FORM_HREF} lang={isVi ? "vi" : "en"} aria-label={isVi ? "Nhận báo giá" : "Get quotes"}
    className="group/cta inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-brand-700 px-3.5 text-[12px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(31,62,116,0.7)] transition hover:-translate-y-px hover:bg-brand-800 hover:shadow-[0_10px_22px_-10px_rgba(31,62,116,0.8)] focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 sm:px-5 sm:text-[14px]">
    <span>{isVi ? "Nhận báo giá" : "Get quotes"}</span>
    <ArrowRight className="hidden h-3.5 w-3.5 transition-transform group-hover/cta:translate-x-0.5 xl:block" aria-hidden />
  </Link>;
}

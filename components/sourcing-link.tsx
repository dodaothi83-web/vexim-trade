import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * Một form yêu cầu duy nhất (16/12/2026): mọi nút "Tìm nguồn / Sourcing request" mở form RFQ `/rfq`.
 * Hộp nhập nhanh "Yêu cầu tìm nguồn" đã bỏ; RFQ được tạo ngay khi gửi (có SLA và email nội bộ).
 * Bài lên bảng Yêu cầu mua hàng vẫn do Vexim duyệt trước.
 */
export const SOURCING_FORM_HREF = "/rfq";

/** Nút trên đầu trang (header và blog), cùng kiểu với nút cũ. */
export function SourcingRequestLink({ isVi = false }: { isVi?: boolean }) {
  return <Link href={SOURCING_FORM_HREF} lang={isVi ? "vi" : "en"} aria-label={isVi ? "Yêu cầu tìm nguồn" : "Sourcing request"}
    className="group/cta inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-brand-700 px-3.5 text-[12px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(31,62,116,0.7)] transition hover:-translate-y-px hover:bg-brand-800 hover:shadow-[0_10px_22px_-10px_rgba(31,62,116,0.8)] focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 sm:px-5 sm:text-[14px]">
    <span className="xl:hidden">{isVi ? "Tìm nguồn" : "Sourcing"}</span><span className="hidden xl:inline">{isVi ? "Yêu cầu tìm nguồn" : "Sourcing request"}</span>
    <ArrowRight className="hidden h-3.5 w-3.5 transition-transform group-hover/cta:translate-x-0.5 xl:block" aria-hidden />
  </Link>;
}

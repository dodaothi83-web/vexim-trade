import type { VerificationLevel } from "@/lib/types";
import { isBusinessVerified } from "@/lib/verification-attributes";

/**
 * Con dấu trên ảnh bìa trang nhà cung cấp trong CRM (xác thực theo thuộc tính, 12/2026; thay khiên
 * "Verified L1/L2/L3"). Giấy tờ doanh nghiệp đã duyệt thì hiện "Verified" cùng kiểu nhãn thẻ sản phẩm;
 * chưa duyệt thì hiện khiên xám "Chưa xác thực" để nhân viên thấy ngay. Thuộc tính cụ thể nằm ở nhãn
 * cạnh tên công ty và tab Xét duyệt.
 */
const SHIELD_PATH = "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z";

export function VerifiedCoverSeal({ levels }: { levels: readonly VerificationLevel[] }) {
  const position = "absolute right-5 top-5 flex flex-col items-center gap-1 rounded-2xl border bg-white/95 px-3 pb-2 pt-2.5 shadow-lg";
  if (!isBusinessVerified(levels)) {
    return <span role="img" aria-label="Chưa xác thực doanh nghiệp" className={`${position} border-ink-200 text-ink-500`}>
      <svg viewBox="0 0 24 24" className="h-10 w-10" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" aria-hidden="true"><path d={SHIELD_PATH} /></svg>
      <span className="text-[11px] font-semibold leading-none">Chưa xác thực</span>
    </span>;
  }
  return <span role="img" aria-label="Đã xác thực doanh nghiệp" className={`${position} border-emerald-300 text-emerald-700`}>
    <svg viewBox="0 0 24 24" className="h-10 w-10" aria-hidden="true">
      <path d={SHIELD_PATH} fill="#059669" stroke="#059669" strokeWidth={1.6} strokeLinejoin="round" />
      <path d="m8.5 12.5 2.4 2.4 4.6-5" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <span className="text-[11px] font-semibold leading-none">Verified</span>
  </span>;
}

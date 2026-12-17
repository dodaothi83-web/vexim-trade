import { Check, ChevronRight } from "lucide-react";

import { verifiedAttributes, type VerificationAttributeInput } from "@/lib/verification-attributes";
import { attributeLabel, supplierProfileCopy, type SupplierLang } from "@/lib/i18n/supplier-profile";

/**
 * Hàng chip "đã xác thực" ở đầu trang nhà cung cấp và khối nhà cung cấp trên trang sản phẩm.
 * Chỉ hiện điều đã xác thực (không có chip nét đứt cho mục còn thiếu); chứng nhận hiện theo tên.
 * Danh sách đủ nằm ở "View verification details".
 */
export function VerifiedAttributeChips({ input, detailsHref, detailsTarget, className = "", lang = "en" }: {
  lang?: SupplierLang;
  input: VerificationAttributeInput;
  detailsHref: string;
  /** "_blank" khi mở trang nhà cung cấp từ trang sản phẩm. */
  detailsTarget?: "_blank";
  className?: string;
}) {
  const t = supplierProfileCopy[lang].chips;
  const rows = verifiedAttributes(input).filter((row) => row.key !== "certificate");
  const certificates = [...new Set((input.certificates ?? []).map((name) => name.trim()).filter(Boolean))];
  const chip = "inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800";
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`} aria-label={t.label}>
      {rows.map((row) => <span key={row.key} className={chip}><Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />{attributeLabel(row.label, lang)}</span>)}
      {certificates.map((name) => <span key={name} className={chip} title={t.certificateTitle}><Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />{name}</span>)}
      <a href={detailsHref} target={detailsTarget} rel={detailsTarget ? "noopener noreferrer" : undefined}
        className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-700 hover:underline">
        {t.details}<ChevronRight className="h-4 w-4" aria-hidden="true" />
      </a>
    </div>
  );
}

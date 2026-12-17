import type { MaskedBuyer } from "@/lib/rfq/board";

/**
 * Dòng liên hệ người mua đã che bằng *** (công ty, người liên hệ, email, điện thoại). Dùng chung cho
 * bảng công khai và cổng nhà cung cấp. Chỉ nhận bản đã che từ maskedBuyerContact.
 */
export function MaskedBuyerLine({ buyer, label }: { buyer: MaskedBuyer | null | undefined; label: string }) {
  const parts = buyer ? [buyer.company, buyer.contact, buyer.email, buyer.phone].filter((v): v is string => !!v) : [];
  if (!parts.length) return null;
  return (
    <p data-testid="buyer-masked" className="mt-1 break-words text-[12.5px] leading-5 text-ink-600">
      <span className="sr-only">{label}: </span>
      {parts.map((part, i) => <span key={i}>{i > 0 && <span aria-hidden> · </span>}{part}</span>)}
    </p>
  );
}

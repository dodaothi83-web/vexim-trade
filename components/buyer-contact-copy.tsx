import { Building2, Mail, Phone, User } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import type { OpenedBuyerContact } from "@/lib/rfq/open-unlock";

export type BuyerContactCopyLabels = { company: string; name: string; email: string; phone: string; copy: string; copied: string };

/**
 * Liên hệ người mua sau khi nhà cung cấp mở RFQ: mỗi dòng một giá trị và nút sao chép.
 * Chủ sàn chốt 17/12/2026: không kèm lời giải thích nào (nhãn chỉ dành cho trình đọc màn hình).
 * Giá trị luôn hiện đủ (email dài thì xuống dòng), nút sao chép chỉ là biểu tượng ngay bên cạnh.
 * `stacked`: khung hẹp (cột bên phải trang RFQ) xếp mỗi dòng một hàng thay vì hai cột.
 */
export function BuyerContactCopy({ contact, labels, className = "mt-2", stacked = false }: { contact: OpenedBuyerContact | null; labels: BuyerContactCopyLabels; className?: string; stacked?: boolean }) {
  const rows = contact ? ([
    [Building2, labels.company, contact.company],
    [User, labels.name, contact.contactName],
    [Mail, labels.email, contact.email],
    [Phone, labels.phone, contact.phone],
  ] as const).filter(([, , value]) => !!value) : [];
  if (!rows.length) return null;
  return <dl data-testid="buyer-contact" className={`${className} grid gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 ${stacked ? "" : "sm:grid-cols-2"}`}>
    {rows.map(([Icon, label, value]) => <div key={label} className="flex min-w-0 items-center gap-2">
      <dt><Icon aria-hidden className="h-4 w-4 text-emerald-700" /><span className="sr-only">{label}</span></dt>
      <dd className="min-w-0 flex-1 break-all text-[13px] font-semibold text-ink-900">{value}</dd>
      <CopyButton text={value!} label={labels.copy} doneLabel={labels.copied} />
    </div>)}
  </dl>;
}

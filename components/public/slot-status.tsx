import { Users } from "lucide-react";

import { slotLevel, type SlotLevel } from "@/lib/rfq/slot-level";

const TEXT: Record<SlotLevel, string> = {
  open: "text-brand-800",
  few: "font-semibold text-red-700",
  full: "text-ink-400",
};
const BAR: Record<SlotLevel, string> = { open: "bg-brand-600", few: "bg-red-600", full: "bg-ink-300" };

/**
 * Dòng "Còn N/8 chỗ báo giá" đổi màu theo mức, kèm thanh 8 vạch (mỗi vạch là một chỗ đã có
 * người nhận) khi `meter`. Thanh chỉ để nhìn (aria-hidden); con số đã có trong chữ.
 */
export function SlotStatus({ left, total, labels, meter = false, className = "" }: {
  left: number; total: number; meter?: boolean; className?: string;
  labels: Record<SlotLevel, string>;
}) {
  const level = slotLevel(left);
  const taken = Math.min(total, Math.max(0, total - left));
  return <span data-slot-level={level} className={`inline-flex flex-col gap-1 text-[12px] ${TEXT[level]} ${className}`}>
    <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" aria-hidden />{labels[level]}</span>
    {meter && <span aria-hidden="true" className="flex w-28 gap-0.5">
      {Array.from({ length: total }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < taken ? BAR[level] : "bg-ink-100"}`} />)}
    </span>}
  </span>;
}

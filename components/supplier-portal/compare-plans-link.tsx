import { ExternalLink } from "lucide-react";

/** Nút chữ mở trang so sánh gói (/for-suppliers/plans) ở thẻ mới, để không mất nội dung đang soạn trong cổng. */
export function ComparePlansLink({ copy, className = "" }: {
  copy: { comparePlans: string; comparePlansHref: string };
  className?: string;
}) {
  return <a href={copy.comparePlansHref} target="_blank" rel="noopener"
    className={`inline-flex items-center gap-1 font-bold text-brand-700 underline underline-offset-2 hover:text-brand-900 ${className}`}>
    {copy.comparePlans}<ExternalLink className="size-3" aria-hidden="true" />
  </a>;
}

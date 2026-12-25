import Link from "next/link";
import { ArrowRight } from "lucide-react";

/** Khối kêu gọi đăng yêu cầu mua hàng, dùng ở sidebar và cuối bài. */
export function ArticleCta({ className = "" }: { className?: string }) {
  return (
    <div className={`rounded-lg bg-ink-900 p-5 text-white ${className}`}>
      <p className="text-[12px] font-bold uppercase tracking-wide text-slate-300">Buying request</p>
      <p className="mt-2 text-[17px] leading-snug font-bold">Have a product in mind? Post a buying request.</p>
      <p className="mt-2 text-[14px] leading-relaxed text-slate-300">
        Get quotes directly from suppliers in your product category. Only the suppliers that open your request (up to 8) see your contact details.
      </p>
      <Link
        href="/rfq"
        className="mt-4 flex items-center justify-center gap-2 rounded-md bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white transition hover:bg-brand-700"
      >
        Get quotes
        <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

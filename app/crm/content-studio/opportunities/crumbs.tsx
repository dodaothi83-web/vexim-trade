import Link from "next/link";
import { ChevronRight } from "lucide-react";

export interface Crumb {
  label: string;
  href?: string;
}

/** Đường dẫn trang: nhãn cuối không phải liên kết. Dùng chung cho các trang Cơ hội nội dung. */
export function Crumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Đường dẫn" className="text-sm text-ink-500">
      {items.map((c, i) => (
        <span key={`${c.label}-${i}`}>
          {i > 0 && <ChevronRight className="mx-1 inline h-3.5 w-3.5" aria-hidden="true" />}
          {c.href ? <Link href={c.href} className="font-semibold text-brand-700 hover:underline">{c.label}</Link> : <span>{c.label}</span>}
        </span>
      ))}
    </nav>
  );
}
